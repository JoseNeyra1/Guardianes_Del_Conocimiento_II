import type { ClassId } from '../../data/classCatalog';
import { GunslingerKit } from './GunslingerKit';
import { KnightKit } from './KnightKit';
import type { ClassKit, ClassKitHost } from './types';

/** v0.9.0: kits de clase. Una clase nueva = su kit aquí + su entrada en `classCatalog.ts`. */
const KIT_FACTORIES: Record<ClassId, (host: ClassKitHost) => ClassKit> = {
  caballero: (host) => new KnightKit(host),
  pistolero: (host) => new GunslingerKit(host)
};

export function createClassKit(classId: ClassId, host: ClassKitHost): ClassKit {
  return KIT_FACTORIES[classId](host);
}

export type { ClassKit, ClassKitHost, ClassKitHud, KitMovement } from './types';
