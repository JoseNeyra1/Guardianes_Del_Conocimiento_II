import type Phaser from 'phaser';

/** Estilo de los carteles de las salas (texto en negrita sobre fondo oscuro). */
export function labelStyle(
  color: string,
  pad: { x: number; y: number },
  fontSize = '12px',
  bg = '#110c15ee'
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: 'Glifos, Consolas, "Segoe UI", monospace',
    fontSize,
    fontStyle: 'bold',
    color,
    backgroundColor: bg,
    padding: pad
  };
}
