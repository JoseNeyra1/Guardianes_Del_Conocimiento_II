/**
 * v0.8.8: pipeline único de daño (puro, sin Phaser).
 *
 *   intento (HitIntent) → relación entre equipos → modificadores del objetivo → resultado (HitResult)
 *
 * Espada, habilidades, bombas, balas y peligros del jefe arman un HitIntent; el objetivo
 * (enemigo, jefe o jugador) aporta su equipo y sus modificadores. Aquí NO hay "si es el jefe"
 * ni "si es el jugador": las diferencias van como modificadores.
 * Aplicar el resultado (restar vida, empujar, efectos) lo hace `game/combat/applyHit.ts`.
 */

export type Team = 'jugador' | 'hostil' | 'neutral';
export type TeamRelation = 'hostil' | 'aliado' | 'neutral';

/** ¿El equipo de la fila puede dañar al de la columna? Solo si la relación es 'hostil'. */
export const TEAM_RELATION: Record<Team, Record<Team, TeamRelation>> = {
  jugador: { jugador: 'aliado', hostil: 'hostil', neutral: 'neutral' },
  hostil: { jugador: 'hostil', hostil: 'aliado', neutral: 'neutral' },
  // Trampas y peligros del escenario: dañan a todos
  neutral: { jugador: 'hostil', hostil: 'hostil', neutral: 'neutral' }
};

export interface HitIntent {
  amount: number;
  sourceTeam: Team;
  /** Qué causó el golpe ('espada', 'bomba', 'habilidad'...). Sirve para avisos y estadísticas. */
  tags?: readonly string[];
  fromX?: number;
  fromY?: number;
  knockback?: number;
}

/**
 * Lo que cambia el daño que recibe un objetivo. Se aplican siempre en este orden, sin importar
 * el orden de la lista: inmune → escudado → bloqueo → multiplicador → defensa.
 */
export type DamageModifier =
  /** No recibe el golpe (invulnerable tras un golpe, dash, habilidad, trucos de depuración). */
  | { kind: 'inmune'; id: string }
  /** Recibe el golpe pero no le hace nada (jefe con Escudo de Bloqueo). */
  | { kind: 'escudado'; id: string }
  /** Bloquea un % (escudo del jugador). `perfect`: bloqueo perfecto, anula todo. */
  | { kind: 'bloqueo'; id: string; pct: number; perfect: boolean }
  /** Multiplica el daño (cuervo en descanso, jefe vulnerable). */
  | { kind: 'multiplicador'; id: string; value: number }
  /** Resta puntos fijos con un mínimo (defensa del jugador). */
  | { kind: 'defensa'; id: string; value: number; min: number };

export interface HitTarget {
  team: Team;
  /** Etiquetas del objetivo. 'inmune.dano' equivale a un modificador 'inmune'. */
  tags?: readonly string[];
  modifiers: readonly DamageModifier[];
}

export interface HitResult {
  /** 'dano': restó vida · 'bloqueado': lo recibió pero no le hizo nada · 'ignorado': no lo recibe */
  applied: 'dano' | 'ignorado' | 'bloqueado';
  finalAmount: number;
  blockedPct: number;
  perfect: boolean;
}

const IGNORED: Readonly<HitResult> = Object.freeze({ applied: 'ignorado', finalAmount: 0, blockedPct: 0, perfect: false });

export function resolveHit(intent: HitIntent, target: HitTarget): HitResult {
  if (TEAM_RELATION[intent.sourceTeam][target.team] !== 'hostil') return { ...IGNORED };
  if (target.tags?.includes('inmune.dano')) return { ...IGNORED };

  let immune = false;
  let shielded = false;
  let blockedPct = 0;
  let perfect = false;
  let mult = 1;
  let defense = 0;
  let minAfterDefense: number | null = null;
  for (const m of target.modifiers) {
    switch (m.kind) {
      case 'inmune':
        immune = true;
        break;
      case 'escudado':
        shielded = true;
        break;
      case 'bloqueo':
        blockedPct = Math.max(blockedPct, Math.min(100, Math.max(0, m.pct)));
        perfect = perfect || m.perfect;
        break;
      case 'multiplicador':
        mult *= m.value;
        break;
      case 'defensa':
        defense += m.value;
        minAfterDefense = Math.max(minAfterDefense ?? 0, m.min);
        break;
    }
  }

  if (immune) return { ...IGNORED };
  if (shielded) return { applied: 'bloqueado', finalAmount: 0, blockedPct: 100, perfect: false };
  if (perfect) return { applied: 'bloqueado', finalAmount: 0, blockedPct: 100, perfect: true };

  const raw = intent.amount * mult * (1 - blockedPct / 100);
  if (raw <= 0) return { applied: 'bloqueado', finalAmount: 0, blockedPct, perfect: false };
  const finalAmount = minAfterDefense === null ? Math.round(raw) : Math.max(minAfterDefense, Math.round(raw - defense));
  return { applied: finalAmount > 0 ? 'dano' : 'bloqueado', finalAmount, blockedPct, perfect: false };
}
