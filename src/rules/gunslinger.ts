import { BALANCE } from '../data/balanceConfig';

/**
 * v0.9.0: REGLAS PURAS del pistolero morochuco (sin Phaser, probadas en Vitest).
 * El kit (`game/classes/GunslingerKit.ts`) las usa para el revólver, el qorilazo,
 * el Coin shot, el Fanning y el Dead Eye (v0.16.3: y la pasiva Mostazero).
 */

const G = BALANCE.gunslinger;

// ----------------------------- revólver -----------------------------
export interface GunState {
  ammo: number;
  /**
   * > 0 mientras recarga: lo que falta para la próxima bala. v0.24.0: la recarga es bala por bala
   * (empieza sola al vaciar el tambor) y disparar la corta.
   */
  reloadMs: number;
  /** Espera hasta el siguiente disparo. */
  fireCooldownMs: number;
  /** v0.16.3 (Mostazero): ms seguidos sin disparar ni recibir golpes (se detiene en `mostazero.idleMs`). */
  idleMs: number;
  /** v0.16.3 (Mostazero): ms acumulados hacia la próxima bala de la recarga pasiva. */
  passiveMs: number;
  /** v0.16.3 (Mostazero): balas que ya entraron en esta recarga pasiva (0 = aún no empieza). */
  passiveBullets: number;
}

export function createGunState(): GunState {
  return { ammo: G.magazine, reloadMs: 0, fireCooldownMs: 0, idleMs: 0, passiveMs: 0, passiveBullets: 0 };
}

export function isReloading(g: GunState): boolean {
  return g.reloadMs > 0;
}

/**
 * Avanza la cadencia y la recarga (v0.24.0: entra 1 bala cada `reloadBulletMs`). Devuelve true si
 * la recarga llenó el tambor en este paso.
 */
export function tickGun(g: GunState, deltaMs: number): boolean {
  if (g.fireCooldownMs > 0) g.fireCooldownMs = Math.max(0, g.fireCooldownMs - deltaMs);
  if (g.reloadMs <= 0) return false;
  g.reloadMs -= deltaMs;
  while (g.reloadMs <= 0) {
    g.ammo = Math.min(G.magazine, g.ammo + 1);
    if (g.ammo >= G.magazine) {
      g.reloadMs = 0;
      return true;
    }
    g.reloadMs += G.reloadBulletMs;
  }
  return false;
}

/** v0.24.0: se puede disparar mientras recarga si ya entró alguna bala (el disparo corta la recarga). */
export function canFire(g: GunState, bullets = 1): boolean {
  return g.fireCooldownMs <= 0 && g.ammo >= bullets;
}

/**
 * Gasta balas; al vaciar el tambor empieza la recarga automática.
 * v0.16.3: disparar corta la recarga pasiva (Mostazero) y su espera empieza de nuevo.
 * v0.24.0: disparar también corta la recarga bala por bala (se quedan las balas que ya entraron).
 */
export function spendAmmo(g: GunState, bullets: number, cooldownMs: number = G.fireCooldownMs): void {
  g.ammo = Math.max(0, g.ammo - bullets);
  g.fireCooldownMs = cooldownMs;
  g.reloadMs = g.ammo === 0 ? G.reloadBulletMs : 0;
  resetIdle(g);
}

// ----------------------------- Mostazero (pasiva) -----------------------------
/** v0.16.3 (A5): disparar o recibir un golpe corta la recarga pasiva; la espera empieza de nuevo. */
export function resetIdle(g: GunState): void {
  g.idleMs = 0;
  g.passiveMs = 0;
  g.passiveBullets = 0;
}

/**
 * v0.16.3 (A5): la pasiva MOSTAZERO. Tras `mostazero.idleMs` sin disparar ni recibir golpes, entra
 * 1 bala cada `mostazero.bulletMs` hasta llenar el tambor. No corre durante la recarga normal.
 * Devuelve cuántas balas entraron en este paso.
 */
