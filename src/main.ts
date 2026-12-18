import { initCodexModal } from './ui/codexModal';
import { initGamePanel } from './ui/gamePanel';
import { runLoginFlow } from './ui/loginScreen';
import { runLobby } from './ui/lobbyScreen';
import { chooseClass, chooseNet, chooseSeed } from './game/runContext';
import { loadGlyphFont } from './ui/glyphFont';
import { net } from './game/netClient';
import './game/telemetry';
import { installGameListeners } from './game/listeners';
import { installNetBadge } from './ui/netBadge';

// v0.8.7: telemetría, sonidos y reportes al servidor escuchan los eventos del juego
installGameListeners();
initCodexModal();
initGamePanel();

// v0.6.0: el motor (Phaser + escenas) se descarga en paralelo mientras se muestra
// la pantalla de entrada, pero no bloquea que aparezca.
const gameModule = import('./startGame');
const glyphFont = loadGlyphFont();

// v0.5.0: primero la pantalla de entrada (alumno o invitado). v0.12.3: luego el lobby en el
// servidor (crear o unirse con código, clase y listo); después se crea el juego con la clase y
// la semilla que eligió el servidor.
void runLoginFlow()
  .then(() => {
    // Ya con la cookie del alumno (si entró con su clase): el servidor lo reconoce
    net.start();
    installNetBadge();
    return runLobby();
  })
  .then(({ classId, seed, net: play }) => {
    chooseClass(classId);
    chooseSeed(seed);
    chooseNet(play);
  })
  .then(() => Promise.all([gameModule, glyphFont]))
  .then(([{ startGame }]) => startGame());
