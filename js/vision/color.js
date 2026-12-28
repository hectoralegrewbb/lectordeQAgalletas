// Conversión sRGB → CIELAB y distancia de color (ΔE76), suficiente para comparar tonos de horneado.
function toLinear(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function labCurve(value) {
  return value > 0.008856 ? Math.cbrt(value) : (7.787 * value) + 16 / 116;
}

export function rgbToLab(red, green, blue) {
  const r = toLinear(red);
  const g = toLinear(green);
  const b = toLinear(blue);
  const x = labCurve((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = labCurve(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = labCurve((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE(labA, labB) {
  return Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

// Lab de cada píxel en un Float32Array (3 valores por píxel).
export function imageToLab(imageData) {
  const { data, width, height } = imageData;
  const lab = new Float32Array(width * height * 3);
  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 3) {
    const [l, a, b] = rgbToLab(data[index], data[index + 1], data[index + 2]);
    lab[pixel] = l;
    lab[pixel + 1] = a;
    lab[pixel + 2] = b;
  }
  return lab;
}

export function labToCss([l, a, b]) {
  const y = (l + 16) / 116;
  const x = a / 500 + y;
  const z = y - b / 200;
  const inverse = (value) => (value ** 3 > 0.008856 ? value ** 3 : (value - 16 / 116) / 7.787);
  const [xx, yy, zz] = [inverse(x) * 0.95047, inverse(y), inverse(z) * 1.08883];
  const gamma = (value) => {
    const clamped = Math.min(1, Math.max(0, value));
    return Math.round(255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055));
  };
  return `rgb(${gamma(xx * 3.2406 - yy * 1.5372 - zz * 0.4986)}, ${gamma(-xx * 0.9689 + yy * 1.8758 + zz * 0.0415)}, ${gamma(xx * 0.0557 - yy * 0.204 + zz * 1.057)})`;
}
