// Vista por pieza: separa cada galletita, la evalúa y le dibuja encima una barra de vida.
import { segment, measureBackground } from './vision/segmenter.js';
import { inspectPiece, levels, checkLabel } from './vision/inspector.js';
import { labToCss } from './vision/color.js';
import { toSlug } from './products.js';
import { getCalibration, saveCalibration, resetCalibration, buildReference, buildColorCheck } from './vision/calibration.js';
import { mapClassToState } from './states.js';
import { showToast, vibrate } from './ui.js';

const analysisSide = 320;
const cropSourceSide = 720;
const intervalMs = 300;
const maxClassified = 12;
const levelColors = { bien: '#3fbf6f', regular: '#f0b429', mal: '#e5484d' };
const levelToState = { bien: 'ok', regular: 'pasada', mal: 'quemada' };
const markerKey = 'lectorQa.markerStyle';

// Íconos dibujados a mano (no emojis) para que se vean igual en todos los teléfonos.
function drawIcon(ctx, level, centerX, centerY, radius) {
  ctx.save();
  ctx.lineWidth = radius * 0.28;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (level === 'regular') {
    ctx.fillStyle = levelColors.regular;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - radius * 1.05);
    ctx.lineTo(centerX + radius * 1.1, centerY + radius * 0.85);
    ctx.lineTo(centerX - radius * 1.1, centerY + radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1b1208';
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - radius * 0.4);
    ctx.lineTo(centerX, centerY + radius * 0.2);
    ctx.stroke();
    ctx.fillStyle = '#1b1208';
    ctx.beginPath();
    ctx.arc(centerX, centerY + radius * 0.55, radius * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = levelColors[level];
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    if (level === 'bien') {
      ctx.moveTo(centerX - radius * 0.45, centerY + radius * 0.02);
      ctx.lineTo(centerX - radius * 0.1, centerY + radius * 0.38);
      ctx.lineTo(centerX + radius * 0.5, centerY - radius * 0.35);
    } else {
      const arm = radius * 0.4;
      ctx.moveTo(centerX - arm, centerY - arm);
      ctx.lineTo(centerX + arm, centerY + arm);
      ctx.moveTo(centerX + arm, centerY - arm);
      ctx.lineTo(centerX - arm, centerY + arm);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function createPieceMode({ camera, getProduct, analyzeMode }) {
  const overlay = document.getElementById('pieceOverlay');
  const context = overlay.getContext('2d');
  const panel = document.getElementById('piecePanel');
  const summaryEl = document.getElementById('pieceSummary');
  const calibrationInfoEl = document.getElementById('calibrationInfo');
  const checkNameInput = document.getElementById('checkName');
  const checkListEl = document.getElementById('checkList');
  const shapeRange = document.getElementById('shapeTolerance');
  const shapeValue = document.getElementById('shapeToleranceValue');
  const markerSelect = document.getElementById('markerStyle');
  markerSelect.value = localStorage.getItem(markerKey) || 'bar';
  const smallCanvas = document.createElement('canvas');
  const bigCanvas = document.createElement('canvas');
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = 224;
  cropCanvas.height = 224;

  let active = false;
  let busy = false;
  let timer = null;
  let pickArmed = false;
  let lastSegmentation = null;
  let pieces = [];
  let bakeCache = [];

  const calibration = () => getCalibration(getProduct());

  function renderCalibrationInfo() {
    const current = calibration();
    const checks = Object.entries(current.colorChecks).map(([key, check]) => `${checkLabel(key, check)} ≥ ${check.minPercent}%${check.centered ? ' y centrado' : ''}`);
    renderCheckList(current);
    calibrationInfoEl.textContent = [
      current.background ? 'Fondo calibrado' : 'Fondo automático (borde de la imagen)',
      current.reference ? `Pieza de referencia (${current.reference.samples} piezas)` : 'Sin pieza de referencia: no mide forma',
      checks.length ? checks.join(' · ') : 'Sin controles de color'
    ].join(' · ');
    shapeRange.value = Math.round(current.shapeTolerance * 100);
    shapeValue.textContent = `${shapeRange.value}%`;
  }

  async function classify(blob, segmentation) {
    const model = analyzeMode.getModel();
    if (!model) return null;
    const factor = bigCanvas.width / segmentation.width;
    const side = Math.max(blob.box.width, blob.box.height) * factor * 1.15;
    const centerX = (blob.box.x + blob.box.width / 2) * factor;
    const centerY = (blob.box.y + blob.box.height / 2) * factor;
    cropCanvas.getContext('2d').drawImage(bigCanvas, centerX - side / 2, centerY - side / 2, side, side, 0, 0, 224, 224);
    const predictions = await model.predict(cropCanvas);
    const best = predictions.reduce((top, prediction) => (prediction.probability > top.probability ? prediction : top));
    return { state: mapClassToState(best.className), confidence: best.probability };
  }

  async function analyze() {
    if (busy || !camera.isActive()) return;
    busy = true;
    try {
      camera.grabVisible(analysisSide, smallCanvas);
      const current = calibration();
      const radiusHint = current.reference ? Math.sqrt(current.reference.area / Math.PI) : 0;
      const segmentation = segment(
        smallCanvas.getContext('2d').getImageData(0, 0, smallCanvas.width, smallCanvas.height),
        current.background,
        radiusHint
      );
      if (analyzeMode.getModel()) camera.grabVisible(cropSourceSide, bigCanvas);
      const evaluated = [];
      const nextCache = [];
      const reuseDistance = (segmentation.radius * 0.6) ** 2;
      let classified = 0;
      for (const blob of segmentation.blobs) {
        if (blob.touchesBorder) {
          evaluated.push({ box: blob.box, partial: true });
          continue;
        }
        // Con muchas piezas se clasifican hasta 12 por vuelta; las demás reusan el resultado de la vuelta anterior.
        const centerX = blob.box.x + blob.box.width / 2;
        const centerY = blob.box.y + blob.box.height / 2;
        const cached = bakeCache.find((entry) => (entry.x - centerX) ** 2 + (entry.y - centerY) ** 2 <= reuseDistance);
        let modelResult = cached ? cached.result : null;
        if (!modelResult && classified < maxClassified) {
          modelResult = await classify(blob, segmentation);
          if (modelResult) classified += 1;
        }
        if (modelResult) nextCache.push({ x: centerX, y: centerY, result: modelResult });
        evaluated.push({ box: blob.box, center: blob.center, radius: blob.radius, partial: false, ...inspectPiece(blob, segmentation.lab, current, modelResult) });
      }
      bakeCache = nextCache;
      lastSegmentation = segmentation;
      pieces = evaluated;
      draw();
      updateSummary();
    } finally {
      busy = false;
    }
  }

  // Dibuja marcos y barras en cualquier contexto (pantalla o captura) con la escala que corresponda.
  function drawPieces(ctx, scaleX, scaleY, unit) {
    // Con muchas piezas en cuadro los nombres de las fallas se pisan: quedan solo las marcas y el resumen.
    const showLabels = pieces.filter((piece) => !piece.partial).length <= 12;
    ctx.lineWidth = 2 * unit;
    ctx.font = `600 ${11 * unit}px system-ui, sans-serif`;
    ctx.textBaseline = 'bottom';
    pieces.forEach((piece) => {
      let x = piece.box.x * scaleX;
      let y = piece.box.y * scaleY;
      let width = piece.box.width * scaleX;
      let height = piece.box.height * scaleY;
      if (!piece.partial) {
        x = (piece.center.x - piece.radius) * scaleX;
        y = (piece.center.y - piece.radius) * scaleY;
        width = piece.radius * 2 * scaleX;
        height = piece.radius * 2 * scaleY;
      }
      if (piece.partial) {
        ctx.setLineDash([4 * unit, 4 * unit]);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.strokeRect(x, y, width, height);
        ctx.setLineDash([]);
        return;
      }
      const color = levelColors[piece.level];
      ctx.strokeStyle = color;
      // Círculo de la misma área que la pieza: se lee mejor que un rectángulo cuando van pegadas.
      ctx.beginPath();
      ctx.ellipse(piece.center.x * scaleX, piece.center.y * scaleY, piece.radius * scaleX, piece.radius * scaleY, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (markerSelect.value === 'icons') {
        const radius = Math.max(10 * unit, Math.min(18 * unit, width * 0.16));
        drawIcon(ctx, piece.level, x + width / 2, y, radius);
        if (showLabels && piece.failures.length) {
          const text = piece.failures.map((issue) => issue.name).join(' · ');
          const textWidth = ctx.measureText(text).width;
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(x + width / 2 - textWidth / 2 - 3 * unit, y - radius - 16 * unit, textWidth + 6 * unit, 13 * unit);
          ctx.fillStyle = '#fff';
          ctx.fillText(text, x + width / 2 - textWidth / 2, y - radius - 4 * unit);
        }
        return;
      }
      const barWidth = Math.max(36 * unit, width);
      const barX = x + (width - barWidth) / 2;
      const barY = y - 10 * unit;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(barX - unit, barY - unit, barWidth + 2 * unit, 8 * unit);
      ctx.fillStyle = color;
      ctx.fillRect(barX, barY, barWidth * piece.health, 6 * unit);
      if (showLabels && piece.failures.length) {
        const text = piece.failures.map((issue) => issue.name).join(' · ');
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(barX - unit, barY - 15 * unit, ctx.measureText(text).width + 6 * unit, 13 * unit);
        ctx.fillStyle = '#fff';
        ctx.fillText(text, barX + 2 * unit, barY - 3 * unit);
      }
    });
  }

  function draw() {
    const ratio = window.devicePixelRatio || 1;
    const width = overlay.clientWidth;
    const height = overlay.clientHeight;
    if (overlay.width !== Math.round(width * ratio)) overlay.width = Math.round(width * ratio);
    if (overlay.height !== Math.round(height * ratio)) overlay.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!lastSegmentation) return;
    drawPieces(context, width / lastSegmentation.width, height / lastSegmentation.height, 1);
  }

  function counts() {
    const evaluated = pieces.filter((piece) => !piece.partial);
    const result = { total: evaluated.length, bien: 0, regular: 0, mal: 0, fallas: {} };
    evaluated.forEach((piece) => {
      result[piece.level] += 1;
      piece.failures.forEach((issue) => { result.fallas[issue.name] = (result.fallas[issue.name] || 0) + 1; });
    });
    return result;
  }

  function summaryText(count) {
    return `${count.bien} bien · ${count.regular} regular · ${count.mal} mal`;
  }

  let lastMalCount = 0;
  function updateSummary() {
    const count = counts();
    const worst = count.mal ? 'mal' : (count.regular ? 'regular' : 'bien');
    if (!count.total) {
      analyzeMode.setVerdict('idle', 'Sin piezas', 'Apuntá a la cinta o la bandeja');
    } else {
      analyzeMode.setVerdict(levelToState[worst], summaryText(count), `${count.total} piezas en cuadro`);
    }
    if (count.mal > lastMalCount) vibrate([120, 60, 120]);
    lastMalCount = count.mal;
    const fallas = Object.entries(count.fallas).map(([name, total]) => `${name}: ${total}`).join(' · ');
    summaryEl.textContent = count.total ? `${count.total} piezas${fallas ? ` · fallas → ${fallas}` : ' · sin fallas'}` : 'Sin piezas en cuadro';
  }

  function getResult() {
    const count = counts();
    if (!count.total) return null;
    const worst = count.mal ? 'mal' : (count.regular ? 'regular' : 'bien');
    return {
      state: levelToState[worst],
      label: summaryText(count),
      className: 'piezas',
      confidence: count.bien / count.total,
      probabilities: Object.fromEntries(levels.map((level) => [level, count[level] / count.total])),
      pieces: count
    };
  }

  // Imagen en alta con las marcas dibujadas, para la captura y el reporte.
  function renderSnapshot() {
    if (!lastSegmentation || !camera.isActive()) return null;
    const canvas = camera.grabVisible(960, document.createElement('canvas'));
    const unit = canvas.width / overlay.clientWidth;
    drawPieces(canvas.getContext('2d'), canvas.width / lastSegmentation.width, canvas.height / lastSegmentation.height, unit);
    return canvas;
  }

  function calibrateBackground() {
    camera.grabVisible(analysisSide, smallCanvas);
    const current = calibration();
    current.background = measureBackground(smallCanvas.getContext('2d').getImageData(0, 0, smallCanvas.width, smallCanvas.height));
    saveCalibration(getProduct(), current);
    renderCalibrationInfo();
    showToast('Fondo calibrado. Ahora poné piezas buenas en cuadro.');
  }

  function calibrateReference() {
    const reference = lastSegmentation ? buildReference(lastSegmentation.blobs) : null;
    if (!reference) {
      showToast('No veo piezas completas en cuadro');
      return;
    }
    const current = calibration();
    current.reference = reference;
    saveCalibration(getProduct(), current);
    renderCalibrationInfo();
    showToast(`Referencia tomada de ${reference.samples} piezas`);
  }

  function renderCheckList(current) {
    const escape = (text) => String(text).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
    checkListEl.innerHTML = Object.entries(current.colorChecks).map(([key, check]) => `<li data-key="${escape(key)}">
      <span class="checkSwatch" style="background:${labToCss(check.lab)}"></span>
      <div><strong>${escape(checkLabel(key, check))}</strong><br>
        <small>mínimo <input type="number" class="minInput" data-action="min" min="1" max="100" value="${check.minPercent}">% de la pieza</small></div>
      <label><input type="checkbox" data-action="centered" ${check.centered ? 'checked' : ''}>Centrado</label>
      <button class="recordDelete" data-action="remove" aria-label="Quitar control">×</button>
    </li>`).join('');
  }

  let pendingCheckName = '';
  function armColorPick() {
    pendingCheckName = checkNameInput.value.trim();
    if (!pendingCheckName) {
      showToast('Poné un nombre para el control, por ejemplo Centro de dulce');
      checkNameInput.focus();
      return;
    }
    pickArmed = true;
    overlay.classList.add('isPicking');
    // La cámara queda arriba de la calibración: la traemos a la vista para poder tocar el color.
    overlay.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast(`Tocá el color de "${pendingCheckName}" en una pieza buena`);
  }

  function pickColor(event) {
    if (!pickArmed || !lastSegmentation) return;
    const rect = overlay.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * lastSegmentation.width);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * lastSegmentation.height);
    const current = calibration();
    const key = toSlug(pendingCheckName) || 'control';
    const previous = current.colorChecks[key];
    current.colorChecks[key] = { ...buildColorCheck(lastSegmentation, x, y, pendingCheckName), centered: Boolean(previous?.centered) };
    saveCalibration(getProduct(), current);
    pickArmed = false;
    overlay.classList.remove('isPicking');
    checkNameInput.value = '';
    renderCalibrationInfo();
    showToast(`${pendingCheckName}: mínimo ${current.colorChecks[key].minPercent}% de la pieza`);
  }

  function onCheckListEvent(event) {
    const action = event.target.dataset.action;
    const key = event.target.closest('li')?.dataset.key;
    if (!action || !key) return;
    if (action === 'min' && event.type !== 'change') return;
    if (action !== 'min' && event.type !== 'click') return;
    const current = calibration();
    if (action === 'remove') delete current.colorChecks[key];
    if (action === 'centered') current.colorChecks[key].centered = event.target.checked;
    if (action === 'min') current.colorChecks[key].minPercent = Math.min(100, Math.max(1, Number(event.target.value) || 1));
    saveCalibration(getProduct(), current);
    renderCalibrationInfo();
  }
  checkListEl.addEventListener('click', onCheckListEvent);
  checkListEl.addEventListener('change', onCheckListEvent);

  document.getElementById('calibrateBackground').addEventListener('click', calibrateBackground);
  document.getElementById('calibrateReference').addEventListener('click', calibrateReference);
  document.getElementById('pickColor').addEventListener('click', armColorPick);
  document.getElementById('resetCalibration').addEventListener('click', () => {
    if (!confirm('¿Borrar la calibración de este producto?')) return;
    resetCalibration(getProduct());
    renderCalibrationInfo();
  });
  shapeRange.addEventListener('input', () => {
    const current = calibration();
    current.shapeTolerance = Number(shapeRange.value) / 100;
    saveCalibration(getProduct(), current);
    shapeValue.textContent = `${shapeRange.value}%`;
  });
  overlay.addEventListener('pointerdown', pickColor);
  markerSelect.addEventListener('change', () => {
    localStorage.setItem(markerKey, markerSelect.value);
    draw();
  });

  return {
    setActive(value) {
      active = value;
      panel.hidden = !value;
      overlay.hidden = !value;
      document.body.classList.toggle('isPieceView', value);
      analyzeMode.setPaused(value);
      clearInterval(timer);
      timer = value ? setInterval(analyze, intervalMs) : null;
      if (value) renderCalibrationInfo();
      else {
        pieces = [];
        bakeCache = [];
        lastSegmentation = null;
        context.clearRect(0, 0, overlay.width, overlay.height);
      }
    },
    isActive: () => active,
    refresh: () => { if (active) renderCalibrationInfo(); },
    getResult,
    renderSnapshot
  };
}