export function tickMostazero(g: GunState, deltaMs: number): number {
  const m = G.mostazero;
  // La parte de este paso que ya cae después de la espera
  const past = g.idleMs + deltaMs - m.idleMs;
  g.idleMs = Math.min(m.idleMs, g.idleMs + deltaMs);
  if (past <= 0 || isReloading(g) || g.ammo >= G.magazine) {
    g.passiveMs = 0;
    return 0;
  }
  g.passiveMs += Math.min(deltaMs, past);
  let added = 0;
  while (g.passiveMs >= m.bulletMs && g.ammo < G.magazine) {
    g.passiveMs -= m.bulletMs;
    g.ammo += 1;
    added += 1;
  }
  g.passiveBullets += added;
  if (g.ammo >= G.magazine) g.passiveMs = 0;
  return added;
}

/** Progreso de la recarga hasta el tambor lleno (0..1); 1 si no recarga. */
export function reloadRatio(g: GunState): number {
  if (!isReloading(g)) return 1;
  return Math.min(1, (g.ammo + 1 - g.reloadMs / G.reloadBulletMs) / G.magazine);
}

// ----------------------------- qorilazo -----------------------------
/**
 * Velocidad del empuje según la vida MÁXIMA del objetivo: los enemigos pequeños salen
 * volando, los grandes apenas se mueven y los jefes no se mueven.
 */
export function lassoPushSpeed(maxHp: number, isBoss = false): number {
  if (isBoss) return 0;
  const f = Math.min(1, Math.max(G.lasso.minPushFactor, G.lasso.refHp / Math.max(1, maxHp)));
  return Math.round(G.lasso.push * f);
}

/** ¿A esa distancia del jugador es la punta del tajo (aturde)? */
export function isLassoTip(distance: number, length: number = G.lasso.length): boolean {
  return distance >= length * (1 - G.lasso.tipFraction);
}

/**
 * v0.24.0: ¿el tajo en cono del qorilazo toca un círculo en (dx, dy) desde el jugador, de radio r,
 * apuntando a `angle`? Devuelve la distancia (para saber si es la punta) o null si no lo toca.
 */
export function lassoConeHit(dx: number, dy: number, r: number, angle: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d > G.lasso.length + r) return null;
  if (d <= r) return d;
  let diff = Math.atan2(dy, dx) - angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const half = (G.lasso.halfAngleDeg * Math.PI) / 180 + Math.asin(Math.min(1, r / d));
  return Math.abs(diff) <= half ? d : null;
}

// ----------------------------- Full shot -----------------------------
/** Nivel de carga (0 = no dispara, 1 = una explosión, 2 = dos) según lo cargado. */
export function fullShotLevel(chargeMs: number, fullChargeMs: number): 0 | 1 | 2 {
  if (chargeMs >= fullChargeMs) return 2;
  if (chargeMs >= fullChargeMs * G.fullShot.charge1Fraction) return 1;
  return 0;
}

// ----------------------------- Coin shot -----------------------------
/**
 * Multiplicador de daño de una moneda según el tiempo que lleva en el aire:
 * sube de 1 a `riseMult`, brilla `glowMs` con `glowMult` y después baja hasta 1 al caer.
 */
export function coinMultiplier(ageMs: number, lifeMs: number): number {
  const c = G.coin;
  if (ageMs <= 0) return 1;
  if (ageMs < c.glowStartMs) return 1 + (c.riseMult - 1) * (ageMs / c.glowStartMs);
  const glowEnd = c.glowStartMs + c.glowMs;
  if (ageMs <= glowEnd) return c.glowMult;
  const fall = Math.min(1, (ageMs - glowEnd) / Math.max(1, lifeMs - glowEnd));
  return c.riseMult + (1 - c.riseMult) * fall;
}

export function isCoinGlowing(ageMs: number): boolean {
  return ageMs >= G.coin.glowStartMs && ageMs <= G.coin.glowStartMs + G.coin.glowMs;
}

/** Tiempos de espera de las monedas: cada una recarga por su cuenta. */
export function readyCoins(cooldowns: readonly number[]): number {
  return cooldowns.filter((c) => c <= 0).length;
}

// ----------------------------- Fanning -----------------------------
/**
 * v0.16.0 (v3): ángulos de `n` balas, cada una al azar dentro del cono. `rand` da un número de
 * 0 a 1: en la partida es el azar de combate del servidor (con semilla), así es igual para todos.
 */
