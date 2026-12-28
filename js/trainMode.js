// Modo Entrenar: arma el modelo del producto con las fotos guardadas en el teléfono.
import { photoStore, modelStore } from './storage.js';
import { bakeStates, stateLabels, minPerState, targetPerState } from './states.js';
import { trainModel } from './trainer.js';
import { loadScript, cdnUrls } from './scriptLoader.js';
import { showToast, vibrate } from './ui.js';

export function createTrainMode({ getProduct, analyzeMode }) {
  const progressListEl = document.getElementById('trainCounts');
  const hintEl = document.getElementById('trainHint');
  const trainBtn = document.getElementById('trainButton');
  const downloadBtn = document.getElementById('downloadModel');
  const barEl = document.getElementById('trainBar');
  const statusEl = document.getElementById('trainStatus');
  let busy = false;

  async function getProductPhotos() {
    const product = getProduct();
    return (await photoStore.getAll()).filter((photo) => photo.product === product);
  }

  function setProgress(fraction, text) {
    barEl.style.width = `${Math.round(fraction * 100)}%`;
    statusEl.textContent = text;
  }

  async function render() {
    const photos = await getProductPhotos();
    const counts = Object.fromEntries(bakeStates.map((state) => [state, photos.filter((photo) => photo.state === state).length]));
    progressListEl.innerHTML = bakeStates.map((state) => {
      const count = counts[state];
      const level = count >= targetPerState ? 'isEnough' : (count >= minPerState ? 'isMin' : 'isLow');
      return `<li class="${level}"><span>${stateLabels[state]}</span>
        <div class="goalTrack"><div class="goalFill" style="width:${Math.min(100, (count / targetPerState) * 100)}%"></div>
        <i style="left:${(minPerState / targetPerState) * 100}%"></i></div>
        <span>${count}/${targetPerState}</span></li>`;
    }).join('');
    const missing = bakeStates.filter((state) => counts[state] < minPerState);
    trainBtn.disabled = busy || missing.length > 0;
    hintEl.textContent = missing.length
      ? `Faltan fotos de ${getProduct()}: mínimo ${minPerState} en ${missing.map((state) => stateLabels[state]).join(', ')}.`
      : (bakeStates.some((state) => counts[state] < 50)
        ? 'Ya podés entrenar. Con pocas fotos el resultado es orientativo: seguí sumando hasta 200.'
        : 'Listo para entrenar.');
    downloadBtn.disabled = !(await modelStore.get(getProduct()));
  }

  async function train() {
    if (busy) return;
    busy = true;
    trainBtn.disabled = true;
    try {
      const photos = await getProductPhotos();
      const result = await trainModel({
        product: getProduct(),
        photos,
        onProgress: (step) => {
          if (step.phase === 'base') setProgress(0.02, 'Bajando la base del modelo (solo la primera vez necesita internet)…');
          if (step.phase === 'examples') setProgress(0.05 + 0.25 * (step.done / step.total), `Procesando fotos ${step.done}/${step.total}…`);
          if (step.phase === 'train') setProgress(0.3 + 0.7 * (step.epoch / step.epochs), `Entrenando ${step.epoch}/${step.epochs} · precisión ${(step.validationAccuracy * 100 || 0).toFixed(0)}%`);
        }
      });
      await analyzeMode.installFiles(result.files, 'entrenado en el teléfono');
      const accuracy = ((result.validationAccuracy ?? result.accuracy) * 100).toFixed(0);
      setProgress(1, `Modelo listo · precisión de validación ${accuracy}% con ${photos.length} fotos. Ya está en uso en Analizar.`);
      vibrate([40, 40, 40]);
      showToast('Modelo entrenado');
    } catch (error) {
      setProgress(0, `No se pudo entrenar: ${error.message}`);
    } finally {
      busy = false;
      render();
    }
  }

  // Zip con los 3 archivos, para subirlos a model/<producto>/ del repo.
  async function downloadModel() {
    const saved = await modelStore.get(getProduct());
    if (!saved) return;
    await loadScript(cdnUrls.jsZip);
    const zip = new window.JSZip();
    const folder = zip.folder(getProduct());
    folder.file('model.json', saved.files.modelFile);
    folder.file('weights.bin', saved.files.weightsFile);
    folder.file('metadata.json', saved.files.metadataFile);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
    link.download = `modelo-${getProduct()}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  trainBtn.addEventListener('click', train);
  downloadBtn.addEventListener('click', downloadModel);

  return { render };
}
