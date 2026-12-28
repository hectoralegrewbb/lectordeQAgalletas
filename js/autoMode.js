// Modo soporte fijo: registra solo cada X segundos y avisa fuerte si detecta quemado.
import { showToast, vibrate } from './ui.js';

export function createAutoMode({ batchLog }) {
  const toggleEl = document.getElementById('autoToggle');
  const intervalEl = document.getElementById('autoInterval');
  const statusEl = document.getElementById('autoStatus');
  let timer = null;
  let wakeLock = null;
  let audioContext = null;
  let autoCount = 0;

  function beep() {
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((offset) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, audioContext.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + offset + 0.2);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(audioContext.currentTime + offset);
      oscillator.stop(audioContext.currentTime + offset + 0.2);
    });
  }

  async function keepScreenOn() {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch {
      wakeLock = null;
    }
  }

  async function runOnce() {
    const result = await batchLog.saveCurrent({ auto: true });
    if (!result) {
      statusEl.textContent = 'Esperando modelo y producto en cuadro…';
      return;
    }
    autoCount += 1;
    statusEl.textContent = `${autoCount} registros automáticos · último: ${new Date().toLocaleTimeString('es-AR', { hour12: false })}`;
    if (result.state === 'quemada') {
      beep();
      vibrate([200, 100, 200, 100, 200]);
      showToast(result.pieces ? `¡${result.pieces.mal} piezas mal!` : '¡Quemada detectada!');
    }
  }

  function start() {
    stop();
    autoCount = 0;
    const seconds = Number(intervalEl.value);
    statusEl.textContent = `Registrando cada ${seconds} s`;
    timer = setInterval(runOnce, seconds * 1000);
    keepScreenOn();
    // El primer toque del usuario habilita el audio en móviles.
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    wakeLock?.release?.();
    wakeLock = null;
  }

  function sync() {
    if (toggleEl.checked) start();
    else {
      stop();
      statusEl.textContent = 'Apagado';
    }
  }

  toggleEl.addEventListener('change', sync);
  intervalEl.addEventListener('change', () => { if (toggleEl.checked) start(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && toggleEl.checked) keepScreenOn();
  });

  return {
    pause() { if (timer) stop(); },
    resume() { if (toggleEl.checked && !timer) start(); }
  };
}
