import type { RomanSlot } from '../../data/codexData';
import type { OrbsMinigameState } from '../../rules/bossRules';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../roomGeometry';
import type { BossMinigameDef } from './types';

const ORB_COORDS: Record<RomanSlot, { x: number; y: number }> = {
  I: { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y - 10 },
  II: { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y - 10 },
  III: { x: ROOM_CENTER_X - 140, y: ROOM_CENTER_Y + 135 },
  IV: { x: ROOM_CENTER_X + 140, y: ROOM_CENTER_Y + 135 }
};

/** 4 Orbes: golpea con la espada el orbe con el sello correcto (lo resuelve BossSystem). */
export const orbs4Minigame: BossMinigameDef<OrbsMinigameState> = {
  final: false,
  build(mg, host) {
    const scene = host.scene;
    for (const opt of mg.options) {
      const p = ORB_COORDS[opt.slot];
      const spr = scene.add.image(p.x, p.y, 'orb_magic').setDepth(9);
      spr.setTint(opt.seal.colorHex);
      scene.tweens.add({
        targets: spr,
        y: p.y - 7,
        yoyo: true,
        repeat: -1,
        duration: 620,
        ease: 'Sine.InOut'
      });

      const lbl = scene.add
        .text(p.x, p.y, `${opt.seal.symbol}\n[${opt.slot}]`, {
          fontFamily: 'Segoe UI Symbol, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          align: 'center',
          color: '#ffffff',
          stroke: '#0f172a',
          strokeThickness: 4
        })
        .setOrigin(0.5)
        .setDepth(10);

      host.addOrb({ slot: opt.slot, sprite: spr, label: lbl });
    }
  }
};
