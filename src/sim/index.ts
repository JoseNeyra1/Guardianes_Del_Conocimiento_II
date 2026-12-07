/**
 * v0.11.0: SIMULACIÓN SIN PHASER. Ver `mejoras/Plan_Simulacion_v0.11.md`.
 * Reglas: nada de Phaser, DOM ni `node:*`; nada de `Math.random` ni `Date.now`; todo el
 * estado vive en el `SimWorld` de cada partida. `simPurity.test.ts` lo comprueba.
 */
export * from './physics';
export * from './clock';
export * from './world';
