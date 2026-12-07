import type { SimEnemy } from '../enemies/types';
import type { SimWorld } from '../world';

/** Distancia extra y margen de ángulo con que el arco de la espada alcanza a un enemigo. */
const REACH_PAD = 20;
const ARC_PAD = 0.38;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * v0.11.2: enemigos que alcanza un tajo de espada desde (x, y) hacia `angle`.
 * No repite a los que ya recibieron este tajo (`hitThisSwing`) y los marca.
 */
export function enemiesInSwing(world: SimWorld, x: number, y: number, angle: number, radius: number, arcHalf: number): SimEnemy[] {
  const out: SimEnemy[] = [];
  for (const e of world.enemies) {
    if (e.dead || e.hitThisSwing) continue;
    const dx = e.body.x - x;
    const dy = e.body.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const diff = Math.abs(wrapAngle(angle - Math.atan2(dy, dx)));
    if (dist <= radius + REACH_PAD && diff <= arcHalf + ARC_PAD) {
      e.hitThisSwing = true;
      out.push(e);
    }
  }
  return out;
}
