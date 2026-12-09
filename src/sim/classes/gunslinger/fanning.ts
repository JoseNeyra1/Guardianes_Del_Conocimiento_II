import { fanningAngles, isReloading, spendAmmo } from '../../../rules/gunslinger';
import { hasMana, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { castDone, failMana, fx, later, muzzle, needAmmo, preCheck, scaledCost } from './shared';
import { GS } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · R FANNING: al apretar [R] vacía el tambor en abanico hacia el cursor.
 * v0.15.1 (mejoras4): dispara en el momento, sin mantener la tecla ni mostrar el cono antes.
 * v0.16.0 (pistolero v3): cono al 35 % con cada bala al azar dentro, y las balas rebotan
 * (el rebote está en `stepBullets`, de `revolver.ts`).
 */

export function fireFanning(k: GunslingerSim): void {
  if (!preCheck(k, 'fanning') || !needAmmo(k, 1)) return;
  if (!hasMana(k.ctx.run(), scaledCost(k, 'fanning', 1 / 6))) return failMana(k, 'fanning');
  if (isReloading(k.gun) || k.gun.ammo <= 0) return;
  const st = computeSkillStats(k.ctx.run(), 'fanning');
  const costPer = scaledCost(k, 'fanning', 1 / 6);
  const n = Math.min(k.gun.ammo, Math.floor((k.ctx.run().mana + 1e-6) / costPer));
  if (n <= 0) return failMana(k, 'fanning');
  trySpendMana(k.ctx.run(), costPer * n);
  // Vacía el tambor: recarga automática después
  spendAmmo(k.gun, k.gun.ammo);
  const angle = k.ctx.aim();
  k.ctx.player.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  const m = muzzle(k, angle);
  const rng = k.ctx.world.rng.combat;
  const angles = fanningAngles(n, angle, (GS.fanning.halfAngleDeg * Math.PI) / 180, () => rng.next());
  // v0.20.0 Tier III: rebote cazador (un rebote más y busca enemigos al rebotar)
  angles.forEach((a, i) => later(k, i * 28, { a: 'fan', angle: a, damage: st.damage, range: st.range, mx: m.x, my: m.y, t3: st.hasTier3 }));
  fx(k, { k: 'shake', ms: 110, intensity: 0.005 });
  castDone(k, 'fanning', n);
}
