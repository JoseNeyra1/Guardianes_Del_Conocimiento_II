/**
 * v0.12.2: lo que el servidor de Node (`server.mjs`) carga de TypeScript, compilado en
 * `dist-server/game.mjs` (`npm run build:server`): el protocolo de red y la simulación.
 * Solo junta módulos puros (`src/net/`, `src/sim/`, `src/rules/`, `src/data/`): nada de
 * Phaser ni del DOM.
 */
export * from '../net/protocol';
export * from '../net/lobby';
export * from '../net/matchRunner';
export * from '../sim';
// v0.14.5: para las herramientas de prueba (tools/classBot.mjs) que arman la copia del navegador
export { applySnapshot } from '../net/replica';
