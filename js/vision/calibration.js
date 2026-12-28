// Calibración por producto, guardada en el teléfono: fondo, pieza de referencia y controles de color.
import { colorFraction } from './inspector.js';

const keyPrefix = 'lectorQa.calibration.';

function defaults() {
  return { background: null, reference: null, colorChecks: {}, shapeTolerance: 0.15 };
}

export function getCalibration(product) {
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem(keyPrefix + product)) };
  } catch {
    return defaults();
  }
}

export function saveCalibration(product, calibration) {
  localStorage.setItem(keyPrefix + product, JSON.stringify(calibration));
}

export function resetCalibration(product) {
  localStorage.removeItem(keyPrefix + product);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// Toma las piezas completas en cuadro como "buenas" y guarda sus medidas típicas.
export function buildReference(blobs) {
  const whole = blobs.filter((blob) => !blob.touchesBorder);
  if (!whole.length) return null;
  return {
    area: median(whole.map((blob) => blob.area)),
    circularity: median(whole.map((blob) => blob.circularity)),
    aspect: median(whole.map((blob) => blob.aspect)),
    lightness: median(whole.map((blob) => blob.meanLab[0])),
    samples: whole.length
  };
}

// Color tocado en pantalla: promedio 5x5 alrededor del punto, y mínimo = 80% de lo que tiene esa pieza.
export function buildColorCheck(segmentation, x, y) {
  const { lab, width, height, blobs } = segmentation;
  const sum = [0, 0, 0];
  let count = 0;
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const px = Math.min(width - 1, Math.max(0, x + dx));
      const py = Math.min(height - 1, Math.max(0, y + dy));
      const offset = (py * width + px) * 3;
      sum[0] += lab[offset]; sum[1] += lab[offset + 1]; sum[2] += lab[offset + 2];
      count += 1;
    }
  }
  const targetLab = sum.map((value) => value / count);
  const pixel = y * width + x;
  const blob = blobs.find((candidate) => candidate.pixels.includes(pixel));
  const fraction = blob ? colorFraction(blob, lab, targetLab) : 0.3;
  return { lab: targetLab, minPercent: Math.max(5, Math.round(fraction * 80)) };
}
