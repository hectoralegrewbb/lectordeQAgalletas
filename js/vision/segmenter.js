// Separa las piezas del fondo y entre sí, aunque estén pegadas sobre una cinta de malla.
// 1) máscara de "masa" (color cálido u opuesto al fondo calibrado), 2) relleno de huecos redondos (centros con dulce),
// 3) mapa de distancias, 4) un pico por pieza, 5) cada píxel va al pico más cercano dentro de la máscara.
import { imageToLab, deltaE } from './color.js';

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

// Umbral de Otsu sobre un canal (sirve para separar la masa cálida de una cinta gris o azulada).
function otsu(values, min, max) {
  const bins = 128;
  const histogram = new Float64Array(bins);
  const step = (max - min) / bins || 1;
  values.forEach((value) => { histogram[Math.min(bins - 1, Math.max(0, Math.floor((value - min) / step)))] += 1; });
  const total = values.length;
  let sumAll = 0;
  histogram.forEach((count, bin) => { sumAll += bin * count; });
  let sumBack = 0; let weightBack = 0; let best = 0; let threshold = 0;
  for (let bin = 0; bin < bins; bin += 1) {
    weightBack += histogram[bin];
    if (!weightBack || weightBack === total) continue;
    sumBack += bin * histogram[bin];
    const meanBack = sumBack / weightBack;
    const meanFore = (sumAll - sumBack) / (total - weightBack);
    const between = weightBack * (total - weightBack) * (meanBack - meanFore) ** 2;
    if (between > best) { best = between; threshold = bin; }
  }
  return min + (threshold + 1) * step;
}

function buildMask(lab, size, background) {
  const mask = new Uint8Array(size);
  if (background) {
    for (let pixel = 0; pixel < size; pixel += 1) {
      const offset = pixel * 3;
      mask[pixel] = deltaE(background.lab, [lab[offset], lab[offset + 1], lab[offset + 2]]) > background.tolerance ? 1 : 0;
    }
    return mask;
  }
  // Sin calibrar: la masa horneada (y el chocolate o el dulce) tiene color cálido y saturado;
  // la cinta suele ser gris, metálica o azulada. Umbral de Otsu sobre la saturación (croma) de los tonos cálidos.
  const chroma = new Float32Array(size);
  let max = 0;
  for (let pixel = 0; pixel < size; pixel += 1) {
    const a = lab[pixel * 3 + 1];
    const b = lab[pixel * 3 + 2];
    chroma[pixel] = b > 2 ? Math.hypot(a, b) : 0;
    max = Math.max(max, chroma[pixel]);
  }
  const threshold = Math.max(10, otsu(chroma, 0, max));
  for (let pixel = 0; pixel < size; pixel += 1) mask[pixel] = chroma[pixel] > threshold ? 1 : 0;
  return mask;
}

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

// Componentes conexas (4 vecinos) de los píxeles con mask[p] === value.
function components(mask, width, height, value) {
  const labels = new Int32Array(mask.length);
  const list = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== value || labels[start]) continue;
    const id = list.length + 1;
    const pixels = [start];
    labels[start] = id;
    let touchesBorder = false;
    for (let cursor = 0; cursor < pixels.length; cursor += 1) {
      const pixel = pixels[cursor];
      const x = pixel % width;
      const y = (pixel - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesBorder = true;
      const neighbors = [x > 0 ? pixel - 1 : -1, x < width - 1 ? pixel + 1 : -1, y > 0 ? pixel - width : -1, y < height - 1 ? pixel + width : -1];
      neighbors.forEach((next) => {
        if (next >= 0 && mask[next] === value && !labels[next]) { labels[next] = id; pixels.push(next); }
      });
    }
    list.push({ pixels, touchesBorder });
  }
  return list;
}

function shapeOf(pixels, width) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  pixels.forEach((pixel) => {
    const x = pixel % width;
    const y = (pixel - x) / width;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  });
  const boxWidth = maxX - minX + 1;
  const boxHeight = maxY - minY + 1;
  return { minX, minY, maxX, maxY, boxWidth, boxHeight, fill: pixels.length / (boxWidth * boxHeight), aspect: Math.max(boxWidth, boxHeight) / Math.min(boxWidth, boxHeight) };
}

// Rellena huecos internos compactos (el centro con dulce o chips); deja abiertos los espacios entre piezas.
function fillRoundHoles(mask, width, height) {
  components(mask, width, height, 0).forEach((hole) => {
    if (hole.touchesBorder) return;
    const shape = shapeOf(hole.pixels, width);
    if (shape.fill > 0.45 && shape.aspect < 2) hole.pixels.forEach((pixel) => { mask[pixel] = 1; });
  });
  return mask;
}

