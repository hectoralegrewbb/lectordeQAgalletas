// Feedback visual y háptico compartido.
const toastEl = document.getElementById('toast');
let toastTimer = null;

export function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('isOn');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('isOn'), 2200);
}

export function vibrate(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

export function flashScreen() {
  const flashEl = document.getElementById('flash');
  flashEl.classList.remove('isOn');
  void flashEl.offsetWidth;
  flashEl.classList.add('isOn');
}
