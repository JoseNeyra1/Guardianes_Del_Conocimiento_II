import { BALANCE } from '../data/balanceConfig';
import type { DamageModifier } from './damage';

/**
 * v0.8.9: estados con duración y etiquetas (puro, sin Phaser).
 * Un objetivo (enemigo, jugador) tiene un StatusSet; el juego pregunta por ETIQUETAS
 * (`has('control.aturdido')`), no por estados concretos, así un estado nuevo que use
 * etiquetas existentes funciona sin tocar el código que las consulta.
 */

/** Etiquetas que el juego entiende hoy. */
export const STATUS_TAG = {
  /** No se mueve ni ataca. */
  stunned: 'control.aturdido',
  /** Lo está moviendo un empuje: la IA no lo controla. */
  knockback: 'control.empuje',
  /** No recibe daño (el pipeline lo trata como modificador 'inmune'). */
  immune: 'inmune.dano',
  /** v0.18.1: recibe más daño (`BALANCE.status.vulnerableDamageMult`). */
  vulnerable: 'dano.vulnerable',
  /** v0.18.2: provocado: persigue y ataca a quien lo provocó (`tauntedBy`). */
  taunted: 'control.provocado',
  /** v0.20.2: se mueve más lento (`BALANCE.status.slowedSpeedMult`). */
  slowed: 'control.lento',
  /** v0.23.1: lento de la urna del curandero (`BALANCE.status.urnaSlowSpeedMult` y el fuerte). */
  slowedUrna: 'control.lento.urna',
  slowedUrnaStrong: 'control.lento.urnaFuerte',
  /** v0.23.2: atado por el curandero: recibe más daño (`BALANCE.status.atadoDamageMult` y el fuerte). */
  bound: 'dano.atado',
  boundStrong: 'dano.atadoFuerte'
} as const;

export interface StatusDef {
  id: string;
  tags: readonly string[];
  /** Duración por defecto (se puede pasar otra al aplicarlo). */
  durationMs: number;
  /**
   * Qué pasa si se aplica estando activo:
   * - refrescar: queda la duración mayor entre la que le queda y la nueva
   * - acumular: se suman
   * - ignorar: se queda como está
   */
  stacking: 'refrescar' | 'acumular' | 'ignorar';
}

/** Contenedor de estados activos. Reutiliza sus arreglos: no reserva memoria por frame. */
export class StatusSet {
  private defs: StatusDef[] = [];
  private remaining: number[] = [];

  add(def: StatusDef, durationMs: number = def.durationMs): void {
    if (durationMs <= 0) return;
    const i = this.defs.indexOf(def);
    if (i === -1) {
      this.defs.push(def);
      this.remaining.push(durationMs);
      return;
    }
    if (def.stacking === 'acumular') this.remaining[i] += durationMs;
    else if (def.stacking === 'refrescar') this.remaining[i] = Math.max(this.remaining[i], durationMs);
  }

  /** Avanza el tiempo y quita los que terminan. Devuelve cuántos terminaron. */
  tick(deltaMs: number): number {
    let ended = 0;
    for (let i = this.defs.length - 1; i >= 0; i--) {
      this.remaining[i] -= deltaMs;
      if (this.remaining[i] <= 0) {
        this.removeAt(i);
        ended++;
      }
    }
    return ended;
  }

  /** ¿Algún estado activo tiene esta etiqueta? */
  has(tag: string): boolean {
    for (const d of this.defs) if (d.tags.includes(tag)) return true;
    return false;
  }

  hasStatus(id: string): boolean {
    return this.remainingMs(id) > 0;
  }

  /** Cuánto le queda al estado `id` (0 si no está). */
  remainingMs(id: string): number {
    for (let i = 0; i < this.defs.length; i++) if (this.defs[i].id === id) return this.remaining[i];
    return 0;
  }

  /** Quita todos los estados con esta etiqueta (o con este id). */
  remove(tagOrId: string): void {
    for (let i = this.defs.length - 1; i >= 0; i--) {
      const d = this.defs[i];
      if (d.id === tagOrId || d.tags.includes(tagOrId)) this.removeAt(i);
    }
  }

  clear(): void {
    this.defs.length = 0;
    this.remaining.length = 0;
  }

  get size(): number {
    return this.defs.length;
  }

  private removeAt(i: number): void {
    const last = this.defs.length - 1;
    this.defs[i] = this.defs[last];
    this.remaining[i] = this.remaining[last];
    this.defs.length = last;
    this.remaining.length = last;
  }
}

/** Lo que los estados aportan al pipeline de daño: inmunidad y (v0.18.1) vulnerable. */
export function statusDamageModifiers(set: StatusSet, out: DamageModifier[]): void {
  if (set.has(STATUS_TAG.immune)) out.push({ kind: 'inmune', id: 'estado' });
  if (set.has(STATUS_TAG.vulnerable)) out.push({ kind: 'multiplicador', id: 'vulnerable', value: BALANCE.status.vulnerableDamageMult });
  if (set.has(STATUS_TAG.boundStrong)) out.push({ kind: 'multiplicador', id: 'atado', value: BALANCE.status.atadoStrongDamageMult });
  else if (set.has(STATUS_TAG.bound)) out.push({ kind: 'multiplicador', id: 'atado', value: BALANCE.status.atadoDamageMult });
}
