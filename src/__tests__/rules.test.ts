import { describe, expect, it } from 'vitest';
import { ROMAN_SLOTS } from '../data/codexData';
import { isDoorwaySafeZone } from '../data/roomTemplates';
import {
  applyDamageToBoss,
  createBossState,
  resolveOrbStrike,
  resolveSafeZoneDetonation,
  strikeThirdWaveRuptureOrb
} from '../rules/bossRules';
import { coordKey, generateDungeon, roomDoorSlots, stepBushSpawner } from '../rules/dungeonGenerator';
// v0.8.5: en salas XL cada celda tiene sus zonas de puerta
import { CELL_COLS, CELL_ROWS } from '../rules/roomShape';
import {
  createPuzzleInstance,
  placePedestalOnBase,
  pressSequentialButton,
  toggleBooleanTorch,
  validateBooleanTorches
} from '../rules/puzzleRules';

describe('Isaac-Style Procedural Dungeon Generator & Multi-Floor Bosses', () => {
  it('generates valid Isaac trees across 25 seeds without 2x2 clumps, Boss at farthest dead-end, and full reachability', () => {
    const bossCoordsSeen = new Set<string>();

    for (let i = 1; i <= 25; i++) {
      const floor = ((i - 1) % 3) + 1;
      const map = generateDungeon(`isaac-seed-${i}`, { floor, sizePreset: 'STANDARD' });

      const startRooms = map.roomList.filter((r) => r.kind === 'START' && r.minimapIcon === 'CASA');
      const combatRooms = map.roomList.filter((r) => r.kind === 'COMBAT');
      const chestRooms = map.roomList.filter((r) => r.kind === 'CHEST' && r.minimapIcon === 'COFRE');
      const puzzleRooms = map.roomList.filter(
        (r) => r.kind === 'PUZZLE' && r.minimapIcon === 'INTERROGACION'
      );
      const bossRooms = map.roomList.filter((r) => r.kind === 'BOSS' && r.minimapIcon === 'CRANEO');

      expect(startRooms).toHaveLength(1);
      expect(combatRooms.length).toBeGreaterThanOrEqual(5);
      expect(chestRooms.length).toBeGreaterThanOrEqual(2);
      expect(puzzleRooms).toHaveLength(3);
      expect(bossRooms).toHaveLength(1);

      const boss = bossRooms[0];
      bossCoordsSeen.add(`${boss.gx},${boss.gy}`);

      // Regla de Isaac: el Jefe SIEMPRE tiene 1 sola puerta (callejón sin salida) y nunca está pegado al Inicio
      expect(roomDoorSlots(boss)).toHaveLength(1);
      expect(boss.distanceFromStart).toBeGreaterThanOrEqual(3);
      expect(boss.bossArena).toBeDefined();

      // Ningún bloque 2x2 entre salas no-secretas (regla de oro del árbol de Isaac)
      const mainSet = new Set(
        map.roomList.filter((r) => r.kind !== 'SECRET').map((r) => coordKey(r.gx, r.gy))
      );
      for (let x = 0; x < map.gridWidth; x++) {
        for (let y = 0; y < map.gridHeight; y++) {
          const has2x2 =
            mainSet.has(coordKey(x, y)) &&
            mainSet.has(coordKey(x + 1, y)) &&
            mainSet.has(coordKey(x, y + 1)) &&
            mainSet.has(coordKey(x + 1, y + 1));
          expect(has2x2).toBe(false);
        }
      }

      // Si hay Sala Secreta, toca al menos 2 salas y jamás toca la sala del Jefe
      if (map.secretRoomId) {
        const secret = map.rooms[map.secretRoomId];
        expect(secret.kind).toBe('SECRET');
        expect(secret.secretHidden).toBe(true);
        const secretNeighbors = Object.values(secret.doors);
        expect(secretNeighbors.length).toBeGreaterThanOrEqual(2);
        expect(secretNeighbors).not.toContain(boss.id);
      }

      // Los 3 acertijos cubren siempre SECUENCIAL, BOOLEANO y PARES
      // v0.8.1: ya no hay salas de preguntas; las 3 son acertijos de pilares/placas
      expect(puzzleRooms.some((r) => r.quiz)).toBe(false);
      const logic = puzzleRooms.filter((r) => r.puzzle);
      expect(logic).toHaveLength(puzzleRooms.length);
      expect(new Set(logic.map((r) => r.puzzle!.kind)).size).toBe(logic.length);

      // Ningún cuarto de combate bloquea entradas de puertas
      for (const cr of combatRooms) {
        expect(cr.combatTemplate).toBeDefined();
        for (const obs of cr.combatTemplate!.obstacles) {
          expect(isDoorwaySafeZone(obs.col % CELL_COLS, obs.row % CELL_ROWS)).toBe(false);
        }
        for (const haz of cr.combatTemplate!.hazards) {
          expect(isDoorwaySafeZone(haz.col % CELL_COLS, haz.row % CELL_ROWS)).toBe(false);
        }
      }

      // Verificar alcanzabilidad completa y puertas simétricas desde Inicio (cero soft-locks)
      const visited = new Set<string>();
      const queue = [map.startRoomId];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (visited.has(curr)) continue;
        visited.add(curr);
        for (const { to: nextId } of roomDoorSlots(map.rooms[curr])) {
          if (nextId) {
            expect(roomDoorSlots(map.rooms[nextId]).map((d) => d.to)).toContain(curr);
            if (!visited.has(nextId)) queue.push(nextId);
          }
        }
      }
      expect(visited.size).toBe(map.roomList.length);
    }

    // Confirmar que distintas semillas generan genuina variedad posicional para la sala del Jefe
    expect(bossCoordsSeen.size).toBeGreaterThan(3);
  });

  it('is deterministic for identical seed + floor and scales Boss archetypes across Floors 1..3', () => {
    const f1a = generateDungeon('TEST-SEED-99', { floor: 1 });
    const f1b = generateDungeon('TEST-SEED-99', { floor: 1 });
    expect(f1a.roomList.map((r) => `${r.id}:${r.kind}`)).toEqual(
      f1b.roomList.map((r) => `${r.id}:${r.kind}`)
    );

    const f2 = generateDungeon('TEST-SEED-99', { floor: 2 });
    const f3 = generateDungeon('TEST-SEED-99', { floor: 3 });

    expect(f1a.bossProfile.archetypeId).toBe('GUARDIAN_CRANEO');
    expect(f2.bossProfile.archetypeId).toBe('ARCONTE_ECLIPSE');
    expect(f3.bossProfile.archetypeId).toBe('EMPERADOR_OBSIDIANA');
    expect(f3.bossProfile.maxHp).toBeGreaterThan(f2.bossProfile.maxHp);
    expect(f2.bossProfile.maxHp).toBeGreaterThan(f1a.bossProfile.maxHp);
  });

  it('depletes bush spawner after spawning maxSpawns (3) enemies', () => {
    const bush = {
      id: 'b1',
      col: 2,
      row: 2,
      maxSpawns: 3,
      spawnedCount: 0,
      depleted: false,
      intervalMs: 1000,
      elapsedMs: 0,
      spawnKind: 'melee' as const
    };

    expect(stepBushSpawner(bush, 1000)).toBe(true);
    expect(bush.spawnedCount).toBe(1);
    expect(bush.depleted).toBe(false);

    expect(stepBushSpawner(bush, 1000)).toBe(true);
    expect(bush.spawnedCount).toBe(2);
    expect(bush.depleted).toBe(false);

    expect(stepBushSpawner(bush, 1000)).toBe(true);
    expect(bush.spawnedCount).toBe(3);
    expect(bush.depleted).toBe(true);

    expect(stepBushSpawner(bush, 5000)).toBe(false);
    expect(bush.spawnedCount).toBe(3);
  });
});

