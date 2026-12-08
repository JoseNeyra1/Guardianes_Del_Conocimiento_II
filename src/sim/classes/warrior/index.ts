import type { SkillId } from '../../../data/skillCatalog';
import type { ClassCtx, ClassMovement } from '../types';

/**
 * v0.18.0: el GUERRERO INCA (`mejoras/Guerrero inca.md`). Aquí va solo su ESTADO y el despacho;
 * el champi (combo de 2 mazazos) está en `champi.ts` y el mazazo en línea (v0.18.1) en `slam.ts`. Sus 4 habilidades (Provocar, Giro, Castigo
 * y Salto) van cada una en su archivo: v0.18.2 Provocar y la furia (`provocar.ts`), v0.18.3 el Giro (`spin.ts`), v0.18.4 el Castigo (`castigo.ts`, gasta `storedDamage` del jugador).
 *
 * Armadura de casteo: ningún golpe corta lo que está haciendo. Hoy ninguna clase se interrumpe al
 * recibir daño; las habilidades del guerrero que se preparan (mazazo en línea, giro) no deben
 * mirar los golpes recibidos para cortarse.
 */
export class WarriorSim {
  readonly cooldowns: Partial<Record<SkillId, number>> = { provocar: 0, giro: 0, castigo: 0, salto: 0 };

  // Mazazo en línea (clic derecho): preparación, golpe y espera
  slamWindupMs = 0;
  slamStrikeMs = 0;
  slamCooldownMs = 0;
  slamAngle = 0;

  // Giro [R]: preparación y giro (quieto), con el radio y el daño fijados al lanzarlo
  spinWindupMs = 0;
  spinStrikeMs = 0;
  spinRadius = 0;
  spinDamage = 0;

  // Furia (Provocar): lo que queda y los enemigos golpeados en ella (curan si mueren)
  furyMs = 0;
  furyHit = new Set<number>();

  constructor(readonly ctx: ClassCtx) {}

  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  /** El mazazo en línea y el giro lo dejan quieto mientras se preparan y golpean. */
  isLockingMovement(): boolean {
    return this.slamWindupMs > 0 || this.slamStrikeMs > 0 || this.spinWindupMs > 0 || this.spinStrikeMs > 0;
  }

  movement(): ClassMovement {
    if (this.isLockingMovement()) return { mode: 'bloqueado' };
    return { mode: 'libre', speedFactor: 1 };
  }

  isInvulnerable(): boolean {
    return false;
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.slamWindupMs = 0;
    this.slamStrikeMs = 0;
    this.slamCooldownMs = 0;
    this.spinWindupMs = 0;
    this.spinStrikeMs = 0;
    this.furyHit.clear();
  }

  step(dt: number): void {
    for (const id of Object.keys(this.cooldowns) as SkillId[]) {
      const cd = this.cooldowns[id] ?? 0;
      if (cd > 0) this.cooldowns[id] = cd - dt;
    }
  }
}
