// Separa las piezas del fondo (cinta o bandeja) y devuelve una "mancha" por pieza.
import { imageToLab, deltaE } from './color.js';

const minAreaRatio = 0.002;

// Sin calibrar: el fondo es el color promedio del borde de la imagen.
export function estimateBackground(lab, width, height) {
  const sum = [0, 0, 0];
  let count = 0;
  const add = (x, y) => {
    const offset = (y * width + x) * 3;
    sum[0] += lab[offset]; sum[1] += lab[offset + 1]; sum[2] += lab[offset + 2];
    count += 1;
  };
  for (let x = 0; x < width; x += 2) { add(x, 0); add(x, height - 1); }
  for (let y = 0; y < height; y += 2) { add(0, y); add(width - 1, y); }
  return { lab: sum.map((value) => value / count), tolerance: 14 };
}

export function measureBackground(imageData) {
  const lab = imageToLab(imageData);
  const pixels = lab.length / 3;
  const mean = [0, 0, 0];
  for (let index = 0; index < lab.length; index += 3) { mean[0] += lab[index]; mean[1] += lab[index + 1]; mean[2] += lab[index + 2]; }
  mean.forEach((value, channel) => { mean[channel] = value / pixels; });
  let spread = 0;
  for (let index = 0; index < lab.length; index += 3) spread += deltaE(mean, [lab[index], lab[index + 1], lab[index + 2]]);
  return { lab: mean, tolerance: Math.max(10, (spread / pixels) * 3) };
}

function buildMask(lab, width, height, background) {
  const mask = new Uint8Array(width * height);
  for (let pixel = 0; pixel < mask.length; pixel += 1) {
    const offset = pixel * 3;
    mask[pixel] = deltaE(background.lab, [lab[offset], lab[offset + 1], lab[offset + 2]]) > background.tolerance ? 1 : 0;
  }
  return mask;
}

// Apertura 3x3 (erosión + dilatación) para borrar ruido suelto.
function morph(mask, width, height, keepIf) {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) count += mask[(y + dy) * width + x + dx];
      out[y * width + x] = keepIf(count) ? 1 : 0;
    }
  }
  return out;
}

// Rellena huecos internos (chips, relleno o cobertura del mismo tono que la cinta).
function fillHoles(mask, width, height) {
  const outside = new Uint8Array(mask.length);
  const stack = [];
  const push = (x, y) => {
    const pixel = y * width + x;
    if (!mask[pixel] && !outside[pixel]) { outside[pixel] = 1; stack.push(pixel); }
  };
  for (let x = 0; x < width; x += 1) { push(x, 0); push(x, height - 1); }
  for (let y = 0; y < height; y += 1) { push(0, y); push(width - 1, y); }
  while (stack.length) {
    const pixel = stack.pop();
    const x = pixel % width;
    const y = (pixel - x) / width;
    if (x > 0) push(x - 1, y);
    if (x < width - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < height - 1) push(x, y + 1);
  }
  for (let pixel = 0; pixel < mask.length; pixel += 1) if (!outside[pixel]) mask[pixel] = 1;
  return mask;
}

function collectBlobs(mask, lab, width, height) {
  const labels = new Int32Array(mask.length);
  const blobs = [];
  const minArea = Math.max(12, Math.round(minAreaRatio * width * height));
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || labels[start]) continue;
    const id = blobs.length + 1;
    const pixels = [];
    const stack = [start];
    labels[start] = id;
    let minX = width; let minY = height; let maxX = 0; let maxY = 0; let perimeter = 0;
    const meanLab = [0, 0, 0];
    while (stack.length) {
      const pixel = stack.pop();
      pixels.push(pixel);
      const x = pixel % width;
      const y = (pixel - x) / width;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      meanLab[0] += lab[pixel * 3]; meanLab[1] += lab[pixel * 3 + 1]; meanLab[2] += lab[pixel * 3 + 2];
      let edge = false;
      [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([nx, ny]) => {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) { edge = true; return; }
        const next = ny * width + nx;
        if (!mask[next]) { edge = true; return; }
        if (!labels[next]) { labels[next] = id; stack.push(next); }
      });
      if (edge) perimeter += 1;
    }
    if (pixels.length < minArea) continue;
    const area = pixels.length;
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    blobs.push({
      pixels,
      area,
      box: { x: minX, y: minY, width: boxWidth, height: boxHeight },
      // La apertura deja vacío el marco de 1 px, así que se mira un margen de 2.
      touchesBorder: minX <= 2 || minY <= 2 || maxX >= width - 3 || maxY >= height - 3,
      circularity: Math.min(1, (4 * Math.PI * area) / ((perimeter * 1.12) ** 2)),
      aspect: Math.max(boxWidth, boxHeight) / Math.min(boxWidth, boxHeight),
      meanLab: meanLab.map((value) => value / area)
    });
  }
  return blobs;
}

// imageData chico (≈ 200 px de lado). Devuelve { blobs, lab, width, height }.
export function segment(imageData, background) {
  const { width, height } = imageData;
  const lab = imageToLab(imageData);
  const bg = background || estimateBackground(lab, width, height);
  let mask = buildMask(lab, width, height, bg);
  mask = morph(mask, width, height, (count) => count >= 7);
  mask = morph(mask, width, height, (count) => count >= 1);
  mask = fillHoles(mask, width, height);
  return { blobs: collectBlobs(mask, lab, width, height), lab, width, height };
}
