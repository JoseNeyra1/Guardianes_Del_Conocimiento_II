import { describe, expect, it } from 'vitest';
import { ROOM_KIND_STYLE, doorTextureKey } from '../data/roomKindStyle';
import { iconForRoomKind, type RoomKind } from '../rules/dungeonGenerator';

const ALL_KINDS: RoomKind[] = ['START', 'COMBAT', 'CHEST', 'PUZZLE', 'SANCTUARY', 'SECRET', 'BOSS'];

/** Comportamiento anterior a v0.8.4 (cadena de ifs en PlayScene.resolveDoorTexture). */
function legacyDoor(k: RoomKind, n: RoomKind, locked: boolean): string {
  const has = (x: RoomKind) => k === x || n === x;
  if (has('BOSS')) return locked ? 'door_boss_closed' : 'door_boss_open';
  if (has('SECRET')) return locked ? 'door_closed' : 'door_secret_open';
  if (has('CHEST')) return locked ? 'door_treasure_closed' : 'door_treasure_open';
  if (has('PUZZLE')) return locked ? 'door_puzzle_closed' : 'door_puzzle_open';
  if (has('SANCTUARY')) return locked ? 'door_sanctuary_closed' : 'door_sanctuary_open';
  return locked ? 'door_closed' : 'door_open';
}

describe('estilo por tipo de sala (v0.8.4)', () => {
  it('todos los RoomKind tienen estilo', () => {
    expect(Object.keys(ROOM_KIND_STYLE).sort()).toEqual([...ALL_KINDS].sort());
  });

  it('las puertas eligen igual que antes en todas las combinaciones', () => {
    for (const k of ALL_KINDS) {
      for (const n of ALL_KINDS) {
        for (const locked of [false, true]) {
          expect(doorTextureKey(k, n, locked), `${k}→${n} ${locked}`).toBe(legacyDoor(k, n, locked));
        }
      }
    }
  });

  it('íconos del minimapa sin cambios', () => {
    expect(ALL_KINDS.map(iconForRoomKind)).toEqual(['CASA', 'NONE', 'COFRE', 'INTERROGACION', 'SANTUARIO', 'SECRETO', 'CRANEO']);
  });

  it('colores del minimapa sin cambios', () => {
    const colors = Object.fromEntries(ALL_KINDS.map((k) => [k, ROOM_KIND_STYLE[k].minimapColor]));
    expect(colors).toEqual({
      START: 0xcbd5e1,
      COMBAT: 0xcbd5e1,
      CHEST: 0xf59e0b,
      PUZZLE: 0x38bdf8,
      SANCTUARY: 0x4ade80,
      SECRET: 0xc084fc,
      BOSS: 0xf43f5e
    });
  });
});
