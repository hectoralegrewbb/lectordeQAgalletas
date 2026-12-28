// Cámara trasera y recorte del cuadro guía (70% del lado corto visible).
const guideRatio = 0.7;

export function createCamera(videoEl) {
  let stream = null;

  async function start() {
    stop();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } }
    });
    videoEl.srcObject = stream;
    await videoEl.play();
  }

  function stop() {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  function getTrack() {
    return stream ? stream.getVideoTracks()[0] : null;
  }

  // Linterna: solo en navegadores/teléfonos que exponen "torch" (Chrome en Android, por ejemplo).
  function hasTorch() {
    const track = getTrack();
    return Boolean(track?.getCapabilities?.().torch);
  }

  async function setTorch(on) {
    const track = getTrack();
    if (!track) return false;
    await track.applyConstraints({ advanced: [{ torch: on }] });
    return true;
  }

  function isActive() {
    return Boolean(stream) && videoEl.videoWidth > 0;
  }

  // Mapea el cuadro guía (en pantalla, con object-fit: cover) a coordenadas del video.
  function getGuideRect() {
    const videoWidth = videoEl.videoWidth;
    const videoHeight = videoEl.videoHeight;
    const displayWidth = videoEl.clientWidth;
    const displayHeight = videoEl.clientHeight;
    const scale = Math.max(displayWidth / videoWidth, displayHeight / videoHeight);
    const side = (guideRatio * Math.min(displayWidth, displayHeight)) / scale;
    return { x: (videoWidth - side) / 2, y: (videoHeight - side) / 2, side };
  }

  // Todo lo que se ve en pantalla (sin la parte recortada por object-fit: cover), con el lado mayor = maxSide.
  function grabVisible(maxSide, targetCanvas) {
    const videoWidth = videoEl.videoWidth;
    const videoHeight = videoEl.videoHeight;
    const scale = Math.max(videoEl.clientWidth / videoWidth, videoEl.clientHeight / videoHeight);
    const sourceWidth = videoEl.clientWidth / scale;
    const sourceHeight = videoEl.clientHeight / scale;
    const factor = maxSide / Math.max(sourceWidth, sourceHeight);
    const canvas = targetCanvas || document.createElement('canvas');
    canvas.width = Math.round(sourceWidth * factor);
    canvas.height = Math.round(sourceHeight * factor);
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(
      videoEl, (videoWidth - sourceWidth) / 2, (videoHeight - sourceHeight) / 2, sourceWidth, sourceHeight,
      0, 0, canvas.width, canvas.height
    );
    return canvas;
  }

  function grabSquare(size, targetCanvas) {
    const canvas = targetCanvas || document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const rect = getGuideRect();
    canvas.getContext('2d').drawImage(videoEl, rect.x, rect.y, rect.side, rect.side, 0, 0, size, size);
    return canvas;
  }

  return { start, stop, isActive, grabSquare, grabVisible, hasTorch, setTorch };
}
