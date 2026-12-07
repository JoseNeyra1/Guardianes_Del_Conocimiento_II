/** v0.8.6: todo lo del jugador que antes vivía en PlayScene. */
export { PlayerCombat } from './PlayerCombat';
export { PlayerConsumables } from './PlayerConsumables';
export { PlayerDamage } from './PlayerDamage';
export { PlayerShield } from './PlayerShield';
export { Pickups, type PickupKind } from './Pickups';
export {
  PLAYER_TIMING,
  createPlayerState,
  isPlayerIntangible,
  startComboSwing,
  startDash,
  tickPlayerTimers,
  type PlayerState
} from './PlayerState';
export type { PlayerHost } from './types';
