let cachedWebGL: boolean | null = null;

export function isWebGLAvailable(): boolean {
  if (cachedWebGL !== null) return cachedWebGL;
  if (typeof window === 'undefined') {
    cachedWebGL = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    cachedWebGL = Boolean(gl);
  } catch {
    cachedWebGL = false;
  }
  return cachedWebGL;
}
