import { BALANCE } from '../../data/balanceConfig';
import { computePlayerStats, type PlayerStats } from '../../rules/stats';
import { stunEnemy } from '../enemySim';
import type { HitCause, SimEvent } from '../events';
import { nearestPlayer, outOfPlay, type SimPlayer } from '../player/playerSim';
import { defeatRoomBoss } from '../room/roomUse';
import { applyPlayerHit, collectPickup, rewardEnemyKill } from '../run/runRules';
import { clearStoredDamage, storeDamage } from '../player/storedDamage';
import type { HitInterrupt } from '../player/playerKit';
import type { SimMatch } from './types';
import { runOf, statsOf, heroRuns, kitOf } from './players';
import { currentRoom } from './rooms';

// v0.14.8: lo que un evento le hace a la run: golpes al jugador, caídos, XP, botín, secretos y el jefe.

const hitIds: string[] = [];

/** Un golpe al jugador: inmunidades (habilidad, depuración), escudo y defensa. */
function hitMatchPlayer(match: SimMatch, p: SimPlayer, out: SimEvent[], cause: HitCause, damage: number, fromX?: number, fromY?: number, fromFoe = true): void {
  if (outOfPlay(p)) return;
  const stats = statsOf(match, p);
  const kit = kitOf(match, p);
  // v0.16.3: el golpe le llega aunque no le quite vida (sigue en combate: corta la pasiva Mostazero)
  kit?.onHostileHit?.();
  hitIds.length = 0;
  if (match.cheats.infiniteHp) hitIds.push('depuracion');
  if (kit?.isInvulnerable()) hitIds.push('habilidad');
  const block = kit ? kit.blockFor(fromX, fromY) : { pct: 0, perfect: false };
  const res = applyPlayerHit(runOf(match, p), p.state, { amount: damage, sourceTeam: 'hostil', fromX, fromY }, { defense: stats.defense, block, immuneIds: hitIds }, stats);
  const r = res.result;
  if (r.applied === 'ignorado') return;
  // Guardia de Descarga (escudo maestro Épico): el bloqueo perfecto aturde a los que están cerca
  if (r.blockedPct > 0 && r.perfect && stats.attributes.includes('GUARDIA_DE_DESCARGA')) {
    const rad = BALANCE.shield.perfectStunRadius;
    out.push({ type: 'classFx', by: p.id, fx: { k: 'ring', x: p.body.x, y: p.body.y, radius: 20, color: 0x93c5fd, alpha: 0.6, scale: rad / 20, ms: 280 } });
    for (const e of match.world.enemies) {
      if (Math.hypot(e.body.x - p.body.x, e.body.y - p.body.y) <= rad) stunEnemy(e, BALANCE.shield.perfectStunMs);
    }
  }
  // v0.18.4: el daño de enemigos y jefes se acumula (Castigo del guerrero); al caer se pierde
  if (res.downed) clearStoredDamage(p.state);
  else if (fromFoe && res.taken > 0) storeDamage(p.state, res.taken, stats.maxHp);
  // v0.19.0: un golpe que quita vida corta cargas y canalizaciones (salvo armadura de casteo)
  if (!res.downed && res.taken > 0) showInterrupt(out, p, kit?.onDamaged?.() ?? null);
  // v0.13.2: en cooperativo queda caído con 0 de vida (la regla del golpe ya la había repuesto)
  if (res.downed && match.players.length > 1) knockDown(match, p);
  out.push({ type: 'playerHit', playerId: p.id, taken: res.taken, blockedPct: r.blockedPct, perfect: r.perfect, downed: res.downed, cause });
}

/** v0.19.0: el aviso sobre el jugador cuando un golpe lo interrumpe o lo aguanta con armadura. */
function showInterrupt(out: SimEvent[], p: SimPlayer, what: HitInterrupt): void {
  if (!what) return;
  const cut = what === 'interrumpido';
  const text = cut ? '¡Interrumpido!' : 'Armadura';
  out.push({ type: 'classFx', by: p.id, fx: { k: 'floatText', x: p.body.x, y: p.body.y - 46, text, color: cut ? '#f87171' : '#fbbf24' } });
  if (cut) out.push({ type: 'classFx', by: p.id, fx: { k: 'sparks', x: p.body.x, y: p.body.y - 10, color: 0xf87171, n: 6 } });
}

/** v0.13.2: un héroe cae (cooperativo): 0 de vida, quieto y fuera del alcance de todo. */
function knockDown(match: SimMatch, p: SimPlayer): void {
  p.downed = true;
  match.puzzle.dropCarried(currentRoom(match), p.id);
  runOf(match, p).hp = 0;
  p.body.vx = 0;
  p.body.vy = 0;
  p.moving = false;
}

