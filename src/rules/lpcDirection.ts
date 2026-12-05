export type LpcDirection = 'up' | 'left' | 'down' | 'right';

/**
 * Convierte un ángulo (radianes, eje Y hacia abajo como en Phaser) en una de las
 * 4 direcciones de los sprites LPC. Las diagonales van al eje horizontal para
 * que el personaje mire de lado al apuntar en diagonal.
 */
export function lpcDirection(angle: number): LpcDirection {
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  if (Math.abs(x) >= Math.abs(y) - 1e-9) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}