describe('Puzzle Room Rules (Interruptores, Antorchas, Pedestales)', () => {
  it('validates sequential buttons and resets on wrong press', () => {
    const puz = createPuzzleInstance('INTERRUPTORES', 'seq-seed', { nodes: 4 });
    const wrongFirst = [0, 1, 2, 3].find((s) => s !== puz.expectedSequence[0])!;
    const failRes = pressSequentialButton(puz, wrongFirst);
    expect(failRes.mistakeNow).toBe(true);
    expect(puz.solved).toBe(false);
    expect(puz.chestTier).toBe('RARO');

    for (let i = 0; i < 4; i++) {
      const r = pressSequentialButton(puz, puz.expectedSequence[i]);
      if (i === 3) expect(r.solvedNow).toBe(true);
    }
    expect(puz.solved).toBe(true);
  });

  it('validates boolean torches', () => {
    const puz = createPuzzleInstance('ANTORCHAS', 'bool-seed');
    for (let s = 0; s < puz.nodes.length; s++) {
      if (puz.expectedLit[s]) {
        toggleBooleanTorch(puz, s);
      }
    }
    const res = validateBooleanTorches(puz);
    expect(res.solvedNow).toBe(true);
    expect(puz.solved).toBe(true);
  });

  it('validates movable pedestals placed on their bases', () => {
    const puz = createPuzzleInstance('PEDESTALES', 'pairs-seed');
    let solved = false;
    for (let slot = 0; slot < puz.nodes.length; slot++) {
      const matchingPed = puz.pedestals.find((p) => p.conceptId === puz.nodes[slot].entityId)!;
      const r = placePedestalOnBase(puz, matchingPed.id, slot);
      solved = r.solvedNow;
    }
    expect(solved).toBe(true);
    expect(puz.solved).toBe(true);
  });
});

