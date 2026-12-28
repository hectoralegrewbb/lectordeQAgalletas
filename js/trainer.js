// Entrenamiento en el celular con Teachable Machine: MobileNet v2 como base + capa propia.
import { loadScript, cdnUrls } from './scriptLoader.js';
import { bakeStates } from './states.js';

const imageSize = 224;
const baseModel = { version: 2, alpha: 0.35 };
const trainParams = { denseUnits: 100, epochs: 50, learningRate: 0.001, batchSize: 16 };

async function blobToCanvas(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = imageSize;
  canvas.height = imageSize;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, imageSize, imageSize);
  bitmap.close();
  return canvas;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// Pasa el modelo entrenado a los mismos 3 archivos que exporta Teachable Machine.
async function exportFiles(teachable) {
  const tf = window.tf;
  let files = null;
  await teachable.save(tf.io.withSaveHandler(async (artifacts) => {
    const modelJson = {
      modelTopology: artifacts.modelTopology,
      format: artifacts.format,
      generatedBy: artifacts.generatedBy,
      convertedBy: artifacts.convertedBy,
      weightsManifest: [{ paths: ['weights.bin'], weights: artifacts.weightSpecs }]
    };
    files = {
      modelFile: new File([JSON.stringify(modelJson)], 'model.json', { type: 'application/json' }),
      weightsFile: new File([artifacts.weightData], 'weights.bin', { type: 'application/octet-stream' }),
      metadataFile: new File([JSON.stringify(teachable.getMetadata())], 'metadata.json', { type: 'application/json' })
    };
    return { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } };
  }));
  return files;
}

// photos: [{ state, blob }]. onProgress recibe { phase, done, total, epoch, epochs, accuracy, validationAccuracy }.
export async function trainModel({ product, photos, onProgress }) {
  await loadScript(cdnUrls.tfjs);
  await loadScript(cdnUrls.tmImage);
  onProgress({ phase: 'base' });
  const teachable = await window.tmImage.createTeachable(
    { tfjsVersion: window.tf.version.tfjs, modelName: product, labels: [...bakeStates] },
    baseModel
  );
  teachable.setLabels([...bakeStates]);

  for (let index = 0; index < photos.length; index += 1) {
    const photo = photos[index];
    await teachable.addExample(bakeStates.indexOf(photo.state), await blobToCanvas(photo.blob));
    if (index % 5 === 0) {
      onProgress({ phase: 'examples', done: index + 1, total: photos.length });
      await nextFrame();
    }
  }

  let lastLogs = {};
  await teachable.train(trainParams, {
    onEpochEnd: async (epoch, logs) => {
      lastLogs = logs;
      onProgress({ phase: 'train', epoch: epoch + 1, epochs: trainParams.epochs, accuracy: logs.acc, validationAccuracy: logs.val_acc });
      await nextFrame();
    }
  });

  const files = await exportFiles(teachable);
  teachable.dispose();
  return { files, accuracy: lastLogs.acc, validationAccuracy: lastLogs.val_acc };
}
