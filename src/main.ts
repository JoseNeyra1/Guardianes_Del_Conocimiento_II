import { initCodexModal } from './ui/codexModal';
import { initGamePanel } from './ui/gamePanel';
import { runLoginFlow } from './ui/loginScreen';
import { runClassSelect } from './ui/classSelect';
import { chooseClass } from './game/runContext';
import './rules/telemetry';
import { installGameListeners } from './game/listeners';

// v0.8.7: telemetría, sonidos y reportes al servidor escuchan los eventos del juego
installGameListeners();
initCodexModal();
initGamePanel();

// v0.6.0: el motor (Phaser + escenas) se descarga en paralelo mientras se muestra
// la pantalla de entrada, pero no bloquea que aparezca.
const gameModule = import('./startGame');

// v0.5.0: primero la pantalla de entrada (alumno o invitado); v0.9.0: luego se elige
// personaje; después se crea el juego
void runLoginFlow()
  .then(() => runClassSelect())
  .then((classId) => chooseClass(classId))
  .then(() => gameModule)
  .then(({ startGame }) => startGame());
