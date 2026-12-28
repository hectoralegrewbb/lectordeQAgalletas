// Arranque: cámara, selector de producto y cambio de modo.
import { createCamera } from './camera.js';
import { getProducts, addProduct } from './products.js';
import { createAnalyzeMode } from './analyzeMode.js';
import { createCaptureMode } from './captureMode.js';
import { createBatchLog } from './batchLog.js';
import { createAutoMode } from './autoMode.js';
import { createTrainMode } from './trainMode.js';
import { createPieceMode } from './pieceMode.js';
import { createReport } from './report.js';
import { showToast } from './ui.js';

const productSelect = document.getElementById('productSelect');
const cameraNotice = document.getElementById('cameraNotice');
const cameraNoticeText = document.getElementById('cameraNoticeText');
const camera = createCamera(document.getElementById('cameraVideo'));

const getProduct = () => productSelect.value;
const analyzeMode = createAnalyzeMode({ camera, getProduct });
const captureMode = createCaptureMode({ camera, getProduct, getProducts });
const pieceMode = createPieceMode({ camera, getProduct, analyzeMode });
const getCurrentResult = () => (pieceMode.isActive() ? pieceMode.getResult() : analyzeMode.getCurrentResult());
const batchLog = createBatchLog({ camera, getProduct, getCurrentResult });
createReport({ pieceMode, batchLog, getProduct });
let pieceViewWanted = false;
const autoMode = createAutoMode({ batchLog });
const trainMode = createTrainMode({ getProduct, analyzeMode });
const torchButton = document.getElementById('torchToggle');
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
    torchButton.hidden = !camera.hasTorch();
    torchButton.setAttribute('aria-pressed', 'false');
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
  document.body.classList.toggle('isTrain', mode === 'train');
  document.body.classList.toggle('isAnalyze', mode === 'analyze');
  document.getElementById('controls').scrollTop = 0;
  document.querySelectorAll('.modeTab').forEach((tab) => tab.classList.toggle('isActive', tab.dataset.mode === mode));
  document.getElementById('analyzePanel').hidden = mode !== 'analyze';
  document.getElementById('recordPanel').hidden = mode !== 'analyze';
  document.getElementById('capturePanel').hidden = mode !== 'capture';
  document.getElementById('trainPanel').hidden = mode !== 'train';
  if (mode === 'analyze') {
    analyzeMode.start();
    pieceMode.setActive(pieceViewWanted);
    autoMode.resume();
    batchLog.render();
    return;
  }
  analyzeMode.stop();
  pieceMode.setActive(false);
  autoMode.pause();
  if (mode === 'capture') captureMode.renderCounts();
  if (mode === 'train') trainMode.render();
}

document.querySelectorAll('.modeTab').forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
document.getElementById('cameraRetry').addEventListener('click', startCamera);
document.querySelectorAll('.viewBtn').forEach((button) => button.addEventListener('click', () => {
  pieceViewWanted = button.dataset.view === 'pieces';
  document.querySelectorAll('.viewBtn').forEach((other) => other.classList.toggle('isActive', other === button));
  pieceMode.setActive(pieceViewWanted);
}));
torchButton.addEventListener('click', async () => {
  const turnOn = torchButton.getAttribute('aria-pressed') !== 'true';
  try {
    await camera.setTorch(turnOn);
    torchButton.setAttribute('aria-pressed', String(turnOn));
  } catch {
    showToast('Este teléfono no deja usar la linterna desde el navegador');
  }
});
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
  if (currentMode === 'train') trainMode.render();
  pieceMode.refresh();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) camera.stop();
  else startCamera();
});

// Alto real del encabezado, para que la cámara ocupe justo el resto de la pantalla.
const appHeader = document.querySelector('.appHeader');
const syncHeaderHeight = () => document.documentElement.style.setProperty('--headerH', `${appHeader.offsetHeight}px`);
new ResizeObserver(syncHeaderHeight).observe(appHeader);
syncHeaderHeight();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

renderProducts();
startCamera();
analyzeMode.loadForProduct();
setMode('analyze');
