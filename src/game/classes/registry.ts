import type { ClassId } from '../../data/classCatalog';
import { GunslingerKit } from './GunslingerKit';
import { HealerKit } from './HealerKit';
import { KnightKit } from './KnightKit';
import { WarriorKit } from './WarriorKit';
import type { ClassKit, ClassKitHost } from './types';

/**
 * v0.14.5: REGISTRO DE VISTAS de clase (navegador). Cada clase dibuja su kit de la simulación
 * (`SIM_CLASSES` en `sim/classes/registry.ts`): balas, sierra, ondas, HUD de habilidades. Al ser
 * `Record<ClassId, ...>`, una clase nueva da error aquí hasta tener su vista.
 */
export interface ClassViewModule {
  createKit(host: ClassKitHost): ClassKit;
}

export const CLASS_VIEWS: Record<ClassId, ClassViewModule> = {
  caballero: { createKit: (host) => new KnightKit(host) },
  pistolero: { createKit: (host) => new GunslingerKit(host) },
  guerrero: { createKit: (host) => new WarriorKit(host) },
  curandero: { createKit: (host) => new HealerKit(host) }
};
