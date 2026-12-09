import { BALANCE } from '../../../data/balanceConfig';
import type { SkillId } from '../../../data/skillCatalog';
import type { ClassCtx, ClassMovement } from '../types';

/** v0.20.2: grietas del Salto del Inti en Tier III: frenan a los enemigos que las pisan. */
export interface SaltoCrack {
  x: number;
  y: number;
  r: number;
  ms: number;
}

/**
 * v0.18.0: el GUERRERO INCA (`mejoras/Guerrero inca.md`). Aquí va solo su ESTADO y el despacho;
 * el champi (combo de 2 mazazos) está en `champi.ts` y el mazazo en línea (v0.18.1) en `slam.ts`. Sus 4 habilidades (Provocar, Giro, Castigo
 * y Salto) van cada una en su archivo: v0.18.2 Provocar y la furia (`provocar.ts`), v0.18.3 el Giro (`spin.ts`), v0.18.4 el Castigo (`castigo.ts`, gasta `storedDamage` del jugador), v0.18.5 el Salto (`salto.ts`).
 *
 * Armadura de casteo (v0.19.0): un golpe que quita vida corta las cargas y canalizaciones de las
 * otras clases (Tajo, Full shot, Dead Eye), pero no la preparación del mazazo en línea ni del giro.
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
  /** v0.20.2 Tier III (torbellino): golpes que quedan tras el actual; mientras gira se mueve. */
  spinHitsLeft = 0;
  spinTier3 = false;

  // Salto del Inti [X]: en el aire, de dónde a dónde, y lo que hará al caer
  saltoAir = false;
  saltoMs = 0;
  saltoStepMs = 0;
  saltoFromX = 0;
  saltoFromY = 0;
  saltoToX = 0;
  saltoToY = 0;
  saltoDamage = 0;
  saltoStunMs = 0;
  /** v0.20.2 Tier III (tierra rota): el salto deja grietas al caer, y las que hay en la sala. */
  saltoTier3 = false;
  cracks: SaltoCrack[] = [];

  // Furia (Provocar): lo que queda y los enemigos golpeados en ella (curan si mueren)
  furyMs = 0;
  furyHit = new Set<number>();

  constructor(readonly ctx: ClassCtx) {}

  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  /** El mazazo en línea y el giro lo dejan quieto mientras se preparan y golpean. */
  isLockingMovement(): boolean {
    return this.slamWindupMs > 0 || this.slamStrikeMs > 0 || this.spinWindupMs > 0 || this.spinStrikeMs > 0 || this.saltoAir;
  }

  movement(): ClassMovement {
    // v0.20.2: en el torbellino (Giro Tier III) se mueve a la mitad mientras gira
    const others = this.slamWindupMs > 0 || this.slamStrikeMs > 0 || this.spinWindupMs > 0 || this.saltoAir;
    if (this.spinTier3 && this.spinStrikeMs > 0 && !others) return { mode: 'libre', speedFactor: BALANCE.warrior.spin.tier3MoveFactor };
    if (this.isLockingMovement()) return { mode: 'bloqueado' };
    return { mode: 'libre', speedFactor: 1 };
  }

  /** v0.19.0: se está preparando un golpe que la armadura de casteo protege. */
  hasCastArmor(): boolean {
    return this.slamWindupMs > 0 || this.spinWindupMs > 0;
  }

  /** En el aire del Salto es invulnerable. */
  isInvulnerable(): boolean {
    return this.saltoAir;
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.slamWindupMs = 0;
    this.slamStrikeMs = 0;
    this.slamCooldownMs = 0;
    this.spinWindupMs = 0;
    this.spinStrikeMs = 0;
    this.spinHitsLeft = 0;
    this.spinTier3 = false;
    this.saltoAir = false;
    this.saltoMs = 0;
    this.cracks = [];
    this.furyHit.clear();
  }

  step(dt: number): void {
    for (const id of Object.keys(this.cooldowns) as SkillId[]) {
      const cd = this.cooldowns[id] ?? 0;
      if (cd > 0) this.cooldowns[id] = cd - dt;
    }
  }
}
