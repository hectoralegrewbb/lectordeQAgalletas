// Arma el .zip del dataset: una carpeta por producto, una subcarpeta por estado.
import { loadScript, cdnUrls } from './scriptLoader.js';

export async function exportDataset(photos) {
  await loadScript(cdnUrls.jsZip);
  const zip = new window.JSZip();
  photos.forEach((photo) => {
    zip.file(`${photo.product}/${photo.state}/${photo.product}_${photo.state}_${photo.id}.jpg`, photo.blob);
  });
  const content = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content);
  link.download = `dataset-galletas-${stamp}.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
