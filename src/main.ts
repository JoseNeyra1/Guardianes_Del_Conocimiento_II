import { initCodexModal } from './ui/codexModal';
import { initGamePanel } from './ui/gamePanel';
import { runLoginFlow } from './ui/loginScreen';
import './rules/telemetry';

initCodexModal();
initGamePanel();

// v0.6.0: el motor (Phaser + escenas) se descarga en paralelo mientras se muestra
// la pantalla de entrada, pero no bloquea que aparezca.
const gameModule = import('./startGame');

// v0.5.0: primero la pantalla de entrada (alumno o invitado); después se crea el juego
void runLoginFlow()
  .then(() => gameModule)
  .then(({ startGame }) => startGame());
