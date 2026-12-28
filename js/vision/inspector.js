// Evalúa una pieza: horneado, forma y controles de color con nombre propio (cobertura, relleno, centro de dulce…).
import { deltaE } from './color.js';

export const levels = ['bien', 'regular', 'mal'];
export const levelLabels = { bien: 'Bien', regular: 'Regular', mal: 'Mal' };
// Nombres de los controles fijos y de los que usaban clave en registros viejos.
export const issueNames = { horneado: 'Horneado', forma: 'Forma', cobertura: 'Cobertura', relleno: 'Relleno' };

export function checkLabel(key, check) {
  return check.name || issueNames[key] || key;
}

const colorTolerance = 16;
const bakeToLevel = { ok: 'bien', pasada: 'regular', quemada: 'mal' };
const penalty = { bien: 0, regular: 0.35, mal: 0.7 };

export function colorFraction(blob, lab, targetLab) {
  let hits = 0;
  blob.pixels.forEach((pixel) => {
    const offset = pixel * 3;
    if (deltaE(targetLab, [lab[offset], lab[offset + 1], lab[offset + 2]]) <= colorTolerance) hits += 1;
  });
  return hits / blob.area;
}

function bakeLevel(blob, calibration, modelResult) {
  if (modelResult && bakeToLevel[modelResult.state]) return bakeToLevel[modelResult.state];
  const reference = calibration.reference;
  if (!reference) return null;
  const darker = reference.lightness - blob.meanLab[0];
  if (darker > 12) return 'mal';
  if (darker > 6) return 'regular';
  return 'bien';
}

function shapeLevel(blob, calibration) {
  const reference = calibration.reference;
  // Referencias tomadas con la versión anterior no tienen redondez: hay que volver a tomarlas.
  if (!reference || !reference.roundness) return { level: null, deviation: 0 };
  // Tamaño contra la referencia y redondez (parte de la pieza dentro de su círculo equivalente).
  const deviation = Math.max(
    Math.abs(blob.area / reference.area - 1),
    Math.max(0, (reference.roundness - blob.roundness) / reference.roundness) * 2
  );
  const tolerance = calibration.shapeTolerance;
  return { level: deviation > tolerance * 2 ? 'mal' : (deviation > tolerance ? 'regular' : 'bien'), deviation };
}

// Dónde cae el color dentro de la pieza: corrimiento del centro y cuánto se sale hacia el borde.
function colorPlacement(blob, lab, targetLab) {
  const { width } = blob.frame;
  let hits = 0; let sumX = 0; let sumY = 0; let nearEdge = 0;
  const edge2 = (blob.radius * 0.85) ** 2;
  blob.pixels.forEach((pixel) => {
    const offset = pixel * 3;
    if (deltaE(targetLab, [lab[offset], lab[offset + 1], lab[offset + 2]]) > colorTolerance) return;
    const x = pixel % width;
    const y = (pixel - x) / width;
    hits += 1; sumX += x; sumY += y;
    if ((x - blob.center.x) ** 2 + (y - blob.center.y) ** 2 > edge2) nearEdge += 1;
  });
  if (!hits) return { fraction: 0, offset: 1, spill: 0 };
  return {
    fraction: hits / blob.area,
    offset: Math.hypot(sumX / hits - blob.center.x, sumY / hits - blob.center.y) / blob.radius,
    spill: nearEdge / hits
  };
}

function centeredLevel(placement, tolerance) {
  const score = Math.max(placement.offset / tolerance, placement.spill / 0.3);
  if (score > 2) return 'mal';
  if (score > 1) return 'regular';
  return 'bien';
}

function colorCheckLevel(fraction, minFraction) {
  if (fraction < minFraction * 0.6) return 'mal';
  if (fraction < minFraction) return 'regular';
  return 'bien';
}

export function inspectPiece(blob, lab, calibration, modelResult) {
  const issues = [];
  const metrics = {};
  const bake = bakeLevel(blob, calibration, modelResult);
  if (bake) issues.push({ name: 'Horneado', level: bake });
  const shape = shapeLevel(blob, calibration);
  if (shape.level) {
    issues.push({ name: 'Forma', level: shape.level });
    metrics.Forma = shape.deviation;
  }
  // Todos los controles de color corren a la vez; cada uno puede pedir además que el color esté centrado.
  Object.entries(calibration.colorChecks).forEach(([key, check]) => {
    const label = checkLabel(key, check);
    const placement = colorPlacement(blob, lab, check.lab);
    metrics[label] = placement.fraction;
    issues.push({ name: label, level: colorCheckLevel(placement.fraction, check.minPercent / 100) });
    if (check.centered && placement.fraction > 0) {
      issues.push({ name: `${label} corrido`, level: centeredLevel(placement, check.centerTolerance || 0.2) });
    }
  });
  const worst = issues.reduce((current, issue) => Math.max(current, levels.indexOf(issue.level)), 0);
  const health = Math.max(0.06, 1 - issues.reduce((sum, issue) => sum + penalty[issue.level], 0));
  return {
    level: issues.length ? levels[worst] : 'bien',
    health: issues.length ? health : 1,
    evaluated: issues.length > 0,
    failures: issues.filter((issue) => issue.level !== 'bien'),
    metrics
  };
}
