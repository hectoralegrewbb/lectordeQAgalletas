// Registro de lotes: guarda el resultado del análisis con hora, producto y una miniatura.
import { recordStore } from './storage.js';
import { stateLabels } from './states.js';
import { showToast, vibrate, flashScreen } from './ui.js';

const thumbSize = 160;
const visibleRows = 30;

export function createBatchLog({ camera, getProduct, getCurrentResult }) {
  const listEl = document.getElementById('recordList');
  const summaryEl = document.getElementById('recordSummary');
  const batchInput = document.getElementById('batchCode');
  const thumbUrls = [];

  function toBlob(canvas) {
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  }

  async function render() {
    const records = (await recordStore.getAll()).reverse();
    thumbUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
    const counts = { ok: 0, pasada: 0, quemada: 0 };
    records.forEach((record) => { if (counts[record.state] !== undefined) counts[record.state] += 1; });
    summaryEl.innerHTML = records.length
      ? `${records.length} registros · <b data-state="ok">${counts.ok} OK</b> · <b data-state="pasada">${counts.pasada} pasadas</b> · <b data-state="quemada">${counts.quemada} quemadas</b>`
      : 'Todavía no hay registros.';
    listEl.innerHTML = records.slice(0, visibleRows).map((record) => {
      const url = record.thumb ? URL.createObjectURL(record.thumb) : '';
      if (url) thumbUrls.push(url);
      return `<li data-state="${record.state}">
        ${url ? `<img src="${url}" alt="">` : '<span class="thumbEmpty"></span>'}
        <div><strong>${record.label || `${stateLabels[record.state] || record.state} · ${(record.confidence * 100).toFixed(0)}%`}</strong>
        <small>${capitalize(record.product)}${record.batch ? ` · lote ${record.batch}` : ''}${record.mode === 'auto' ? ' · auto' : ''} · ${formatTime(record.createdAt)}</small></div>
        <button class="recordDelete" data-id="${record.id}" aria-label="Borrar registro">×</button></li>`;
    }).join('');
  }

  // auto = true viene del modo soporte fijo: sin flash ni aviso por cada registro.
  // quiet = true viene de la captura con marcas, que ya avisa por su cuenta.
  async function saveCurrent({ auto = false, quiet = false } = {}) {
    const result = getCurrentResult();
    if (!result) {
      if (!auto) showToast('Primero cargá un modelo y apuntá al producto');
      return null;
    }
    const thumb = camera.isActive() ? await toBlob(camera.grabSquare(thumbSize)) : null;
    await recordStore.add({
      product: getProduct(),
      batch: batchInput.value.trim(),
      state: result.state,
      className: result.className,
      confidence: result.confidence,
      probabilities: result.probabilities,
      mode: auto ? 'auto' : 'manual',
      label: result.label || '',
      pieces: result.pieces || null,
      thumb
    });
    if (!auto && !quiet) {
      flashScreen();
      vibrate(result.state === 'quemada' ? [80, 40, 80] : 30);
      showToast(`Registrado: ${stateLabels[result.state] || result.state}`);
    }
    render();
    return result;
  }

  function csvCell(value) {
    const text = String(value ?? '');
    return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  // Coma decimal para Excel en español.
  function decimal(value) {
    return value.toFixed(3).replace('.', ',');
  }

  // Columnas de fallas según los controles que aparezcan en los registros (Horneado, Forma, Centro de dulce…).
  let failureNames = [];
  const pieceColumns = () => ['piezas', 'bien', 'regular', 'mal', ...failureNames.map((name) => `falla ${name}`)];

  function pieceValues(pieces) {
    if (!pieces) return pieceColumns().map(() => '');
    return [pieces.total, pieces.bien, pieces.regular, pieces.mal, ...failureNames.map((name) => pieces.fallas?.[name] || 0)];
  }

  async function exportCsv() {
    const records = await recordStore.getAll();
    if (!records.length) {
      showToast('No hay registros para exportar');
      return;
    }
    const classNames = [...new Set(records.flatMap((record) => Object.keys(record.probabilities || {})))];
    failureNames = [...new Set(records.flatMap((record) => Object.keys(record.pieces?.fallas || {})))];
    const header = ['fecha', 'hora', 'producto', 'lote', 'modo', 'resultado', 'clase', 'confianza', ...classNames.map((name) => `prob_${name}`), ...pieceColumns()];
    const rows = records.map((record) => {
      const date = new Date(record.createdAt);
      return [
        date.toLocaleDateString('es-AR'), date.toLocaleTimeString('es-AR', { hour12: false }), record.product, record.batch, record.mode || 'manual',
        record.label || stateLabels[record.state] || record.state, record.className, decimal(record.confidence),
        ...classNames.map((name) => decimal(record.probabilities?.[name] ?? 0)),
        ...pieceValues(record.pieces)
      ].map(csvCell).join(';');
    });
    // BOM + ; para que Excel en español lo abra directo con tildes y columnas.
    const blob = new Blob(['\ufeff' + [header.join(';'), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `registro-lotes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  async function clearAll() {
    if (!confirm('¿Borrar todo el registro de lotes de este teléfono?')) return;
    await recordStore.clear();
    render();
    showToast('Registro borrado');
  }

  listEl.addEventListener('click', async (event) => {
    const button = event.target.closest('.recordDelete');
    if (!button) return;
    await recordStore.remove(Number(button.dataset.id));
    render();
  });
  document.getElementById('saveRecord').addEventListener('click', () => saveCurrent());
  document.getElementById('exportCsv').addEventListener('click', exportCsv);
  document.getElementById('clearRecords').addEventListener('click', clearAll);

  return { render, saveCurrent };
}