/** v0.13.2: la parte de la vida máxima con la que revive un caído. */
export const REVIVE_HP_FRACTION = 0.5;

/** v0.13.2: los caídos reviven (el grupo pasó a otra sala) con la mitad de la vida. */
export function reviveDowned(match: SimMatch): void {
  for (const p of match.players) {
    if (!p.downed) continue;
    p.downed = false;
    const run = runOf(match, p);
    const maxHp = computePlayerStats(run).maxHp;
    run.hp = Math.max(run.hp, Math.ceil(maxHp * REVIVE_HP_FRACTION));
    match.world.events.push({ type: 'playerRevived', playerId: p.id, hp: run.hp });
  }
}

/** v0.13.2: ¿cayeron todos? (solo cuenta con 2 o más jugadores). */
export function allDowned(match: SimMatch): boolean {
  // v0.13.5: los desconectados no cuentan (si cayeron todos los que juegan, cayó el grupo)
  return match.players.length > 1 && match.players.every(outOfPlay) && match.players.some((p) => p.downed);
}

/** El jugador más cercano a un punto (a quién le llega el golpe de un enemigo o del jefe). */
const playerById = (match: SimMatch, id: string): SimPlayer | null => match.players.find((p) => p.id === id) ?? null;

/**
 * Lo que un evento le hace a la run: daño al jugador (escudo e inmunidades incluidos), bajas
 * (XP y botín), recolectables, muro secreto y el jefe vencido. Lo que resulta (golpe recibido,
 * XP, sala del jefe limpia) sale como eventos nuevos en `out`.
 * v0.13.0: el golpe de un enemigo o del jefe le llega al jugador más cercano (al que perseguía);
 * la bala y los pinchos dicen a quién. La XP va a cada héroe.
 */
export function applyMatchEvent(match: SimMatch, ev: SimEvent, out: SimEvent[] = match.world.events): void {
  if (match.players.length === 0) return;
  switch (ev.type) {
    case 'enemyStrike':
    case 'bossStrike': {
      // v0.18.2: el golpe de un enemigo provocado va a quien lo provocó
      const p = ev.playerId ? playerById(match, ev.playerId) : nearestPlayer(match.players, ev.fromX, ev.fromY);
      const cause: HitCause = ev.type === 'enemyStrike' ? 'enemigo' : ev.seal ? 'sello' : 'jefe';
      if (p) hitMatchPlayer(match, p, out, cause, ev.damage, ev.fromX, ev.fromY);
      break;
    }
    case 'bulletHitPlayer': {
      const p = playerById(match, ev.playerId);
      // Las balas de la sala del jefe son del jefe (las de los demás, de enemigos)
      if (p) hitMatchPlayer(match, p, out, currentRoom(match)?.kind === 'BOSS' ? 'jefe' : 'enemigo', ev.damage, ev.fromX, ev.fromY);
      break;
    }
    case 'hazardTouched': {
      const p = playerById(match, ev.playerId);
      if (p) hitMatchPlayer(match, p, out, 'trampa', ev.damage, undefined, undefined, false);
      break;
    }
    case 'enemyKilled': {
      const reward = rewardEnemyKill(match.world, heroRuns(match), ev.kind, ev.x, ev.y);
      match.players.forEach((p, i) => {
        out.push({ type: 'xpGained', playerId: p.id, kind: ev.kind, amount: reward.xp, grant: reward.grants[i], x: ev.x, y: ev.y });
      });
      break;
    }
    case 'pickupCollected': {
      // v0.14.0: si quien lo tomó ya no está en la partida, el recolectable se pierde
      const p = playerById(match, ev.playerId);
      if (p) collectPickup(runOf(match, p), ev.kind, ev.amount);
      break;
    }
    case 'secretRevealed': {
      const r = match.dungeon.rooms[ev.targetRoomId];
      if (r) {
        r.secretHidden = false;
        r.discovered = true;
      }
      break;
    }
    case 'bossDefeated': {
      const room = currentRoom(match);
      const res = room ? defeatRoomBoss(match.world, heroRuns(match), room, match.floor, Boolean(match.dungeon.bossProfile.isFinal)) : null;
      if (room && res) {
        const grants: Record<string, (typeof res.grants)[number]> = {};
        match.players.forEach((p, i) => (grants[p.id] = res.grants[i]));
        out.push({ type: 'bossCleared', roomId: room.id, xp: res.xp, grants, final: res.final });
      }
      break;
    }
  }
}
