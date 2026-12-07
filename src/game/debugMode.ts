/**
 * Modo depuración: se activa abriendo la página con `?debug=1`.
 * Solo entonces funcionan las herramientas de prueba que los alumnos no deben ver:
 * V (niebla), G (generador de semillas), N (nueva run), T (cambiar acertijo),
 * F7 (+XP), F8 (forzar sello del jefe) y el panel ⚙ DEBUG (ui/debugPanel.ts).
 */
export const DEBUG_MODE: boolean =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
