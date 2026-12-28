// Envoltorio del modelo exportado desde Teachable Machine (TensorFlow.js).
import { loadScript, cdnUrls } from './scriptLoader.js';

async function ensureLibraries() {
  await loadScript(cdnUrls.tfjs);
  await loadScript(cdnUrls.tmImage);
}

function wrap(model) {
  return {
    labels: model.getClassLabels(),
    predict: (canvas) => model.predict(canvas),
    dispose: () => model.dispose && model.dispose()
  };
}

export async function modelExistsAt(baseUrl) {
  try {
    const response = await fetch(`${baseUrl}model.json`, { method: 'HEAD', cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export async function loadFromUrl(baseUrl) {
  await ensureLibraries();
  return wrap(await window.tmImage.load(`${baseUrl}model.json`, `${baseUrl}metadata.json`));
}

// Espera los 3 archivos que exporta Teachable Machine: model.json, weights.bin y metadata.json.
export function pickModelFiles(fileList) {
  const files = Array.from(fileList);
  const find = (test) => files.find((file) => test(file.name.toLowerCase()));
  const modelFile = find((name) => name.endsWith('.json') && !name.includes('metadata'));
  const weightsFile = find((name) => name.endsWith('.bin'));
  const metadataFile = find((name) => name.includes('metadata') && name.endsWith('.json'));
  if (!modelFile || !weightsFile || !metadataFile) return null;
  return { modelFile, weightsFile, metadataFile };
}

export async function loadFromFiles({ modelFile, weightsFile, metadataFile }) {
  await ensureLibraries();
  return wrap(await window.tmImage.loadFromFiles(modelFile, weightsFile, metadataFile));
}
