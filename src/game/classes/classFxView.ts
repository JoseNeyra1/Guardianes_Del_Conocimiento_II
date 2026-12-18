import type Phaser from 'phaser';
import type { ClassId } from '../../data/classCatalog';
import type { ClassFx } from '../../sim/classes/types';
import type { PlayerId } from '../../sim/player/state';
import { gameEvents } from '../gameEvents';
import { playPlayerSlash, playerGhost } from '../playerSprite';
import { sfx } from '../soundFx';

/** Lo que la vista de efectos necesita de la escena. */
export interface ClassFxHost {
  scene: Phaser.Scene;
  sprite: Phaser.Physics.Arcade.Sprite;
  /** v0.13.1: clase del que lo hizo (su animación de ataque). */
  classId?: ClassId;
  /** v0.13.1: es de un compañero: sin avisos, sacudidas ni destellos de cámara (son de quien juega). */
  ally?: boolean;
  toast(msg: string): void;
  sparks(x: number, y: number, color: number, n: number): void;
}

/**
 * v0.11.3: convierte un efecto cosmético de clase (evento `classFx` de la simulación) en
 * partículas, sonidos, tweens y sacudidas. El azar de aquí es solo visual.
 */
export function playClassFx(host: ClassFxHost, by: PlayerId, fx: ClassFx): void {
  const { scene } = host;
  if (host.ally && (fx.k === 'toast' || fx.k === 'shake' || fx.k === 'flash' || fx.k === 'skillCast')) return;
  switch (fx.k) {
    case 'sparks':
      host.sparks(fx.x, fx.y, fx.color, fx.n);
      break;
    case 'sfx':
      sfx[fx.name]();
      break;
    case 'toast':
      host.toast(fx.msg);
      break;
    case 'shake':
      scene.cameras.main.shake(fx.ms, fx.intensity);
      break;
    case 'flash':
      scene.cameras.main.flash(fx.ms, fx.r, fx.g, fx.b);
      break;
    case 'ring': {
      const ring = scene.add.circle(fx.x, fx.y, fx.radius, fx.color, fx.alpha).setDepth(13);
      scene.tweens.add({ targets: ring, scale: fx.scale, alpha: 0, duration: fx.ms, onComplete: () => ring.destroy() });
      break;
    }
    case 'line': {
      const g = scene.add.graphics().setDepth(14);
      g.lineStyle(fx.width, fx.color, 0.95);
      g.lineBetween(fx.x0, fx.y0, fx.x1, fx.y1);
      scene.tweens.add({ targets: g, alpha: 0, duration: fx.ms, onComplete: () => g.destroy() });
      break;
    }
    case 'ghost': {
      // Estela del embiste: no en cada paso
      if (Math.random() >= 0.6) break;
      const ghost = playerGhost(scene, host.sprite).setAlpha(0.5).setTintFill(fx.color).setDepth(9);
      scene.tweens.add({ targets: ghost, alpha: 0, duration: 200, onComplete: () => ghost.destroy() });
      break;
    }
    case 'stab': {
      // Estocada: línea corta que sale disparada y se apaga
      const p = host.sprite;
      const a = fx.angle + (Math.random() - 0.5) * fx.halfArc * 1.2;
      const g = scene.add.graphics().setDepth(13);
      const x0 = p.x + Math.cos(a) * 16;
      const y0 = p.y + Math.sin(a) * 16;
      const x1 = p.x + Math.cos(a) * fx.range;
      const y1 = p.y + Math.sin(a) * fx.range;
      g.lineStyle(5, 0x110c15, 0.8);
      g.lineBetween(x0, y0, x1, y1);
      g.lineStyle(3, 0xfde68a, 1);
      g.lineBetween(x0, y0, x1, y1);
      scene.tweens.add({ targets: g, alpha: 0, duration: 110, onComplete: () => g.destroy() });
      break;
    }
    case 'juicioSlash': {
      const a = Math.random() * Math.PI * 2;
      const r = fx.radius * 0.8;
      const slash = scene.add.graphics().setDepth(13);
      slash.lineStyle(4, 0xfef08a, 0.95);
      slash.lineBetween(fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r, fx.x - Math.cos(a) * r, fx.y - Math.sin(a) * r);
      scene.tweens.add({ targets: slash, alpha: 0, duration: 160, onComplete: () => slash.destroy() });
      break;
    }
    case 'muzzle': {
      const f = scene.add.circle(fx.x, fx.y, 7, fx.color, 0.95).setDepth(14);
      scene.tweens.add({ targets: f, scale: 1.8, alpha: 0, duration: 90, onComplete: () => f.destroy() });
      break;
    }
    case 'playerSlash':
      playPlayerSlash(host.sprite, fx.angle, host.classId);
      break;
    case 'swordArc': {
      // v0.12.5: estela del tajo (combo de 3; el golpe final es dorado y más grueso)
      const { x, y } = host.sprite;
      const { angle, radius, arcHalf, finisher } = fx;
      const g = scene.add.graphics().setDepth(13);
      g.lineStyle(finisher ? 8 : 6, 0x110c15, 0.9);
      g.beginPath();
      g.arc(x, y, radius, angle - arcHalf, angle + arcHalf, false);
      g.strokePath();
      g.lineStyle(finisher ? 6 : 4, finisher ? 0xfacc15 : 0xf97316, 0.98);
      g.beginPath();
      g.arc(x, y, radius - 2, angle - arcHalf, angle + arcHalf, false);
      g.strokePath();
      g.lineStyle(2, 0xfef9c3, 0.95);
      g.beginPath();
      g.arc(x, y, radius - 6, angle - arcHalf * 0.8, angle + arcHalf * 0.8, false);
      g.strokePath();
      scene.tweens.add({ targets: g, alpha: 0, duration: 155, onComplete: () => g.destroy() });
      break;
    }
    case 'maceArc': {
      // v0.18.0: barrido del champi de derecha a izquierda (del lado derecho del que mira al
      // izquierdo). Una banda gruesa de piedra y bronce, con la cabeza del mazo en dorado.
      const { x, y } = host.sprite;
      const { angle, radius, arcHalf, sweetFrom } = fx;
      const g = scene.add.graphics().setDepth(13);
      const sweep = { t: 0 };
      const draw = () => {
        g.clear();
        const from = angle + arcHalf;
        const to = from - arcHalf * 2 * sweep.t;
        g.lineStyle(radius - sweetFrom + 6, 0x110c15, 0.35);
        g.beginPath();
        g.arc(x, y, (radius + sweetFrom) / 2, to, from, false);
        g.strokePath();
        g.lineStyle(radius - sweetFrom - 4, 0xa8a29e, 0.55);
        g.beginPath();
        g.arc(x, y, (radius + sweetFrom) / 2, to, from, false);
        g.strokePath();
        g.lineStyle(7, 0xfacc15, 0.95);
        g.beginPath();
        g.arc(x, y, radius - 4, to, from, false);
        g.strokePath();
        g.fillStyle(0xfef3c7, 1);
        g.fillCircle(x + Math.cos(to) * (radius - 4), y + Math.sin(to) * (radius - 4), 6);
      };
      scene.tweens.add({
        targets: sweep,
        t: 1,
        duration: 110,
        onUpdate: draw,
        onComplete: () => scene.tweens.add({ targets: g, alpha: 0, duration: 170, onComplete: () => g.destroy() })
      });
      break;
    }
    case 'slamCrack': {
      // v0.18.1: el suelo se agrieta a lo largo del mazazo en línea; la cabeza del mazo, en dorado
      const { x, y, angle, length, width, sweetFrom } = fx;
      const cx = Math.cos(angle);
      const cy = Math.sin(angle);
      const g = scene.add.graphics().setDepth(3);
      g.fillStyle(0x1c1917, 0.28);
      g.fillPoints(
        [
          { x: x - cy * (width / 2), y: y + cx * (width / 2) },
          { x: x + cx * length - cy * (width / 2), y: y + cy * length + cx * (width / 2) },
          { x: x + cx * length + cy * (width / 2), y: y + cy * length - cx * (width / 2) },
          { x: x + cy * (width / 2), y: y - cx * (width / 2) }
        ],
        true
      );
      // Grieta principal en zigzag y ramas cortas (el azar es solo visual)
      g.lineStyle(4, 0x0c0a09, 0.95);
      g.beginPath();
      g.moveTo(x, y);
      for (let d = 16; d <= length; d += 16) {
        const off = (Math.random() - 0.5) * width * 0.45;
        const px = x + cx * d - cy * off;
        const py = y + cy * d + cx * off;
        g.lineTo(px, py);
        if (Math.random() < 0.45) {
          const side = Math.random() < 0.5 ? -1 : 1;
          g.moveTo(px, py);
          g.lineTo(px + (cx * 0.4 - cy * side) * 14, py + (cy * 0.4 + cx * side) * 14);
          g.moveTo(px, py);
        }
      }
      g.strokePath();
      g.fillStyle(0xfacc15, 0.4);
      g.fillCircle(x + cx * (sweetFrom + (length - sweetFrom) / 2), y + cy * (sweetFrom + (length - sweetFrom) / 2), width / 2);
      for (let i = 0; i < 5; i++) {
        const d = sweetFrom + Math.random() * (length - sweetFrom);
        host.sparks(x + cx * d, y + cy * d, 0xd6d3d1, 3);
      }
      scene.tweens.add({ targets: g, alpha: 0, delay: 650, duration: 450, onComplete: () => g.destroy() });
      break;
    }
    case 'maceSpin': {
      // v0.18.3: el champi da una vuelta completa alrededor del guerrero; el borde, en dorado
      const { x, y, radius, sweetFrom } = fx;
      const g = scene.add.graphics().setDepth(13);
      const sweep = { t: 0 };
      const mid = (radius + sweetFrom) / 2;
      const draw = () => {
        g.clear();
        const from = -Math.PI / 2;
        const to = from + Math.PI * 2 * sweep.t;
        g.fillStyle(0xa8a29e, 0.12 * sweep.t);
        g.fillCircle(x, y, radius);
        g.lineStyle(radius - sweetFrom + 6, 0x110c15, 0.35);
        g.beginPath();
        g.arc(x, y, mid, from, to, false);
        g.strokePath();
        g.lineStyle(radius - sweetFrom - 4, 0xfacc15, 0.45);
        g.beginPath();
        g.arc(x, y, mid, from, to, false);
        g.strokePath();
        g.lineStyle(4, 0xfef3c7, 0.9);
        g.beginPath();
        g.arc(x, y, radius - 4, Math.max(from, to - 1.2), to, false);
        g.strokePath();
        g.fillStyle(0xfef3c7, 1);
        g.fillCircle(x + Math.cos(to) * (radius - 4), y + Math.sin(to) * (radius - 4), 7);
      };
      scene.tweens.add({
        targets: sweep,
        t: 1,
        duration: 220,
        onUpdate: draw,
        onComplete: () => scene.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() })
      });
      break;
    }
    case 'castigoWave': {
      // v0.18.4: el daño acumulado sale en una onda roja con forma de trapecio hacia el cursor
      const { x, y, angle, length, nearWidth, farWidth } = fx;
      const cx = Math.cos(angle);
      const cy = Math.sin(angle);
      const g = scene.add.graphics().setDepth(12);
      const grow = { t: 0 };
      const draw = () => {
        g.clear();
        const d = length * grow.t;
        const w0 = nearWidth / 2;
        const w1 = (nearWidth + (farWidth - nearWidth) * grow.t) / 2;
        const pts = [
          { x: x - cy * w0, y: y + cx * w0 },
          { x: x + cx * d - cy * w1, y: y + cy * d + cx * w1 },
          { x: x + cx * d + cy * w1, y: y + cy * d - cx * w1 },
          { x: x + cy * w0, y: y - cx * w0 }
        ];
        g.fillStyle(0xef4444, 0.32);
        g.fillPoints(pts, true);
        g.lineStyle(3, 0xfca5a5, 0.9);
        g.lineBetween(pts[1].x, pts[1].y, pts[2].x, pts[2].y);
        g.lineStyle(2, 0x7f1d1d, 0.8);
        g.strokePoints(pts, true);
      };
      scene.tweens.add({
        targets: grow,
        t: 1,
        duration: 140,
        onUpdate: draw,
        onComplete: () => scene.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() })
      });
      break;
    }
    case 'saltoImpact': {
      // v0.18.5: la caída del Salto del Inti: onda que se abre hasta el radio de atracción,
      // el punto dulce dorado y polvo
      const { x, y, radius, sweetRadius } = fx;
      const g = scene.add.graphics().setDepth(3);
      const grow = { t: 0 };
      const draw = () => {
        g.clear();
        g.fillStyle(0xfacc15, 0.45 * (1 - grow.t));
        g.fillCircle(x, y, sweetRadius);
        g.lineStyle(6, 0xfb923c, 0.9 * (1 - grow.t));
        g.strokeCircle(x, y, radius * (0.3 + 0.7 * grow.t));
        g.lineStyle(2, 0xfef3c7, 0.8 * (1 - grow.t));
        g.strokeCircle(x, y, radius * (0.2 + 0.8 * grow.t) - 8);
      };
      scene.tweens.add({ targets: grow, t: 1, duration: 420, onUpdate: draw, onComplete: () => g.destroy() });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        host.sparks(x + Math.cos(a) * sweetRadius, y + Math.sin(a) * sweetRadius, 0xd6d3d1, 3);
      }
      break;
    }
    case 'floatText': {
      const t = scene.add
        .text(fx.x, fx.y, fx.text, { fontFamily: 'Glifos, monospace', fontSize: '13px', color: fx.color, stroke: '#000000', strokeThickness: 3 })
        .setOrigin(0.5)
        .setDepth(16);
      scene.tweens.add({ targets: t, y: fx.y - 22, alpha: 0, duration: 650, onComplete: () => t.destroy() });
      break;
    }
    case 'skillCast':
      gameEvents.emit('skill-cast', { by, id: fx.id, tier: fx.tier, level: fx.level, charge: fx.charge });
      break;
  }
}
