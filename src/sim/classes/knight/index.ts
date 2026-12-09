import { SKILL_BY_ID, type SkillId } from '../../../data/skillCatalog';
import { isManaFull, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { clamp, emitFx, type ClassCtx, type ClassMovement } from '../types';
import { failCast, preCheck } from './shared';
import { castEmbiste, startStabs, stepEmbiste, stepStabs } from './embiste';
import { castSierra, stepSierra } from './sierra';
import { releaseTajo, spawnWave, startTajoCharge, stepTajoCharge, stepWaves } from './tajo';
import { castJuicio, stepJuicio } from './juicio';
import { EMBISTE_SPEED, type SimSaw, type SimWave, type WaveOpts } from './common';

export type { SimWave, WaveOpts, SimSaw } from './common';

/**
 * v0.11.3: las 4 habilidades del CABALLERO (antes `game/SkillSystem.ts`), sin Phaser:
 *  Q Embiste Lineal · R Sierra Remota · F Tajo de Onda Cargada (mantener) · X Juicio de Sobrecarga.
 * Toda cifra sale de `computeSkillStats` (tier por afinidad del Códice + nivel). Los efectos
 * (chispas, sonidos, anillos, sacudidas) salen como eventos `classFx`; la sierra, las ondas, la
 * carga del Tajo y el área del Juicio los dibuja la vista leyendo este estado.
 *
 * v0.14.5: aquí queda solo el ESTADO del caballero y el despacho (`tryCast`, `step`); cada
 * habilidad vive en su archivo (`embiste.ts`, `sierra.ts`, `tajo.ts`, `juicio.ts`) como funciones
 * que reciben este estado. La espada y el escudo están en `sword.ts` y `shield.ts`.
 */
export class KnightSim {
  readonly cooldowns: Partial<Record<SkillId, number>> = { embiste: 0, sierra: 0, tajo: 0, juicio: 0 };

  // Embiste
  embisteMs = 0;
  embisteDirX = 1;
  embisteDirY = 0;
  embisteSpeed = EMBISTE_SPEED;
  embisteHit = new Set<number>();
  embisteHitBoss = false;
  embisteDamage = 0;

  // Embiste Tier III: ráfaga de estocadas ([Q] otra vez dentro del embiste)
  stabsAvailable = false;
  stabGraceMs = 0;
  stabsLeft = 0;
  stabTickMs = 0;
  stabAngle = 0;
  stabDamage = 0;

  saw: SimSaw | null = null;

  // Tajo
  tajoCharging = false;
  tajoChargeMs = 0;
  tajoChargeSfxMs = 0;
  waves: SimWave[] = [];

  // Juicio
  juicioMs = 0;
  juicioX = 0;
  juicioY = 0;
  juicioTickMs = 0;
  juicioDamage = 0;
  juicioRange = 0;
  juicioTier3 = false;
  juicioKilled = false;

  constructor(readonly ctx: ClassCtx) {}

  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  /** El arma está lanzada (Sierra): no hay ataque básico. */
  isSwordAway(): boolean {
    return this.saw !== null;
  }

  /** La habilidad controla el movimiento del jugador (embiste, carga o definitiva). */
  isLockingMovement(): boolean {
    return this.embisteMs > 0 || this.stabsLeft > 0 || this.tajoCharging || this.juicioMs > 0;
  }

  /** Inmunidad mientras dura la definitiva. */
  isInvulnerable(): boolean {
    return this.juicioMs > 0;
  }

  tajoChargeRatio(): number {
    const st = computeSkillStats(this.ctx.run(), 'tajo');
    return clamp(this.tajoChargeMs / Math.max(1, st.durationMs), 0, 1);
  }

  /** Movimiento del jugador según las habilidades (el escudo lo ajusta quien llama). */
  movement(libreFactor: number): ClassMovement {
    if (this.embisteMs > 0) return { mode: 'forzado', vx: this.embisteDirX * this.embisteSpeed, vy: this.embisteDirY * this.embisteSpeed };
    if (this.isLockingMovement()) return { mode: 'bloqueado' };
    return { mode: 'libre', speedFactor: libreFactor };
  }

  /** v0.19.0: corta la carga del Tajo; true si estaba cargando. */
  interruptCharge(): boolean {
    if (!this.tajoCharging) return false;
    this.tajoCharging = false;
    this.tajoChargeMs = 0;
    return true;
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.embisteMs = 0;
    this.stabsLeft = 0;
    this.stabsAvailable = false;
    this.stabGraceMs = 0;
    this.saw = null;
    this.tajoCharging = false;
    this.waves = [];
    this.juicioMs = 0;
  }

  tryCast(id: SkillId): void {
    if (id === 'tajo') {
      startTajoCharge(this);
      return;
    }
    // Embiste Tier III: [Q] otra vez mientras dura el embiste = ráfaga de estocadas (sin costo)
    if (id === 'embiste' && this.stabsAvailable && (this.embisteMs > 0 || this.stabGraceMs > 0)) {
      startStabs(this);
      return;
    }
    if (!preCheck(this, id)) return;
    const run = this.ctx.run();
    const st = computeSkillStats(run, id);

    if (id === 'embiste') {
      if (!trySpendMana(run, st.manaCost)) return failCast(this, 'mana', id);
      castEmbiste(this, st.damage, st.range, st.hasTier3);
    } else if (id === 'sierra') {
      if (this.saw) return;
      if (!trySpendMana(run, st.manaCost)) return failCast(this, 'mana', id);
      castSierra(this, st.damage, st.range, st.durationMs, st.hasTier3);
    } else if (id === 'juicio') {
      if (!isManaFull(run)) return failCast(this, 'mana', id);
      run.mana = 0;
      castJuicio(this, st.damage, st.range, st.durationMs, st.hasTier3);
    }
    this.cooldowns[id] = SKILL_BY_ID[id].cooldownMs;
    emitFx(this.ctx, { k: 'skillCast', id, tier: st.tier, level: run.level });
  }

  /** Soltar [F]: lanza la onda si se cargó lo mínimo. */
  releaseTajo(): void {
    releaseTajo(this);
  }

  /** Onda a ras del suelo (Tajo y atributo ONDA_FINAL de la espada maestra). */
  spawnWave(x: number, y: number, angle: number, opts: WaveOpts): void {
    spawnWave(this, x, y, angle, opts);
  }

  step(dt: number): void {
    for (const id of Object.keys(this.cooldowns) as SkillId[]) {
      const cd = this.cooldowns[id] ?? 0;
      if (cd > 0) this.cooldowns[id] = cd - dt;
    }
    stepEmbiste(this, dt);
    stepStabs(this, dt);
    stepSierra(this, dt);
    stepTajoCharge(this, dt);
    stepWaves(this, dt);
    stepJuicio(this, dt);
  }
}