describe('Boss 3 Shield Locks (75%, 50%, 25%) & Minigames', () => {
  it('locks at 75% for 4 Orbs minigame, enters Vulnerable on right orb, and heals on wrong orb', () => {
    const boss = createBossState(600);
    const hit1 = applyDamageToBoss(boss, 200);
    expect(boss.hp).toBe(450);
    expect(hit1.triggeredLockIndex).toBe(0);
    expect(boss.phase).toBe('SHIELDED_MINIGAME');
    expect(boss.activeMinigame?.kind).toBe('ORBS_4');

    const blocked = applyDamageToBoss(boss, 100);
    expect(blocked.blockedByShield).toBe(true);
    expect(boss.hp).toBe(450);

    if (boss.activeMinigame?.kind === 'ORBS_4') {
      const rightSlot = boss.activeMinigame.options.find((o) => o.isCorrect)!.slot;
      const orbRes = resolveOrbStrike(boss, rightSlot);
      expect(orbRes.correct).toBe(true);
      expect(boss.phase).toBe('VULNERABLE');
    }

    const critHit = applyDamageToBoss(boss, 40);
    expect(critHit.dealtDamage).toBe(90);
    expect(boss.hp).toBe(360);

    const boss2 = createBossState(600);
    applyDamageToBoss(boss2, 200);
    if (boss2.activeMinigame?.kind === 'ORBS_4') {
      const wrongSlot = boss2.activeMinigame.options.find((o) => !o.isCorrect)!.slot;
      const failOrb = resolveOrbStrike(boss2, wrongSlot);
      expect(failOrb.correct).toBe(false);
      expect(failOrb.healedAmount).toBeGreaterThan(0);
      expect(boss2.hp).toBeGreaterThan(450);
      expect(boss2.phase).toBe('COMBAT');
    }
  });

  it('locks at 50% for 3-step Safe Zones minigame (2 safe zones + 3rd full-floor blast with orb)', () => {
    const boss = createBossState(600);
    applyDamageToBoss(boss, 200);
    if (boss.activeMinigame?.kind === 'ORBS_4') {
      const right = boss.activeMinigame.options.find((o) => o.isCorrect)!.slot;
      resolveOrbStrike(boss, right);
    }

    const hit2 = applyDamageToBoss(boss, 100);
    expect(hit2.triggeredLockIndex).toBe(1);
    expect(boss.hp).toBe(300);
    expect(boss.activeMinigame?.kind).toBe('SAFE_ZONES_3_STEPS');

    if (boss.activeMinigame?.kind === 'SAFE_ZONES_3_STEPS') {
      const mg = boss.activeMinigame;
      expect(mg.step).toBe(1);
      const r1 = resolveSafeZoneDetonation(boss, mg.safeSlot);
      expect(r1.playerTookHeavyDamage).toBe(false);
      expect(r1.nextStep).toBe(2);

      const wrongZone = ROMAN_SLOTS.find((s) => s !== mg.safeSlot)!;
      const r2 = resolveSafeZoneDetonation(boss, wrongZone);
      expect(r2.playerTookHeavyDamage).toBe(true);
      expect(r2.nextStep).toBe(3);
      expect(mg.ruptureOrbActive).toBe(true);
      expect(mg.safeSlot).toBeNull();

      const broke = strikeThirdWaveRuptureOrb(boss);
      expect(broke).toBe(true);
      expect(boss.phase).toBe('VULNERABLE');
    }
  });
});
