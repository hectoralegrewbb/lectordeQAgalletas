// Evalúa una pieza: horneado, forma y controles de color (cobertura, relleno).
import { deltaE } from './color.js';

export const levels = ['bien', 'regular', 'mal'];
export const levelLabels = { bien: 'Bien', regular: 'Regular', mal: 'Mal' };
export const issueNames = { horneado: 'Horneado', forma: 'Forma', cobertura: 'Cobertura', relleno: 'Relleno' };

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

function colorCheckLevel(fraction, minFraction) {
  if (fraction < minFraction * 0.6) return 'mal';
  if (fraction < minFraction) return 'regular';
  return 'bien';
}

export function inspectPiece(blob, lab, calibration, modelResult) {
  const issues = [];
  const metrics = {};
  const bake = bakeLevel(blob, calibration, modelResult);
  if (bake) issues.push({ name: 'horneado', level: bake });
  const shape = shapeLevel(blob, calibration);
  if (shape.level) {
    issues.push({ name: 'forma', level: shape.level });
    metrics.forma = shape.deviation;
  }
  Object.entries(calibration.colorChecks).forEach(([name, check]) => {
    const fraction = colorFraction(blob, lab, check.lab);
    metrics[name] = fraction;
    issues.push({ name, level: colorCheckLevel(fraction, check.minPercent / 100) });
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
