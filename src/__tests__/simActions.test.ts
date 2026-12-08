import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { addForgeResource } from '../rules/economy';
import { addItemToInventory } from '../rules/equipment';
import { skillChoiceOptions } from '../rules/progression';
import { computePlayerStats } from '../rules/stats';
import {
  BTN,
  addMatchPlayer,
  applyMatchAction,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  placePlayer,
  stepMatch,
  type SimEvent,
  type SimMatch,
  runOf
} from '../sim';

/** v0.12.1: acciones de menú y consumibles validadas por la partida (Node, sin Phaser). */

function newMatch(seed = 'acciones'): SimMatch {
  const m = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'local');
  return m;
}

const act = (m: SimMatch, a: Parameters<typeof applyMatchAction>[2]) => applyMatchAction(m, m.players[0], a);

/** Primera sala (por id) que cumpla la condición. */
function roomWhere(m: SimMatch, pred: (id: string) => boolean): string {
  const id = Object.keys(m.dungeon.rooms).sort().find(pred);
  if (!id) throw new Error('sin sala');
  return id;
}

function runFor(m: SimMatch, ms: number): SimEvent[] {
  const out: SimEvent[] = [];
  let seq = 1000;
  for (let t = 0; t < ms; t += m.world.stepMs) out.push(...stepMatch(m, [emptyCommand(++seq)]));
  return out;
}

