import { resolveHit, type DamageModifier, type HitIntent, type HitResult, type Team } from '../../rules/damage';

/**
 * v0.8.8: algo que puede recibir daño (enemigo, jefe o jugador). `subject` es el objetivo
 * concreto (un enemigo, el estado del jefe, el estado del jugador).
 */
export interface Damageable<T> {
  readonly team: Team;
  /** Agrega a `out` los modificadores de este objetivo para este golpe. */
  modifiers(subject: T, intent: HitIntent, out: DamageModifier[]): void;
  /** Aplica el resultado (vida, empuje, destello, avisos). No se llama si fue 'ignorado'. */
  receive(subject: T, result: HitResult, intent: HitIntent): void;
}

// Una sola lista reutilizada: no se reserva memoria por golpe
const scratch: DamageModifier[] = [];

/** Pipeline completo: modificadores → resolveHit → receive. Devuelve el resultado. */
export function applyHit<T>(target: Damageable<T>, subject: T, intent: HitIntent): HitResult {
  scratch.length = 0;
  target.modifiers(subject, intent, scratch);
  const result = resolveHit(intent, { team: target.team, modifiers: scratch });
  scratch.length = 0;
  if (result.applied !== 'ignorado') target.receive(subject, result, intent);
  return result;
}
