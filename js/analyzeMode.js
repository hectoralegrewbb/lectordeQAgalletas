// Modo Analizar: clasifica en vivo lo que está dentro del cuadro guía.
import { loadFromUrl, loadFromFiles, modelExistsAt, pickModelFiles } from './classifier.js';
import { modelStore } from './storage.js';
import { mapClassToState, stateLabels } from './states.js';
import { showToast, vibrate } from './ui.js';

const inputSize = 224;
const intervalMs = 200;
const smoothing = 0.35;
const confidenceThreshold = 0.6;

export function createAnalyzeMode({ camera, getProduct }) {
  const statusEl = document.getElementById('modelStatus');
  const barsEl = document.getElementById('predictionBars');
  const verdictEl = document.getElementById('verdict');
  const verdictLabelEl = document.getElementById('verdictLabel');
  const verdictConfidenceEl = document.getElementById('verdictConfidence');
  const clearModelBtn = document.getElementById('clearModel');
  const frameCanvas = document.createElement('canvas');

  let model = null;
  let smoothed = [];
  let running = false;
  let lastRun = 0;
  let lastState = 'idle';
  let loadToken = 0;
  let currentResult = null;
  let paused = false;

  function setStatus(text, isReady = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('isReady', isReady);
  }

  function setVerdict(state, label, detail) {
    verdictEl.dataset.state = state;
    verdictLabelEl.textContent = label;
    verdictConfidenceEl.textContent = detail;
    if (state === 'quemada' && lastState !== 'quemada') vibrate([120, 60, 120]);
    lastState = state;
  }

  function renderBars() {
    barsEl.innerHTML = model.labels.map((label) => `
      <li><span>${label}</span>
        <div class="barTrack"><div class="barFill" data-state="${mapClassToState(label)}"></div></div>
        <span>0%</span></li>`).join('');
  }

  function useModel(newModel, sourceText) {
    if (model) model.dispose();
    model = newModel;
    smoothed = model.labels.map(() => 0);
    renderBars();
    setStatus(`Modelo listo (${sourceText}): ${model.labels.join(', ')}`, true);
    setVerdict('idle', 'Apuntá al producto', 'Dentro del cuadro');
  }

  function clearModel(message) {
    if (model) model.dispose();
    model = null;
    currentResult = null;
    barsEl.innerHTML = '';
    setStatus(message);
    setVerdict('idle', 'Sin modelo', 'Cargá un modelo para analizar');
  }

  // Prioridad: modelo guardado en el teléfono, después el del repo (model/<producto>/).
  async function loadForProduct() {
    const product = getProduct();
    const token = ++loadToken;
    clearModel(`Buscando modelo de ${product}…`);
    try {
      const saved = await modelStore.get(product);
      clearModelBtn.hidden = !saved;
      if (saved) {
        const loaded = await loadFromFiles(saved.files);
        if (token === loadToken) useModel(loaded, 'guardado en el teléfono');
        return;
      }
      const baseUrl = `model/${product}/`;
      if (await modelExistsAt(baseUrl)) {
        const loaded = await loadFromUrl(baseUrl);
        if (token === loadToken) useModel(loaded, 'del repo');
        return;
      }
      if (token === loadToken) clearModel(`No hay modelo para ${product}. Entrenalo en la pestaña Entrenar o cargá los 3 archivos.`);
    } catch (error) {
      if (token === loadToken) clearModel(`No pude cargar el modelo: ${error.message}`);
    }
  }

  // Guarda los 3 archivos para el producto actual y los deja en uso (los usa también el entrenamiento).
  async function installFiles(files, sourceText = 'guardado en el teléfono') {
    const loaded = await loadFromFiles(files);
    await modelStore.save(getProduct(), files);
    clearModelBtn.hidden = false;
    useModel(loaded, sourceText);
  }

  async function loadFromDevice(fileList) {
    const files = pickModelFiles(fileList);
    if (!files) {
      showToast('Elegí model.json, weights.bin y metadata.json');
      return;
    }
    try {
      await installFiles(files);
      showToast('Modelo guardado para este producto');
    } catch (error) {
      showToast(`Modelo inválido: ${error.message}`);
    }
  }

  async function removeSavedModel() {
    await modelStore.remove(getProduct());
    showToast('Modelo quitado');
    loadForProduct();
  }

  async function tick(time) {
    if (!running) return;
    if (model && !paused && camera.isActive() && time - lastRun >= intervalMs) {
      lastRun = time;
      try {
        const predictions = await model.predict(camera.grabSquare(inputSize, frameCanvas));
        if (model) updateResults(predictions);
      } catch (error) {
        setStatus(`Error al analizar: ${error.message}`);
      }
    }
    requestAnimationFrame(tick);
  }

  function updateResults(predictions) {
    predictions.forEach((prediction, index) => {
      smoothed[index] = smoothed[index] * (1 - smoothing) + prediction.probability * smoothing;
    });
    const rows = barsEl.children;
    smoothed.forEach((value, index) => {
      if (!rows[index]) return;
      rows[index].querySelector('.barFill').style.width = `${(value * 100).toFixed(0)}%`;
      rows[index].lastElementChild.textContent = `${(value * 100).toFixed(0)}%`;
    });
    const best = smoothed.indexOf(Math.max(...smoothed));
    const confidence = smoothed[best];
    const state = mapClassToState(model.labels[best]);
    currentResult = {
      state: confidence < confidenceThreshold ? 'dudoso' : state,
      className: model.labels[best],
      confidence,
      probabilities: Object.fromEntries(model.labels.map((label, index) => [label, smoothed[index]]))
    };
    if (confidence < confidenceThreshold) {
      setVerdict('idle', 'Dudoso', `Confianza ${(confidence * 100).toFixed(0)}%: acercá o mejorá la luz`);
    } else {
      const label = state === 'otro' ? model.labels[best] : stateLabels[state];
      setVerdict(state, label, `Confianza ${(confidence * 100).toFixed(0)}%`);
    }
  }

  document.getElementById('modelFiles').addEventListener('change', (event) => {
    loadFromDevice(event.target.files);
    event.target.value = '';
  });
  clearModelBtn.addEventListener('click', removeSavedModel);

  return {
    start() {
      if (running) return;
      running = true;
      requestAnimationFrame(tick);
    },
    stop() { running = false; },
    // La vista por pieza usa el mismo modelo y el mismo cartel, pero con su propio ciclo.
    setPaused(value) {
      paused = value;
      if (!value && model) setVerdict('idle', 'Apuntá al producto', 'Dentro del cuadro');
    },
    getModel: () => model,
    setVerdict,
    loadForProduct,
    installFiles,
    getCurrentResult: () => currentResult
  };
}
