// Modo Capturar: saca fotos etiquetadas para entrenar el modelo.
import { photoStore } from './storage.js';
import { bakeStates, stateLabels, minPerState, targetPerState } from './states.js';
import { exportDataset } from './datasetExport.js';
import { showToast, vibrate, flashScreen } from './ui.js';

const photoSize = 512;

export function createCaptureMode({ camera, getProduct, getProducts }) {
  const stateButtons = document.querySelectorAll('.stateBtn');
  const countTable = document.getElementById('countTable');
  let currentState = 'ok';
  let lastIds = [];

  function toBlob(canvas) {
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  }

  async function renderCounts() {
    const photos = await photoStore.getAll();
    const counts = {};
    photos.forEach((photo) => {
      const key = `${photo.product}|${photo.state}`;
      counts[key] = (counts[key] || 0) + 1;
    });
    const products = [...new Set([...getProducts(), ...photos.map((photo) => photo.product)])];
    const header = `<tr><th>Producto</th>${bakeStates.map((state) => `<th>${stateLabels[state]}</th>`).join('')}</tr>`;
    const rows = products.map((product) => `<tr><td>${product}</td>${bakeStates.map((state) => {
      const count = counts[`${product}|${state}`] || 0;
      const css = count >= targetPerState ? 'isEnough' : (count >= minPerState ? 'isMin' : (count > 0 ? 'isLow' : ''));
      return `<td class="${css}">${count}</td>`;
    }).join('')}</tr>`).join('');
    countTable.innerHTML = header + rows;
  }

  async function takePhoto() {
    if (!camera.isActive()) {
      showToast('La cámara no está activa');
      return;
    }
    const blob = await toBlob(camera.grabSquare(photoSize));
    const id = await photoStore.add({ product: getProduct(), state: currentState, blob });
    lastIds.push(id);
    flashScreen();
    vibrate(30);
    renderCounts();
  }

  async function undoLast() {
    const id = lastIds.pop();
    if (!id) {
      showToast('Nada para deshacer');
      return;
    }
    await photoStore.remove(id);
    renderCounts();
  }

  async function downloadZip() {
    const photos = await photoStore.getAll();
    if (!photos.length) {
      showToast('Todavía no hay fotos');
      return;
    }
    showToast(`Armando zip con ${photos.length} fotos…`);
    await exportDataset(photos);
  }

  async function clearAll() {
    if (!confirm('¿Borrar todas las fotos guardadas en este teléfono?')) return;
    await photoStore.clear();
    lastIds = [];
    renderCounts();
    showToast('Fotos borradas');
  }

  stateButtons.forEach((button) => button.addEventListener('click', () => {
    currentState = button.dataset.state;
    stateButtons.forEach((other) => other.classList.toggle('isActive', other === button));
    vibrate(10);
  }));
  document.getElementById('shutter').addEventListener('click', takePhoto);
  document.getElementById('undoPhoto').addEventListener('click', undoLast);
  document.getElementById('exportZip').addEventListener('click', downloadZip);
  document.getElementById('clearPhotos').addEventListener('click', clearAll);

  return { renderCounts };
}