export function fanningAngles(n: number, center: number, halfAngleRad: number, rand: () => number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(center + (rand() * 2 - 1) * halfAngleRad);
  return out;
}

// ----------------------------- Dead Eye -----------------------------
export interface DeadEyeTarget {
  id: number;
  hp: number;
  maxHp: number;
  isBoss: boolean;
}

export interface DeadEyeShot {
  id: number;
  damage: number;
}

/** Hasta `maxTargets` objetivos, de más a menos vida. */
export function pickDeadEyeTargets<T extends DeadEyeTarget>(all: readonly T[]): T[] {
  return [...all]
    .filter((t) => t.hp > 0)
    .sort((a, b) => b.hp - a.hp)
    .slice(0, G.deadEye.maxTargets);
}

/** Daño asegurado de la canalización: sube hasta la vida del objetivo más fuerte. */
export function deadEyeSecured(channelMs: number, maxChannelMs: number, targets: readonly DeadEyeTarget[]): number {
  const top = targets.reduce((m, t) => Math.max(m, t.hp), 0);
  return Math.round(top * Math.min(1, Math.max(0, channelMs / Math.max(1, maxChannelMs))));
}

/**
 * Reparte los tiros: cada uno va al objetivo al que más vida le queda y quita
 * min(vida restante, daño asegurado, tope). El tope de un jefe es además una fracción de
 * su vida máxima. Los tiros que sobran (todos muertos) no se gastan.
 */
export function planDeadEye(
  targets: readonly DeadEyeTarget[],
  maxShots: number,
  secured: number,
  capPerShot: number
): DeadEyeShot[] {
  const left = new Map(targets.map((t) => [t.id, t.hp]));
  const shots: DeadEyeShot[] = [];
  for (let i = 0; i < maxShots; i++) {
    let best: DeadEyeTarget | null = null;
    for (const t of targets) {
      const hp = left.get(t.id) ?? 0;
      if (hp > 0 && (!best || hp > (left.get(best.id) ?? 0))) best = t;
    }
    if (!best) break;
    const cap = best.isBoss ? Math.min(capPerShot, best.maxHp * G.deadEye.bossCapPct) : capPerShot;
    const hp = left.get(best.id) ?? 0;
    const damage = Math.round(Math.min(hp, secured, cap));
    if (damage <= 0) break;
    shots.push({ id: best.id, damage });
    left.set(best.id, hp - damage);
  }
  return shots;
}

/** Tiros del Dead Eye: los que se pagan (balas y maná) y los gratis de la racha de monedas. */
export interface DeadEyeBudget {
  paid: number;
  free: number;
  bulletsPerShot: number;
}

/**
 * Cuántos tiros se pueden hacer con las balas y el maná que hay (2 balas y 1/3 del maná por tiro).
 * v0.16.2 (A4): con racha de monedas cada tiro gasta 1 bala, así que las impares también sirven,
 * y con la racha completa se suma un tiro gratis. El gratis va al final y necesita al menos un
 * tiro pagado: el Dead Eye sigue dependiendo de tener balas y maná.
 */
export function deadEyeBudget(ammo: number, mana: number, costPerShot: number, streak = 0): DeadEyeBudget {
  const d = G.deadEye;
  const bulletsPerShot = streak > 0 ? d.streakBulletsPerShot : d.bulletsPerShot;
  const byAmmo = Math.floor(ammo / bulletsPerShot);
  const byMana = costPerShot > 0 ? Math.floor((mana + 1e-6) / costPerShot) : d.maxShots;
  const paid = Math.max(0, Math.min(d.maxShots, byAmmo, byMana));
  const free = paid > 0 && streak >= d.streakMax ? d.streakBonusShots : 0;
  return { paid, free, bulletsPerShot };
}

/** Total de tiros (pagados y gratis). */
export function deadEyeShotsAvailable(ammo: number, mana: number, costPerShot: number, streak = 0): number {
  const b = deadEyeBudget(ammo, mana, costPerShot, streak);
  return b.paid + b.free;
}

/** v0.16.2 (A4): una moneda acertada más en la racha (con tope). */
export function addCoinStreak(streak: number, hits = 1): number {
  return Math.min(G.deadEye.streakMax, streak + hits);
}
