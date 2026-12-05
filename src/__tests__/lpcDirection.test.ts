import { describe, expect, it } from 'vitest';
import { lpcDirection } from '../rules/lpcDirection';

describe('lpcDirection (fila del sprite LPC según el ángulo)', () => {
  it('ejes principales (Y hacia abajo, como Phaser)', () => {
    expect(lpcDirection(0)).toBe('right');
    expect(lpcDirection(Math.PI)).toBe('left');
    expect(lpcDirection(Math.PI / 2)).toBe('down');
    expect(lpcDirection(-Math.PI / 2)).toBe('up');
  });

  it('las diagonales exactas miran de lado', () => {
    expect(lpcDirection(Math.PI / 4)).toBe('right');
    expect(lpcDirection((3 * Math.PI) / 4)).toBe('left');
    expect(lpcDirection(-Math.PI / 4)).toBe('right');
    expect(lpcDirection((-3 * Math.PI) / 4)).toBe('left');
  });

  it('casi vertical mira arriba o abajo', () => {
    expect(lpcDirection(-Math.PI / 2 + 0.3)).toBe('up');
    expect(lpcDirection(Math.PI / 2 - 0.3)).toBe('down');
  });
});
