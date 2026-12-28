// Arranque: cámara, selector de producto y cambio de modo.
import { createCamera } from './camera.js';
import { getProducts, addProduct } from './products.js';
import { createAnalyzeMode } from './analyzeMode.js';
import { createCaptureMode } from './captureMode.js';
import { showToast } from './ui.js';

const productSelect = document.getElementById('productSelect');
const cameraNotice = document.getElementById('cameraNotice');
const cameraNoticeText = document.getElementById('cameraNoticeText');
const camera = createCamera(document.getElementById('cameraVideo'));

const getProduct = () => productSelect.value;
const analyzeMode = createAnalyzeMode({ camera, getProduct });
const captureMode = createCaptureMode({ camera, getProduct, getProducts });
let currentMode = 'analyze';

function renderProducts(selected) {
  productSelect.innerHTML = getProducts().map((product) => `<option value="${product}">${product}</option>`).join('');
  if (selected) productSelect.value = selected;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraNoticeText.textContent = 'Este navegador no da acceso a la cámara. Abrí la app con https.';
    cameraNotice.hidden = false;
    return;
  }
  try {
    await camera.start();
    cameraNotice.hidden = true;
  } catch (error) {
    cameraNoticeText.textContent = error.name === 'NotAllowedError'
      ? 'Necesito permiso para usar la cámara.'
      : `No pude abrir la cámara (${error.name}).`;
    cameraNotice.hidden = false;
  }
}

function setMode(mode) {
  currentMode = mode;
  document.body.classList.toggle('isCapture', mode === 'capture');
  document.querySelectorAll('.modeTab').forEach((tab) => tab.classList.toggle('isActive', tab.dataset.mode === mode));
  document.getElementById('analyzePanel').hidden = mode !== 'analyze';
  document.getElementById('capturePanel').hidden = mode !== 'capture';
  if (mode === 'analyze') analyzeMode.start();
  else {
    analyzeMode.stop();
    captureMode.renderCounts();
  }
}

document.querySelectorAll('.modeTab').forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
document.getElementById('cameraRetry').addEventListener('click', startCamera);
document.getElementById('addProduct').addEventListener('click', () => {
  const name = prompt('Nombre del producto nuevo');
  if (!name) return;
  const slug = addProduct(name);
  if (!slug) {
    showToast('Ese producto ya existe o el nombre no es válido');
    return;
  }
  renderProducts(slug);
  productSelect.dispatchEvent(new Event('change'));
});
productSelect.addEventListener('change', () => {
  analyzeMode.loadForProduct();
  if (currentMode === 'capture') captureMode.renderCounts();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) camera.stop();
  else startCamera();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

renderProducts();
startCamera();
analyzeMode.loadForProduct();
setMode('analyze');