// Distancia de cada píxel de la máscara al fondo (chaflán 1 / 1.414).
function distanceMap(mask, width, height) {
  const dist = new Float32Array(mask.length);
  const big = 1e6;
  for (let pixel = 0; pixel < mask.length; pixel += 1) dist[pixel] = mask[pixel] ? big : 0;
  const pass = (pixel, x, y, offsets) => {
    offsets.forEach(([dx, dy, cost]) => {
      const nx = x + dx;
      const ny = y + dy;
      const value = nx < 0 || ny < 0 || nx >= width || ny >= height ? cost : dist[ny * width + nx] + cost;
      if (value < dist[pixel]) dist[pixel] = value;
    });
  };
  const forward = [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]];
  const backward = [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (dist[y * width + x]) pass(y * width + x, x, y, forward);
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) if (dist[y * width + x]) pass(y * width + x, x, y, backward);
  return dist;
}

// Radio típico: percentil alto de los máximos locales del mapa de distancias.
function estimateRadius(dist, width, height) {
  const maxima = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const value = dist[y * width + x];
      if (value < 2) continue;
      let isMax = true;
      for (let dy = -1; dy <= 1 && isMax; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (dist[(y + dy) * width + x + dx] > value) { isMax = false; break; }
      if (isMax) maxima.push(value);
    }
  }
  if (!maxima.length) return 0;
  maxima.sort((a, b) => a - b);
  return maxima[Math.floor(maxima.length * 0.92)];
}

// Votación de centros (transformada de Hough para círculos de radio conocido): cada píxel del borde de la masa
// vota hacia adentro a una distancia ≈ r. Los bordes de piezas pegadas o con centro oscuro igual votan bien.
function centerVotes(mask, width, height, radius) {
  const smooth = new Float32Array(mask.length);
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      let sum = 0;
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) sum += mask[(y + dy) * width + x + dx];
      smooth[y * width + x] = sum / 25;
    }
  }
  const votes = new Float32Array(mask.length);
  const radii = [radius * 0.85, radius, radius * 1.15];
  for (let y = 3; y < height - 3; y += 1) {
    for (let x = 3; x < width - 3; x += 1) {
      const value = smooth[y * width + x];
      if (value < 0.2 || value > 0.8) continue;
      const gx = smooth[y * width + x + 1] - smooth[y * width + x - 1];
      const gy = smooth[(y + 1) * width + x] - smooth[(y - 1) * width + x];
      const length = Math.hypot(gx, gy);
      if (length < 0.08) continue;
      radii.forEach((r) => {
        const vx = Math.round(x + (gx / length) * r);
        const vy = Math.round(y + (gy / length) * r);
        if (vx >= 0 && vy >= 0 && vx < width && vy < height) votes[vy * width + vx] += 1;
      });
    }
  }
  // Suavizado 5x5 de los votos para juntar los que caen cerca.
  const blurred = new Float32Array(mask.length);
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      let sum = 0;
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) sum += votes[(y + dy) * width + x + dx];
      blurred[y * width + x] = sum;
    }
  }
  return blurred;
}

function findPeaks(votes, width, radius) {
  // Un círculo completo deja ≈ 2πr bordes × 3 radios; pedimos al menos un 25% (piezas tapadas o cortadas).
  const minVotes = Math.PI * 2 * radius * 3 * 0.25;
  const candidates = [];
  for (let pixel = 0; pixel < votes.length; pixel += 1) if (votes[pixel] >= minVotes) candidates.push(pixel);
  candidates.sort((a, b) => votes[b] - votes[a]);
  const peaks = [];
  const minGap = (radius * 1.3) ** 2;
  candidates.forEach((pixel) => {
    const x = pixel % width;
    const y = (pixel - x) / width;
    if (peaks.every((peak) => (peak.x - x) ** 2 + (peak.y - y) ** 2 >= minGap)) peaks.push({ x, y, pixel });
  });
  return peaks;
}