describe('acciones de la partida (v0.12.1)', () => {
  it('tienda: solo en el campamento, con oro y hasta el máximo', () => {
    const m = newMatch();
    enterMatchRoom(m, m.dungeon.startRoomId);
    expect(act(m, { type: 'buy', kind: 'potion' })).toEqual({ ok: false, reason: 'NOT_IN_CAMP' });

    m.roomId = null; // campamento
    runOf(m, m.players[0]).gold = 1000;
    runOf(m, m.players[0]).consumables.potion = BALANCE.economy.maxPotions - 1;
    expect(act(m, { type: 'buy', kind: 'potion' }).ok).toBe(true);
    expect(runOf(m, m.players[0]).gold).toBe(1000 - BALANCE.economy.prices.potion);
    expect(act(m, { type: 'buy', kind: 'potion' })).toEqual({ ok: false, reason: 'FULL' });

    runOf(m, m.players[0]).gold = 0;
    expect(act(m, { type: 'buy', kind: 'bomb' })).toEqual({ ok: false, reason: 'NO_GOLD' });
  });

  it('forja: recurso + oro → pieza maestra; sin oro no forja', () => {
    const m = newMatch();
    const res = addForgeResource(runOf(m, m.players[0]), 'EPICO', 1);
    runOf(m, m.players[0]).gold = 0;
    expect(act(m, { type: 'forge', slot: 'armor', resourceUid: res.uid })).toEqual({ ok: false, reason: 'NO_GOLD' });
    runOf(m, m.players[0]).gold = 10_000;
    const r = act(m, { type: 'forge', slot: 'armor', resourceUid: res.uid });
    if (!r.ok) throw new Error(r.reason);
    expect(r.item?.rarity).toBe('EPICO');
    expect(runOf(m, m.players[0]).resources).toHaveLength(0);
    expect(act(m, { type: 'forge', slot: 'armor', resourceUid: res.uid })).toEqual({ ok: false, reason: 'NO_RESOURCE' });
  });

  it('equipo: equipar ajusta la vida; la espada no se quita y lo equipado no se descarta', () => {
    const m = newMatch();
    const armor = addItemToInventory(runOf(m, m.players[0]), 'armor_maestra', 'EPICO');
    expect(act(m, { type: 'equip', uid: armor.uid }).ok).toBe(true);
    expect(runOf(m, m.players[0]).equipped.armor).toBe(armor.uid);
    expect(act(m, { type: 'discard', uid: armor.uid })).toEqual({ ok: false, reason: 'LOCKED' });
    expect(act(m, { type: 'unequip', slot: 'sword' })).toEqual({ ok: false, reason: 'LOCKED' });
    runOf(m, m.players[0]).hp = computePlayerStats(runOf(m, m.players[0])).maxHp;
    expect(act(m, { type: 'unequip', slot: 'armor' }).ok).toBe(true);
    expect(runOf(m, m.players[0]).hp).toBeLessThanOrEqual(computePlayerStats(runOf(m, m.players[0])).maxHp);
    expect(act(m, { type: 'discard', uid: armor.uid }).ok).toBe(true);
    expect(act(m, { type: 'equip', uid: armor.uid })).toEqual({ ok: false, reason: 'NO_ITEM' });
  });

  it('habilidad: solo con una elección pendiente y de las ofrecidas', () => {
    const m = newMatch();
    const skill = skillChoiceOptions(runOf(m, m.players[0]))[0];
    expect(act(m, { type: 'chooseSkill', skill })).toEqual({ ok: false, reason: 'NOT_OFFERED' });
    runOf(m, m.players[0]).pendingSkillChoices = 1;
    expect(act(m, { type: 'chooseSkill', skill }).ok).toBe(true);
    expect(runOf(m, m.players[0]).skillsUnlocked).toContain(skill);
    expect(runOf(m, m.players[0]).pendingSkillChoices).toBe(0);
  });

  it('poción con el botón [1]: cura hasta el máximo; con la vida llena no se gasta', () => {
    const m = newMatch();
    enterMatchRoom(m, m.dungeon.startRoomId);
    const maxHp = computePlayerStats(runOf(m, m.players[0])).maxHp;
    runOf(m, m.players[0]).hp = maxHp;
    expect(act(m, { type: 'potion' })).toEqual({ ok: false, reason: 'HP_FULL' });
    runOf(m, m.players[0]).hp = 10;
    runOf(m, m.players[0]).consumables.potion = 1;
    const cmd = emptyCommand(1);
    cmd.pressed = BTN.potion;
    stepMatch(m, [cmd]);
    expect(runOf(m, m.players[0]).hp).toBe(10 + BALANCE.economy.potionHeal);
    expect(runOf(m, m.players[0]).consumables.potion).toBe(0);
    runOf(m, m.players[0]).hp = 10;
    expect(act(m, { type: 'potion' })).toEqual({ ok: false, reason: 'NONE_LEFT' });
  });

  it('bomba: no en el campamento; en una sala explota al acabarse la mecha y daña a los enemigos', () => {
    const m = newMatch();
    expect(act(m, { type: 'bomb' })).toEqual({ ok: false, reason: 'IN_CAMP' });
    const id = roomWhere(m, (r) => m.dungeon.rooms[r].kind === 'COMBAT' && (m.dungeon.rooms[r].combatTemplate?.initialEnemies.length ?? 0) > 0);
    enterMatchRoom(m, id);
    const e = m.world.enemies[0];
    const p = m.players[0];
    runOf(m, m.players[0]).consumables.bomb = 1;
    placePlayer(p, e.body.x, e.body.y - 8);
    const hp0 = e.hp;
    expect(act(m, { type: 'bomb' }).ok).toBe(true);
    expect(m.world.bombs).toHaveLength(1);
    expect(runOf(m, m.players[0]).consumables.bomb).toBe(0);
    // Quieto en el campamento de la bomba hasta que explote
    const events = runFor(m, BALANCE.economy.bombFuseMs + 100);
    expect(m.world.bombs).toHaveLength(0);
    expect(events.some((ev) => ev.type === 'bombExploded')).toBe(true);
    expect(e.dead || e.hp <= hp0 - BALANCE.economy.bombDamage).toBe(true);
  });

  it('bomba: derriba el muro agrietado hacia la sala secreta (con las puertas abiertas)', () => {
    let found: { m: SimMatch; from: string; secret: string } | null = null;
    for (let i = 0; i < 80 && !found; i++) {
      const m = newMatch(`secreta-${i}`);
      for (const r of Object.values(m.dungeon.rooms)) {
        if (r.kind !== 'SECRET' || !r.secretHidden) continue;
        const from = Object.values(r.doors).find((n) => n && m.dungeon.rooms[n] && m.dungeon.rooms[n].kind !== 'BOSS');
        if (from) {
          found = { m, from, secret: r.id };
          break;
        }
      }
    }
    if (!found) throw new Error('sin sala secreta');
    const { m, from, secret } = found;
    const room = enterMatchRoom(m, from)!;
    room.cleared = true;
    enterMatchRoom(m, from);
    const door = m.world.terrain.doors.find((d) => d.targetRoomId === secret)!;
    expect(door.hiddenSecret).toBe(true);
    placePlayer(m.players[0], door.x + (door.x > 640 ? -60 : door.x < 640 ? 60 : 0), door.y + (door.y > 360 ? -60 : door.y < 360 ? 60 : 0));
    runOf(m, m.players[0]).consumables.bomb = 1;
    expect(act(m, { type: 'bomb' }).ok).toBe(true);
    const events = runFor(m, BALANCE.economy.bombFuseMs + 100);
    expect(events.some((ev) => ev.type === 'secretRevealed' && ev.targetRoomId === secret)).toBe(true);
    expect(door.hiddenSecret).toBe(false);
    expect(m.dungeon.rooms[secret].secretHidden).toBe(false);
  });

  it('el maná se regenera fuera de combate y no en combate', () => {
    const m = newMatch();
    enterMatchRoom(m, m.dungeon.startRoomId);
    runOf(m, m.players[0]).mana = 0;
    runFor(m, 1000);
    expect(runOf(m, m.players[0]).mana).toBeCloseTo(BALANCE.mana.regenOutOfCombatPerSec, 0);
    const id = roomWhere(m, (r) => m.dungeon.rooms[r].kind === 'COMBAT');
    enterMatchRoom(m, id);
    placePlayer(m.players[0], 200, 200);
    const mana = runOf(m, m.players[0]).mana;
    runFor(m, 100);
    expect(runOf(m, m.players[0]).mana).toBe(mana);
  });
});
