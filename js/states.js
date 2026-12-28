// Estados de horneado y su relación con las clases del modelo.
export const bakeStates = ['ok', 'pasada', 'quemada'];

export const stateLabels = { ok: 'OK', pasada: 'Pasada', quemada: 'Quemada', otro: 'Sin definir', dudoso: 'Dudoso' };

// Toma el nombre de clase de Teachable Machine y lo lleva a un estado conocido.
export function mapClassToState(className) {
  const name = className.toLowerCase();
  if (name.includes('quem')) return 'quemada';
  if (name.includes('pasad')) return 'pasada';
  if (name.includes('ok') || name.includes('bien') || name.includes('buen')) return 'ok';
  return 'otro';
}

// Fotos por estado: mínimo para poder entrenar y objetivo para un modelo confiable.
export const minPerState = 10;
export const targetPerState = 200;
