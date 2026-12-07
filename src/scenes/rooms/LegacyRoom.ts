import { DEBUG_MODE } from '../../game/debugMode';
import type { RoomHandler } from './types';

/**
 * TEMPORAL (fase 2 de la modularidad): COMBAT, PUZZLE y BOSS todavía se arman en PlayScene.
 * Este manejador solo las llama a través de `ctx.legacy`. En la v0.8.3 cada una pasa a su
 * propio archivo (CombatRoom, PuzzleRoom, BossRoom) y este archivo se borra.
 */
export const LegacyRoom: RoomHandler = {
  setup(room, ctx) {
    ctx.legacy.setup(room);
  },

  onInteract(room, ctx) {
    ctx.legacy.interact(room);
  },

  header(room, ctx) {
    if (room.kind === 'PUZZLE' && room.quiz) {
      return {
        title: '📜 Sala de la Crónica — Preguntas de Historia',
        subtitle: 'Pilar de la Crónica [E] · 3 preguntas de tus hojas de la Crónica · cada error baja la calidad del cofre'
      };
    }
    if (room.kind === 'PUZZLE' && room.puzzle) {
      return {
        title: `❓ Sala de Acertijo — ${room.puzzle.kind}`,
        subtitle: `4 espacios (I–IV) + Pilar del problema [E] + Cofre central${DEBUG_MODE ? ' ([T] cambiar tipo)' : ''}`
      };
    }
    if (room.kind === 'BOSS') {
      const boss = ctx.dungeon.bossProfile;
      return {
        title: `💀 ${boss.name} — ${room.bossArena?.name ?? 'Santuario'}`,
        subtitle: `${boss.title} · ${boss.isFinal ? '5 bloqueos (83·66·50·33·16%)' : 'Bloqueos en 75%, 50% y 25%'}`
      };
    }
    if (room.combatTemplate) {
      return {
        title: `⚔️ ${room.combatTemplate.name} (Dist. ${room.distanceFromStart})`,
        subtitle: room.combatTemplate.description
      };
    }
    return { title: 'Cuarto', subtitle: '' };
  }
};