// Cada píxel de la máscara se asigna al pico más cercano (crecimiento simultáneo desde todos los picos).
function growFromPeaks(mask, width, height, peaks, radius) {
  const labels = new Int32Array(mask.length);
  const maxReach = (radius * 1.6) ** 2;
  let frontier = [];
  peaks.forEach((peak, index) => { labels[peak.pixel] = index + 1; frontier.push(peak.pixel); });
  // El centro de cada pieza es de la pieza aunque no sea masa (dulce, chocolate, relleno).
  const core = Math.round(radius * 0.6);
  peaks.forEach((peak, index) => {
    for (let dy = -core; dy <= core; dy += 1) {
      for (let dx = -core; dx <= core; dx += 1) {
        const nx = peak.x + dx;
        const ny = peak.y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || dx * dx + dy * dy > core * core) continue;
        const pixel = ny * width + nx;
        if (!labels[pixel]) { labels[pixel] = index + 1; mask[pixel] = 1; frontier.push(pixel); }
      }
    }
  });
  while (frontier.length) {
    const next = [];
    frontier.forEach((pixel) => {
      const x = pixel % width;
      const y = (pixel - x) / width;
      const peak = peaks[labels[pixel] - 1];
      [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([nx, ny]) => {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) return;
        const neighbor = ny * width + nx;
        if (!mask[neighbor] || labels[neighbor]) return;
        if ((nx - peak.x) ** 2 + (ny - peak.y) ** 2 > maxReach) return;
        labels[neighbor] = labels[pixel];
        next.push(neighbor);
      });
    });
    frontier = next;
  }
  return labels;
}

function describeBlobs(labels, peakCount, lab, width, height) {
  const groups = Array.from({ length: peakCount }, () => []);
  for (let pixel = 0; pixel < labels.length; pixel += 1) if (labels[pixel]) groups[labels[pixel] - 1].push(pixel);
  return groups.filter((pixels) => pixels.length >= 12).map((pixels) => {
    const shape = shapeOf(pixels, width);
    const id = labels[pixels[0]];
    let perimeter = 0;
    let sumX = 0;
    let sumY = 0;
    const meanLab = [0, 0, 0];
    pixels.forEach((pixel) => {
      const x = pixel % width;
      const y = (pixel - x) / width;
      sumX += x;
      sumY += y;
      meanLab[0] += lab[pixel * 3]; meanLab[1] += lab[pixel * 3 + 1]; meanLab[2] += lab[pixel * 3 + 2];
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1
        || labels[pixel - 1] !== id || labels[pixel + 1] !== id || labels[pixel - width] !== id || labels[pixel + width] !== id) perimeter += 1;
    });
    // Redondez robusta para piezas pegadas: qué parte de la pieza cae dentro del círculo de su misma área.
    const centerX = sumX / pixels.length;
    const centerY = sumY / pixels.length;
    const equivalentRadius2 = pixels.length / Math.PI;
    let insideDisk = 0;
    pixels.forEach((pixel) => {
      const x = pixel % width;
      const y = (pixel - x) / width;
      if ((x - centerX) ** 2 + (y - centerY) ** 2 <= equivalentRadius2) insideDisk += 1;
    });
    return {
      pixels,
      area: pixels.length,
      roundness: insideDisk / pixels.length,
      center: { x: centerX, y: centerY },
      frame: { width, height },
      radius: Math.sqrt(equivalentRadius2),
      box: { x: shape.minX, y: shape.minY, width: shape.boxWidth, height: shape.boxHeight },
      // La apertura deja vacío el marco de 1 px, así que se mira un margen de 2.
      touchesBorder: shape.minX <= 2 || shape.minY <= 2 || shape.maxX >= width - 3 || shape.maxY >= height - 3,
      circularity: Math.min(1, (4 * Math.PI * pixels.length) / ((perimeter * 1.12) ** 2)),
      aspect: shape.aspect,
      meanLab: meanLab.map((value) => value / pixels.length)
    };
  });
}

// imageData chico (≈ 320 px de lado). radiusHint: radio de la pieza de referencia, si ya se calibró.
export function segment(imageData, background, radiusHint) {
  const { width, height } = imageData;
  const lab = imageToLab(imageData);
  let mask = buildMask(lab, width * height, background);
  mask = morph(mask, width, height, (count) => count >= 7);
  mask = morph(mask, width, height, (count) => count >= 1);
  mask = fillRoundHoles(mask, width, height);
  const dist = distanceMap(mask, width, height);
  const radius = radiusHint || estimateRadius(dist, width, height);
  if (radius < 2) return { blobs: [], lab, width, height, radius: 0 };
  const peaks = findPeaks(centerVotes(mask, width, height, radius), width, radius);
  const labels = growFromPeaks(mask, width, height, peaks, radius);
  // Lo que quedó sin dueño y es grande (piezas deformes o rotas que no votan como círculo) es otra pieza.
  const leftover = new Uint8Array(mask.length);
  for (let pixel = 0; pixel < mask.length; pixel += 1) leftover[pixel] = mask[pixel] && !labels[pixel] ? 1 : 0;
  let count = peaks.length;
  components(leftover, width, height, 1).forEach((part) => {
    if (part.pixels.length < Math.PI * radius * radius * 0.35) return;
    count += 1;
    part.pixels.forEach((pixel) => { labels[pixel] = count; });
  });
  return { blobs: describeBlobs(labels, count, lab, width, height), lab, width, height, radius };
}
