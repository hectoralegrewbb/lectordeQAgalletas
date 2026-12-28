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

  function grabSquare(size, targetCanvas) {
    const canvas = targetCanvas || document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const rect = getGuideRect();
    canvas.getContext('2d').drawImage(videoEl, rect.x, rect.y, rect.side, rect.side, 0, 0, size, size);
    return canvas;
  }

  return { start, stop, isActive, grabSquare };
}
