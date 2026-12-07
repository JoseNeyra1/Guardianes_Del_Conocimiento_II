import Phaser from 'phaser';
import { ROMAN_SLOTS, type RomanSlot } from '../../data/codexData';
import { resolveSafeZoneDetonation, type SafeZonesMinigameState } from '../../rules/bossRules';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  getRomanSlotWorldPos
} from '../roomGeometry';
import { sfx } from '../soundFx';
import type { BossMinigameDef } from './types';

/**
 * Zonas seguras en 3 pasos: pasos 1 y 2, pararse en la zona con el sello correcto antes de
 * que explote la arena; paso 3, golpear el Orbe de Ruptura.
 */
export const safeZonesMinigame: BossMinigameDef<SafeZonesMinigameState> = {
  final: false,

  build(mg, host) {
    const scene = host.scene;
    if (mg.step === 1 || mg.step === 2) {
      for (const z of mg.zones) {
        const pos = getRomanSlotWorldPos(z.slot);
        const lbl = scene.add
          .text(pos.x, pos.y, `${z.seal.symbol}\nZona ${z.slot}`, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '19px',
            fontStyle: 'bold',
            align: 'center',
            color: z.seal.color,
            backgroundColor: '#0f172add',
            padding: { x: 6, y: 3 }
          })
          .setOrigin(0.5)
          .setDepth(4);
        host.addZoneLabel(lbl);
      }
    } else if (mg.step === 3 && mg.ruptureOrbActive) {
      // Colocar el Orbe de Ruptura en una posición accesible fuera de pilares
      const candidateSpots = [
        { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y },
        { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y },
        { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 95 }
      ];
      const spot = candidateSpots[Phaser.Math.Between(0, candidateSpots.length - 1)];
      const spr = scene.add.image(spot.x, spot.y, 'orb_magic').setScale(1.22).setDepth(10);
      spr.setTint(0xfde047);
      scene.tweens.add({
        targets: spr,
        scale: 1.38,
        yoyo: true,
        repeat: -1,
        duration: 340
      });

      const lbl = scene.add
        .text(spot.x, spot.y - 38, '⚡ ¡GOLPÉAME CON ESPADA!', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12.5px',
          fontStyle: 'bold',
          color: '#fef08a',
          backgroundColor: '#7c2d12ee',
          padding: { x: 6, y: 2 }
        })
        .setOrigin(0.5)
        .setDepth(11);

      host.addOrb({ slot: 'RUPTURE', sprite: spr, label: lbl });
    }
  },

  update(mg, host, f) {
    const gfx = host.arenaGfx;
    if (!gfx) return;

    mg.stepTimerMs -= f.deltaMs;
    const progress = Phaser.Math.Clamp(1 - mg.stepTimerMs / (mg.step === 3 ? 6000 : 5200), 0, 1);

    gfx.fillStyle(0xdc2626, 0.14 + progress * 0.34);
    gfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H);
    gfx.lineStyle(3, 0xf87171, 0.85);
    gfx.strokeRect(ROOM_INNER_X + 2, ROOM_INNER_Y + 2, ROOM_INNER_W - 4, ROOM_INNER_H - 4);

    if (mg.step === 1 || mg.step === 2) {
      for (const z of mg.zones) {
        const pos = getRomanSlotWorldPos(z.slot);
        gfx.fillStyle(0x1e293b, 0.92);
        gfx.fillCircle(pos.x, pos.y, 60);
        gfx.lineStyle(3, z.seal.colorHex, 0.95);
        gfx.strokeCircle(pos.x, pos.y, 60);
      }
    }

    if (mg.stepTimerMs <= 0) {
      let currentZone: RomanSlot | null = null;
      if (mg.step === 1 || mg.step === 2) {
        for (const s of ROMAN_SLOTS) {
          const pos = getRomanSlotWorldPos(s);
          if (Phaser.Math.Distance.Between(f.playerX, f.playerY, pos.x, pos.y) <= 62) {
            currentZone = s;
            break;
          }
        }
      }

      const det = resolveSafeZoneDetonation(host.state, currentZone);
      host.scene.cameras.main.shake(240, 0.014);

      if (det.playerTookHeavyDamage) {
        sfx.playerHurt();
        f.onDamagePlayer(28);
        f.onToast('💥 ¡Impacto cataclísmico! No estabas en la zona segura (-28 Vida).');
      } else {
        sfx.puzzleStepOk();
        f.onToast('✨ ¡Zona correcta! Esquivaste todo el daño.');
      }

      if (det.nextStep === 'ENDED') {
        host.clearVisuals();
        gfx.clear();
      } else {
        host.rebuild();
      }
    }
  }
};
