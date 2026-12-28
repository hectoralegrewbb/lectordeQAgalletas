// Carga diferida de las librerías incluidas en lib/ (una sola vez por URL).
const pending = new Map();

export function loadScript(url) {
  if (!pending.has(url)) {
    pending.set(url, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        pending.delete(url);
        reject(new Error(`No se pudo cargar ${url}`));
      };
      document.head.appendChild(script);
    }));
  }
  return pending.get(url);
}

// Copias locales: tfjs 1.3.1, @teachablemachine/image 0.8.5 y jszip 3.10.1 (funcionan sin internet).
export const cdnUrls = {
  tfjs: 'lib/tf.min.js',
  tmImage: 'lib/teachablemachine-image.min.js',
  jsZip: 'lib/jszip.min.js'
};
