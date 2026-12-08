import { CLASS_BY_ID } from '../../data/classCatalog';
import type { SkillId } from '../../data/skillCatalog';
import { equippedByOther } from '../../rules/runState';
import { BTN, SKILL_BUTTONS, isHeld, wasPressed, wasReleased, type PlayerCommand } from '../commands';
import { dropBomb } from '../bombs';
import { applyRunAction, type ActionResult, type RunAction } from '../run/actions';
import type { SimPlayer } from '../player/playerSim';
import type { PlayerKitSim } from '../player/playerKit';
import { secretWallNear } from '../room/terrain';
import type { SimMatch } from './types';
import { runOf, classOf, heroRuns } from './players';
import { currentRoom, matchInteract, inCamp } from './rooms';

// v0.14.8: lo que hacen los botones de un comando (kit, [E], poción, bomba, habilidades) y las acciones de menú.

/**
 * v0.12.1: acción de menú o de consumible de un jugador (tienda, forja, equipo, habilidad,
 * poción, bomba). La partida la valida; la bomba además queda en el suelo, a los pies del jugador.
 */
export function applyMatchAction(match: SimMatch, p: SimPlayer, action: RunAction): ActionResult {
  const run = runOf(match, p);
  if (p.downed && (action.type === 'potion' || action.type === 'bomb')) return { ok: false, reason: 'DOWNED' };
  // v0.13.0: la mochila es del grupo, pero lo que lleva puesto un compañero es suyo
  if ((action.type === 'equip' || action.type === 'discard') && equippedByOther(heroRuns(match), run, action.uid)) {
    return { ok: false, reason: 'ALLY_ITEM' };
  }
  const res = applyRunAction(run, action, { inCamp: inCamp(match) });
  if (res.ok && action.type === 'bomb') dropBomb(match.world, p.id, p.body.x, p.body.y + 8);
  return res;
}

/** v0.12.5: lo que hace el [E] de un jugador en una sala (el campamento lo resuelve el flujo). */
function useInRoom(match: SimMatch, p: SimPlayer, facing: number): void {
  if (!currentRoom(match)) return;
  // El muro secreto solo se derriba con una bomba
  if (secretWallNear(match.world, p.body.x, p.body.y)) {
    match.world.events.push({ type: 'roomFx', fx: { k: 'toast', msg: '🧱 El muro está agrietado... Una bomba [2] podría derribarlo.' } });
    return;
  }
  matchInteract(match, p, facing);
}

function useConsumable(match: SimMatch, p: SimPlayer, kind: 'potion' | 'bomb'): void {
  const res = applyMatchAction(match, p, { type: kind });
  match.world.events.push({
    type: 'consumableUsed',
    playerId: p.id,
    kind,
    ok: res.ok,
    reason: res.ok ? null : res.reason,
    heal: res.ok ? (res.heal ?? 0) : 0
  });
}

/** Los botones nuevos de un comando: ataque, secundaria, [E], poción, bomba y habilidades. */
export function dispatchCommand(match: SimMatch, p: SimPlayer, kit: PlayerKitSim, cmd: PlayerCommand): void {
  if (wasPressed(cmd, BTN.attack)) kit.primary(cmd.aim);
  if (wasPressed(cmd, BTN.secondary)) kit.secondaryDown();
  if (wasReleased(cmd, BTN.secondary)) kit.secondaryUp();
  if (wasPressed(cmd, BTN.interact)) useInRoom(match, p, cmd.aim);
  if (wasPressed(cmd, BTN.potion)) useConsumable(match, p, 'potion');
  if (wasPressed(cmd, BTN.bomb)) useConsumable(match, p, 'bomb');
  const skills = CLASS_BY_ID[classOf(match, p)].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (wasPressed(cmd, btn)) kit.skillDown(skills[i]);
    if (wasReleased(cmd, btn)) kit.skillUp(skills[i]);
  });
}

const heldSkills = new Set<SkillId>();

/** Qué sigue apretado (lo pulsado en este comando también cuenta). */
export function reconcileKit(match: SimMatch, p: SimPlayer, kit: PlayerKitSim, cmd: PlayerCommand, fresh: boolean): void {
  const held = { ...cmd, held: cmd.held | (fresh ? cmd.pressed : 0) };
  heldSkills.clear();
  const skills = CLASS_BY_ID[classOf(match, p)].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (isHeld(held, btn)) heldSkills.add(skills[i]);
  });
  kit.reconcile({ secondary: isHeld(held, BTN.secondary), skills: heldSkills });
}
