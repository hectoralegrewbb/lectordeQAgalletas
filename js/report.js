// Captura con marcas y reporte del día (página imprimible → "Guardar como PDF").
import { recordStore, captureStore } from './storage.js';
import { stateLabels } from './states.js';
import { issueNames } from './vision/inspector.js';
import { showToast, flashScreen, vibrate } from './ui.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

function sameDay(timestamp, dayText) {
  const date = new Date(timestamp);
  const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return local === dayText;
}

const timeText = (timestamp) => new Date(timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

export function createReport({ pieceMode, batchLog, getProduct }) {
  const dayInput = document.getElementById('reportDay');
  const batchInput = document.getElementById('batchCode');
  const today = new Date();
  dayInput.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  async function captureNow() {
    const snapshot = pieceMode.renderSnapshot();
    const result = pieceMode.getResult();
    if (!snapshot || !result) {
      showToast('No hay piezas evaluadas para capturar');
      return;
    }
    const blob = await new Promise((resolve) => snapshot.toBlob(resolve, 'image/jpeg', 0.85));
    await captureStore.add({ product: getProduct(), batch: batchInput.value.trim(), label: result.label, pieces: result.pieces, blob });
    await batchLog.saveCurrent({ quiet: true });
    flashScreen();
    vibrate(40);
    showToast(`Captura guardada: ${result.label}`);
  }

  function statsBlock(records) {
    const withPieces = records.filter((record) => record.pieces);
    const totals = { total: 0, bien: 0, regular: 0, mal: 0, fallas: {} };
    withPieces.forEach(({ pieces }) => {
      ['total', 'bien', 'regular', 'mal'].forEach((key) => { totals[key] += pieces[key]; });
      Object.entries(pieces.fallas || {}).forEach(([name, value]) => { totals.fallas[name] = (totals.fallas[name] || 0) + value; });
    });
    const percent = (value) => (totals.total ? `${Math.round((value / totals.total) * 100)}%` : '–');
    const fallas = Object.entries(totals.fallas).sort((a, b) => b[1] - a[1])
      .map(([name, value]) => `<li>${escapeHtml(issueNames[name] || name)}: <b>${value}</b></li>`).join('') || '<li>Sin fallas registradas</li>';
    const byState = { ok: 0, pasada: 0, quemada: 0 };
    records.filter((record) => !record.pieces).forEach((record) => { if (byState[record.state] !== undefined) byState[record.state] += 1; });
    return `
      <section class="cards">
        <div><small>Registros</small><b>${records.length}</b></div>
        <div><small>Piezas evaluadas</small><b>${totals.total}</b></div>
        <div class="bien"><small>Bien</small><b>${totals.bien}</b><em>${percent(totals.bien)}</em></div>
        <div class="regular"><small>Regular</small><b>${totals.regular}</b><em>${percent(totals.regular)}</em></div>
        <div class="mal"><small>Mal</small><b>${totals.mal}</b><em>${percent(totals.mal)}</em></div>
      </section>
      <section class="cols">
        <div><h2>Fallas por tipo</h2><ul>${fallas}</ul></div>
        ${byState.ok + byState.pasada + byState.quemada ? `<div><h2>Registros de vista Cuadro</h2><ul>
          <li>OK: <b>${byState.ok}</b></li><li>Pasada: <b>${byState.pasada}</b></li><li>Quemada: <b>${byState.quemada}</b></li>
        </ul></div>` : ''}
      </section>`;
  }

  async function buildHtml(dayText) {
    const records = (await recordStore.getAll()).filter((record) => sameDay(record.createdAt, dayText));
    const captures = (await captureStore.getAll()).filter((capture) => sameDay(capture.createdAt, dayText));
    const products = [...new Set([...records, ...captures].map((item) => item.product))];
    const rows = records.map((record) => `<tr>
      <td>${timeText(record.createdAt)}</td><td>${escapeHtml(record.product)}</td><td>${escapeHtml(record.batch)}</td>
      <td>${escapeHtml(record.mode === 'auto' ? 'auto' : 'manual')}</td>
      <td>${escapeHtml(record.label || `${stateLabels[record.state] || record.state} · ${Math.round(record.confidence * 100)}%`)}</td></tr>`).join('');
    const gallery = (await Promise.all(captures.map(async (capture) => `<figure>
      <img src="${await blobToDataUrl(capture.blob)}" alt="">
      <figcaption><b>${timeText(capture.createdAt)}</b> · ${escapeHtml(capture.product)}${capture.batch ? ` · lote ${escapeHtml(capture.batch)}` : ''}<br>${escapeHtml(capture.label)}</figcaption>
    </figure>`))).join('');
    const [year, month, day] = dayText.split('-');
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reporte de calidad ${day}-${month}-${year} · Lector de QA de Galletas</title>
<style>
  body { font-family: system-ui, sans-serif; color: #1b1612; margin: 0; padding: 24px; max-width: 900px; margin-inline: auto; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 3px solid #e8a33d; padding-bottom: 12px; }
  h1 { font-size: 1.4rem; margin: 0; } h2 { font-size: 1rem; margin: 18px 0 8px; }
  header p { margin: 4px 0 0; color: #6b5e52; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-top: 16px; }
  .cards div { border: 1px solid #ddd2c6; border-radius: 10px; padding: 10px; display: grid; }
  .cards small { color: #6b5e52; } .cards b { font-size: 1.5rem; } .cards em { font-style: normal; color: #6b5e52; }
  .cards .bien { border-color: #3fbf6f; } .cards .regular { border-color: #f0b429; } .cards .mal { border-color: #e5484d; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  ul { margin: 0; padding-left: 18px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
  th, td { text-align: left; padding: 6px; border-bottom: 1px solid #eee4d9; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
  figure { margin: 0; border: 1px solid #ddd2c6; border-radius: 10px; overflow: hidden; break-inside: avoid; }
  figure img { width: 100%; display: block; } figcaption { padding: 8px; font-size: 0.85rem; }
  button { background: #e8a33d; border: 0; border-radius: 10px; padding: 12px 16px; font-weight: 700; font-size: 1rem; cursor: pointer; }
  @media print { button { display: none; } body { padding: 0; } }
</style></head><body>
<header><div><h1>Reporte de calidad</h1><p>Lector de QA de Galletas · ${day}/${month}/${year}${products.length ? ` · ${escapeHtml(products.join(', '))}` : ''}</p></div>
<button onclick="window.print()">Guardar como PDF</button></header>
${statsBlock(records)}
<h2>Capturas (${captures.length})</h2>
${captures.length ? `<div class="gallery">${gallery}</div>` : '<p>No hay capturas ese día.</p>'}
<h2>Registros (${records.length})</h2>
${records.length ? `<table><thead><tr><th>Hora</th><th>Producto</th><th>Lote</th><th>Modo</th><th>Resultado</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No hay registros ese día.</p>'}
<p style="color:#6b5e52;font-size:.8rem;margin-top:24px">Generado ${new Date().toLocaleString('es-AR', { hour12: false })}</p>
</body></html>`;
  }

  async function openReport() {
    // La ventana se abre en el mismo toque para que el navegador no la bloquee.
    const reportWindow = window.open('', '_blank');
    const html = await buildHtml(dayInput.value);
    if (!reportWindow) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      link.download = `reporte-calidad-${dayInput.value}.html`;
      link.click();
      return;
    }
    reportWindow.document.open();
    reportWindow.document.write(html);
    reportWindow.document.close();
  }

  document.getElementById('captureMarked').addEventListener('click', captureNow);
  document.getElementById('openReport').addEventListener('click', openReport);

  return { buildHtml };
}
