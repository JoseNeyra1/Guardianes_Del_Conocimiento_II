# Historial de cambios (History Log)

Este archivo registra todos los cambios del prototipo **Guardianes Del Conocimiento II** (`prototipo-isaac-hades-procedural`). La entrada más reciente va primero.

Formato de cada entrada:
- **Versión** del proyecto (`package.json`) y nombre del commit (`alpha X.Y`).
- **Fecha.**
- **Cambios agrupados** en: Añadido, Cambiado, Corregido y Eliminado.

Reglas para versionar:
- **Error pequeño o corrección menor:** sube el último número (parche). Ejemplo: 0.3.0 → 0.3.1 (commit `alpha 0.3.1`).
- **Cambio mediano o grande** (mejoras de juego, sistemas nuevos): sube el número del medio y el último vuelve a 0. Ejemplo: 0.3.1 → 0.4.0 (commit `alpha 0.4`).
- Cada versión tiene su propia entrada, también las correcciones pequeñas.
- Este archivo se actualiza y se sube **con cada commit**.

---

## [0.28.0] - 2026-12-18 — Librería de glifos

### Agregado
- **40 glifos de la historia del Perú** en pixel art (12×12): animales, cielo y símbolos, objetos, lugares, naturaleza, y virreinato y república. Los dibujos están en `src/data/glyphs.json`; `node tools/buildGlyphFont.mjs` los convierte en una fuente (`src/assets/glifos.ttf`, 11 KB), así que se ven igual en el juego, el Códice y los paneles, del color de cada ficha.
- **Selector de glifos en el editor del profesor:** por grupos, con el nombre al pasar el mouse y un punto en los que ya usa otra ficha. Una ficha nueva empieza con un glifo libre.
- **El glifo es de la entidad:** si «Cultura Paracas» está en un bloque y «paracas» en otro, llevan siempre el mismo glifo y color. Al escribir el nombre, la ficha lo toma sola; al cambiarlo en una, cambia en la otra. La partida también los iguala.
- Aviso en el bloque cuando dos entidades distintas comparten glifo.

### Cambiado
- Las 10 culturas de prueba dejan ■◆▲✚●◈★◉✿✦ por su glifo: Caral pirámide, Chavín felino, Paracas candelabro, Nazca colibrí, Mochica cangrejo, Lima serpiente, Tiahuanaco chakana, Wari gorro de cuatro puntas, Chimú luna, Inca piedra de doce ángulos. Ninguno es la reliquia de su cultura, para no regalar la respuesta de los Pedestales.
- Salas de acertijo, minijuegos de los jefes, hojas clave, índice e ilustraciones del Códice muestran los glifos nuevos.
- Las fichas ya guardadas con los signos viejos (también ☽⬢✧❖) pasan solas a un glifo de la librería: no hay que editar nada ni migrar la base.

### Eliminado
- Datos sin uso de las 4 culturas y los 4 sellos viejos (`codexData.ts`).

## [0.27.5] - 2026-12-18 — Jefe final, Forma 2: el Kuntur Solar

### Agregado
- **Transformación:** al bajar de 2400 tras el tercer umbral, el Amaru se parte en la lava y se alza el **Kuntur Solar**, el cóndor del Hanan Pacha (de 2400 a 0). Si superas el Reensamblaje, se transforma al instante y sigue vulnerable. Si lo fallas, el Amaru se rearma y se transforma cuando vuelves a bajarlo a 2400.
- **Caldera de magma:** 6 charcos de magma que queman al pisarlos (daño y unos segundos de quemadura). El dash no quema.
- **8 Nodos Térmicos:** pararse en uno protege del magma y ancla contra el viento. El dash sobre un nodo te lleva al nodo más cercano en la dirección en que apuntas, y ese nodo se enfría 3,2 s.
- Tramo 4 (2400 → 1200): Vientos Ígneos que empujan hacia el magma, embestidas rasantes telegrafiadas y abanicos de plumas.
- Tramo 5 (1200 → 600): tornados de fuego que cruzan la sala y embestidas dobles.
- Tramo 6 (600 → 0, Ocaso de Inti): en el centro, espirales de plumas y pausas para enfriarse («¡es tu momento!»), mientras caen bolas de fuego marcadas por toda la arena.
- Minijuego **Mareas de Magma con Vendaval** (1200, 15 s): 3 olas de fuego cruzan la sala en 4 carriles con glifos. Hay que quedarse en el carril de la cultura que se pide mientras el vendaval empuja de lado; los nodos anclan.
- Minijuego **Renacimiento de Inti** (600, 16 s): la supernova quema todo el suelo salvo un anillo dorado que gira. Hay que apagar los 4 orbes en el orden del tiempo, a golpes o con disparos; uno fuera de orden los enciende de nuevo.
- Fallar en la Forma 2 cura un 30 % de su vida (720), sin pasar el techo del umbral anterior.
- La barra del jefe, los avisos, la pantalla de victoria y la Hoja Única del Códice nombran al Kuntur.

### Cambiado
- Ya no queda la cabeza del Amaru expuesta tras el tercer umbral: ahora viene la transformación.
- El jefe final tiene 5 bloqueos: 80 %, 60 %, 40 %, 20 % y 10 %.

## [0.27.4] - 2026-12-18 — Jefe final, Forma 1: el Amaru de Piedra

### Agregado
- Nuevo jefe final del piso IV: **el Amaru de Piedra**, una serpiente gólem. El jefe final tiene ahora 6000 de vida; esta Forma 1 baja hasta 2400 (la Forma 2, el Kuntur Solar, llega en la 0.27.5).
  - La cabeza y la cola son indestructibles. Solo sus **3 segmentos** reciben daño (brillan en verde). Se puede golpear cualquiera, pero caen de a uno.
  - Entra y sale por **6 Paqarinas**: 4 en los costados y 2 al norte.
  - Tramo 1 (3 segmentos): se desliza en curvas lanzando rocas por los costados, y su cola golpea el suelo con una onda de agua en línea.
  - Tramo 2 (2 segmentos): más rápido. Se mete en una Paqarina y embiste en línea recta desde otra, dejando charcos de barro que frenan.
  - Tramo 3 (1 segmento): encadena embestidas desde los muros y hace brotar géiseres en cruz.
  - No se aturde. Superar una prueba lo deja vulnerable 3 s (daño x2,25). Fallar lo cura un 50 % sin pasar el techo del umbral anterior: el segmento caído vuelve.
- Minijuego **Derrumbe** (4800): caen rocas con glifos (su sombra avisa y hacen daño). Se agarran con [E] y se lanzan con [Clic]. Hay que lanzarle solo las que cumplen una condición doble (por ejemplo «de la COSTA O de nuestra era»). Una roca que no le da se parte y cae otra; el cuerpo del Amaru empuja las rocas del suelo.
- Minijuego **Emboscada en las Paqarinas** (3600): el Amaru se esconde y asoman 4 cabezas con glifos en 4 de las 6 Paqarinas. Hay que golpearlas en el orden del tiempo que se pide (del más antiguo o del más reciente); una fuera de orden dispara desde su hueco y reinicia la secuencia.
- Minijuego **Reensamblaje Hidráulico** (2400): el agua arrastra 3 piedras con reliquias hacia el centro. Hay que empujarlas a golpes o con disparos hasta el altar de la cultura de su reliquia (hay un altar de más); si una llega al centro, falla.
- Por ahora, tras el último minijuego la cabeza queda expuesta hasta el final de la pelea.

### Quitado
- El Amaru viejo y sus 5 sellos (Tótems, Cuadrantes, Orbes y pilares, Polaridad y Piedra), con su arena y sus pruebas.
- Los minijuegos viejos de los jefes de piso (4 Orbes y Cataclismo) y el jefe genérico que ya no usaba ningún piso.
- Sus textos en el Códice: la hoja «Sellos Arcanos y Guardianes», la guía de los bloqueos y la Hoja Única ahora explican las pruebas de los jefes nuevos.

## [0.27.3] - 2026-12-17 — El Inca de Obsidiana (y adiós a los jefes viejos)

### Agregado
- Cuarto minijefe: **El Inca de Obsidiana** (2160 de vida base), en la rotación de los pisos I a III.
  - Fase 1 (100–75 %): levanta muros de piedra inca que chocan contigo y paran sus balas (se rompen a golpes, y los ataques en área les pegan más fuerte); lanza abanicos pesados y marca zonas de caída de rocas.
  - Fase 2 (75–50 %): suma las Columnas de Fuego Telúrico, franjas que cruzan la sala, y arma laberintos de muros.
  - Fase 3 (50–25 %): desde el centro proyecta un Haz Solar que gira hacia ti mientras caen meteoritos.
  - Fase 4 (25–0 %): derriba los muros, los bordes se vuelven magma y encadena doble embestida con columnas de fuego.
- Minijuego **Óptica con Escombros** (75 %): el Inca se cubre en un extremo y dispara abanicos cada 2 s. Hay que romper solo el escombro que tapa el prisma correcto y girar a golpes los 2 espejos para que la luz lo cruce. Romper el escombro de la trampa falla.
- Minijuego **Láser de Barrido + Pilares** (50 %): desde el centro gira un haz que quema (con dash se cruza) y lanza anillos de balas lentas. Hay que golpear los 4 pilares del más antiguo al más reciente en 14 s; uno fuera de orden los enciende de nuevo. En el 25 % son dos haces opuestos.

### Quitado
- Los 3 jefes de piso de antes (Guardián del Cráneo, Arconte del Eclipse y Emperador de Obsidiana), con sus dibujos. Los pisos I a III rotan solo entre los 4 minijefes, sin repetir.
- Los nombres de esos jefes en los biomas, en el selector de pisos y en la hoja del Códice sobre los bloqueos.

## [0.27.2] - 2026-12-14 — Ai Apaec, el Decapitador

### Agregado
- Tercer minijefe: **Ai Apaec** (1840 de vida base), en la rotación de los pisos I a III. Pelea en dos posturas, cada una con su dibujo:
  - **Cangrejo:** sus tenazas paran los golpes de frente, pero gira despacio: hay que rodearlo. Lanza olas de marea que golpean y empujan; con dash se atraviesan. Los ataques en área no se bloquean.
  - **Guerrero:** se le puede pegar por todos lados. Persigue y corta en arco con el Tumi; si no alcanza, lanza un abanico.
- Fases: alterna posturas (100–75 %); suma el Barrido de Tenazas de 180° (75–50 %); orbes que giran a su alrededor y doble embestida (50–25 %); frenesí casi sin pausas (25–0 %).
- Minijuego **Órbita Escudo** (50 % y 25 %): 4 orbes giran alrededor del jefe mientras sigue atacando; hay que golpear solo el correcto. En el 25 %, golpear al jefe invierte el giro.
- En el 75 % usa la Lluvia de Esferas con Empuje.

### Cambiado
- La Lluvia de Esferas es ahora un módulo aparte (simulación y vista), porque la usan dos jefes.

## [0.27.1] - 2026-12-12 — La Tejedora de Paracas

### Agregado
- Segundo minijefe: **La Tejedora de Paracas** (1520 de vida base), en la rotación de los pisos I a III.
  - Fase 1 (100–75 %): flota arriba, dispara agujas rápidas y tiende hilos que frenan al pisarlos.
  - Fase 2 (75–50 %): Red Geométrica, triángulos o cruces de hilos que además cortan.
  - Fase 3 (50–25 %): Oleadas de Telar, cortinas de agujas de lado a lado con un hueco.
  - Fase 4 (25–0 %): los bordes de la arena se cubren de hilos que dañan y dispara en espiral lenta.
- Los golpes, las balas, las bombas y los ataques en área cortan los hilos del suelo.
- Minijuego **Lluvia de Esferas con Empuje** (75 %): 6 esferas en 2 oleadas con viento en contra; se rompen en el aire solo las que cumplen el criterio.
- Minijuego **Mareas de Carriles** (50 % y 25 %): 3 cortinas cruzan la arena; hay que estar en el carril correcto y cruzarlas con dash. Cruzar caminando solo hace un rasguño. En cooperativo basta con que uno cruce bien. En el 25 % van más rápido y con agujas dirigidas.

### Cambiado
- El aviso de victoria dice «HA CAÍDO» (antes «DERROTADO», que no concordaba con la Tejedora).
- Depuración: «Sala del jefe» cambia al jefe siguiente aunque ya estés en la sala.

## [0.27.0] — alpha 0.27.0 — 2026-12-10

Etapa 6, fase 1: reglas comunes de los minijefes, rotación de jefes y el primero de los 4 minijefes nuevos, **el Degollador de Chavín**.

### Añadido
- **Reglas comunes de los minijefes** (`BALANCE.miniBoss`):
  - **vida:** la base del jefe × 1,05 por piso (piso I ×1,00, II ×1,05, III ×1,10), y en cooperativo un 10 % más por cada jugador de más;
  - **umbrales** al 75 %, 50 % y 25 %, en pleno combate: el jefe no se va arriba y sigue atacando mientras se resuelve el minijuego;
  - **acierto:** el escudo estalla, se limpian sus balas y el jefe queda vulnerable **3 s** con daño ×2,25;
  - **fallo** (golpe equivocado o tiempo agotado): ataque de castigo (una onda grande alrededor del jefe y un anillo de balas), y el jefe se cura un **30 %**, sin pasar del techo del umbral anterior.
- **Íconos de los minijuegos:** salen de las fichas activas (las de la clase o las de prueba). Si no alcanzan, se completan con las de repaso y después con las de prueba. La cultura del jefe aparece entre ellos el **75 %** de las veces.
- **El Degollador de Chavín** (1200 de vida base; arte nuevo: felino de piedra con colmillos y serpientes en la cabeza):
  - **fase 1:** acecha a media distancia, lanza abanicos de 3 huesos y hace una embestida telegrafiada;
  - **fase 2:** suma el **Salto de Emboscada**: desaparece 1 s (no se le puede pegar), la marca de caída sigue al jugador y cae con una onda corta;
  - **fase 3:** se encienden las **Cabezas Clavas** de las paredes: en cada pared brilla una cabeza y dispara un chorro horizontal;
  - **fase 4:** encadena salto y embestida sin descanso.
- **Minijuegos del Degollador:**
  - **75 %, Torretas Alternas:** 4 cabezas (2 por pared) con un glifo cada una. Hay que destruir (3 golpes cada una) **solo** las de culturas que cumplen el criterio (Costa/Sierra, Norte/Sur, a.C./d.C.). Cada 2,5 s, en cada pared dispara 1 de sus 2 cabezas, al azar, y antes se ilumina. Romper una que no va falla el minijuego.
  - **50 %, Pilares de Emboscada:** 3 o 4 pilares de periodos distintos. El jefe telegrafía y embiste al jugador; hay que pararse delante del pilar y esquivar, para que lo derribe en orden **del más antiguo al más reciente**. Uno fuera de orden levanta todos de nuevo.
  - **25 %, Pilares con saltos:** lo mismo, con saltos de emboscada entre las embestidas.
- **Depuración:** botón **«💀 Sala del jefe»**. Cada clic lleva a la sala del jefe con el siguiente de la rotación (empieza por los nuevos).

### Cambiado
- **Rotación de jefes:** los pisos I a III ya no tienen un jefe fijo. Rotan sin repetir en la misma partida (el orden sale de la semilla). Hasta la 0.27.3 conviven el Degollador y los 3 jefes de antes; el piso IV sigue con el jefe final.
- La curación por fallo de **todos** los jefes ya no pasa del techo del umbral anterior.

### Pruebas
- `src/__tests__/miniBoss.test.ts` (10 pruebas):
  - vida por piso y por jugador;
  - rotación sin repetir;
  - techo de la curación;
  - Torretas: entre 1 y 3 válidas, y romper la equivocada falla;
  - la cultura sale cerca del 75 % de las veces;
  - Pilares en orden y reinicio;
  - fichas del profesor;
  - en la simulación: sigue atacando escudado, queda vulnerable 3 s, el tiempo agotado cura hasta el techo, y la embestida derriba el pilar que toca.
- En el navegador: el Degollador en la sala del jefe, las Torretas al 75 %, los Pilares con las Cabezas Clavas al 50 % y el salto al 25 %.
- Bots: `classBot` (pistolero) y `puzzleBot`, con 0 errores.

---

## [0.26.4] — alpha 0.26.4 — 2026-12-10

El Códice ya no crece fuera de la pantalla: el libro tiene un alto fijo, y una hoja que no cabe en una página sigue en la siguiente.

### Cambiado
- **Hojas repartidas en varias páginas** (`src/ui/codexPaginate.ts`):
  - la hoja se mide en una caja invisible del mismo tamaño que la página, y lo que no cabe pasa a la página siguiente;
  - las tablas se parten por filas y repiten su fila de encabezado (por ejemplo, la Línea del Tiempo);
  - los recuadros y las listas se parten por elemento (por ejemplo, el Mapa de Regiones y Eras);
  - un título nunca queda solo al pie de una página;
  - la página que sigue empieza con «↪ Continúa: <título>».
- **Alto del libro:** fijo, `min(640px, 84vh)`. Al cambiar el tamaño de la ventana, las hojas se vuelven a repartir. En pantallas angostas (una sola columna) se mantiene el desplazamiento de antes.
- **El índice** también se reparte si no cabe. Sus botones siguen llevando a la doble página correcta de cada sección.
- Cada sección sigue empezando en una doble página nueva.
- Una hoja repartida cuenta como leída al verse cualquiera de sus páginas.
- Si una imagen no había cargado cuando se midió la hoja, se vuelve a repartir al cargar.
- El libro se arma al abrirlo, no al cargar el juego. Así las pruebas sin navegador no tocan la página, y «abrir el Códice en la hoja X» (el aviso del Pilar) busca esa hoja ya repartida.

### Pruebas
- En el navegador, recorriendo todas las dobles páginas con todas las hojas del Códice, a 800×600 y a 1280×880: ninguna página se desborda. La Línea del Tiempo, el Mapa de Regiones y Eras y las Reliquias siguen en la página de al lado, y los botones del índice llevan a su sección.

---

## [0.26.3] — alpha 0.26.3 — 2026-12-10

Ajustes antes de la etapa 6. El invitado ya no retoma nada al recargar, y cada pantalla del menú tiene cómo volver.

### Cambiado
- **El invitado empieza de cero:**
  - si recarga la página o vuelve a entrar, sale de su sala y de su partida, y no vuelve a ellas;
  - antes, si recargaba antes de 30 segundos, volvía a la misma sala o partida;
  - en el cooperativo, los demás siguen jugando sin él;
  - si solo se le corta la conexión sin recargar, sí vuelve a su partida, como antes;
  - el cliente avisa la primera presentación de cada carga de la página (`hello` con `fresh`), y el servidor solo la aplica a invitados. El alumno sigue retomando su partida al recargar.
- El texto de «Sin clase» en la entrada ahora dice que no se guarda nada y que, al salir o recargar, se empieza de cero.

### Agregado
- **«← Volver al inicio»** en la pantalla de crear partida o unirse con código, y en la de «sin conexión». El invitado vuelve a la pantalla de entrada; el alumno, tras confirmar, cierra su sesión.
- **«🚪 Salir de la partida»** en la etiqueta de arriba a la derecha, solo durante una partida y con confirmación. El alumno vuelve a la sala y el invitado a la pantalla de entrada.

### Pruebas
- `gameServer.test.mjs`:
  - el invitado que recarga en plena partida cooperativa sale de la sala y de la partida, y el otro sigue jugando como anfitrión;
  - sin `fresh` (se cortó la red), el invitado vuelve a su partida.
- En el navegador, como invitado:
  - el botón de volver en la pantalla del código;
  - recargar en plena partida lleva a la entrada y luego a una sala vacía;
  - «Salir de la partida» no deja salas ni partidas en el servidor.

---

## [0.26.2] — alpha 0.26.2 — 2026-12-10

Arreglo del despliegue. Desde la 0.26.0, la imagen del servidor no compilaba: el `Dockerfile` copia `tools/createAdmin.mjs`, pero `.dockerignore` excluía toda la carpeta `tools`. Por eso Oracle seguía en la 0.25.3, sin el panel del admin. El juego no cambia.

### Corregido
- `.dockerignore` deja entrar solo `tools/createAdmin.mjs`. El resto de `tools` (bots y pruebas de carga) sigue fuera de la imagen.

---

## [0.26.1] — alpha 0.26.1 — 2026-12-10

Segunda y última fase del **panel del admin** (`/admin`), con la que termina la etapa 5: monitor del servidor (Oracle), interruptores de mantenimiento, depuración en horario escolar y backup manual, y registro de auditoría. Cambia la base de datos: 2 tablas nuevas (`app_settings` y `audit_log`) con sus índices; todo se crea solo al arrancar.

### Agregado
- **Pestaña «Servidor» (monitor de Oracle):**
  - ping a PostgreSQL (`SELECT 1`), salas activas, partidas en curso, jugadores conectados, costo por tick y ping de los jugadores;
  - núcleos y carga de CPU (`os.loadavg()`), RAM del proceso Node y del sistema (con barra de uso), tiempo encendido y versión de `package.json`;
  - se actualiza sola cada 6 segundos mientras la pestaña está abierta.
- **Pestaña «Configuración» (`app_settings`, con caché corto en memoria):**
  - **modo mantenimiento:** bloquea salas y partidas nuevas en el servidor de partidas con el mensaje que escriba el admin; las partidas en curso terminan con normalidad;
  - **depuración en horario escolar:** ajuste en la base entre encendida, apagada o **apagada en horario escolar** (por defecto, lunes a viernes de 07:30 a 15:30, hora de Lima `America/Lima`). El horario se puede editar y aplica al instante sin reiniciar;
  - **backup manual de la base de datos:** exporta todas las tablas desde Node como archivo `.json` descargable en streaming (con cursores SQL dentro de una transacción `REPEATABLE READ READ ONLY` y control de contrapresión), sin agregar `pg_dump` al contenedor ni detener partidas.
- **Registro de auditoría (`audit_log`) y pestaña «Auditoría»:**
  - registra fichas (crear, publicar, borrar, aprobar y devolver), bloques (crear, borrar y cambios por grado), profesores (invitar, suspender, reactivar y reiniciar contraseña), transferencias de clases, cambios de configuración (mantenimiento, depuración y horario) y cada backup descargado;
  - helper `audit(actor, action, target, details)` que escribe dentro de la misma transacción (con `SAVEPOINT`) y nunca rompe la acción principal si falla;
  - lista paginada en `/admin`, la más reciente primero, con filtros por tipo de acción y por profesor.

### Seguridad
- `GAME_DEBUG=1` sigue siendo el interruptor maestro: sin él, nunca hay depuración aunque el ajuste de la base esté encendido.
- El backup manual solo lo puede descargar un admin, permite una sola transmisión a la vez y tiene límite de frecuencia (1 por minuto).
- `audit_log` limpia `details` para no guardar nunca contraseñas, hashes, PIN, tokens, cookies ni el texto completo de las fichas; solo ids, nombres y lo que cambió.

### Cambiado
- `server/game/gameServer.mjs` comprueba en vivo el modo mantenimiento (al crear sala, unirse o empezar partida) y el permiso de depuración en cada conexión y en cada orden `MSG.debug`.
- `src/net/lobby.ts` suma el código `MAINTENANCE` para mostrar en el lobby el mensaje del admin.

### Pruebas
- `server/__tests__/admin.test.mjs`: horario escolar en `America/Lima`, interruptor maestro `GAME_DEBUG`, limpieza de secretos y recuperación con `SAVEPOINT` en `audit()`, orden y límite del backup, y mantenimiento / depuración en vivo en `gameServer`.
- Prueba de punta a punta contra la base temporal local: sesiones y permisos (`401` a profesores y anónimos en `/api/admin/*`), monitor del servidor, mantenimiento con partida en curso, cambio de depuración y horario sin reiniciar, backup en streaming + límite `429`, y las 17 acciones en `audit_log`.
- Bots contra el servidor local (`classBot.mjs 20 guerrero` y `puzzleBot.mjs` con los 9 formatos), con 0 errores, y revisión en el navegador de las pestañas «Servidor», «Configuración» y «Auditoría».

---

## [0.26.0] — alpha 0.26.0 — 2026-12-10

Primera fase del **panel del admin** (`/admin`), para el equipo del juego, con acceso desde fuera del colegio. Incluye la revisión de fichas, la visibilidad de bloques por grado y la gestión de profesores y clases. Cambia la base de datos: 1 tabla nueva de admins, 1 de grados apagados y columnas nuevas; todo se crea solo al arrancar. Las sesiones abiertas de los profesores siguen valiendo.

### Agregado
- **Rol admin:**
  - inicio de sesión aparte en `/admin`, con su propia cookie y sesiones de 12 horas;
  - no hay registro web: la cuenta se crea en la máquina con `tools/createAdmin.mjs`, que imprime una contraseña temporal (ver `deploy/oracle/GUIA.md`, sección 9b).
- **Cola de revisión de fichas:**
  - desde que existe un admin, publicar una ficha la deja **«En revisión»**, y no entra al juego hasta que se aprueba;
  - el admin la ve con su vista previa del Códice, fecha, orden, región, zona, era y etiquetas;
  - puede **aprobarla** (entra al juego) o **devolverla** con una nota obligatoria. Devuelta, la ficha vuelve a borrador y el profesor ve la nota en la tabla y en el formulario;
  - volver a publicar una ficha aprobada **sin cambios** la deja aprobada; con cambios, vuelve a revisión;
  - sin ningún admin, publicar aprueba directo, como antes.
- **Grado de la clase:** el profesor lo elige en la cabecera de la clase (1.º a 6.º de Primaria, 1.º a 5.º de Secundaria).
- **Visibilidad por grado:**
  - el admin enciende o apaga cada bloque para cada grado. Un grado apagado no recibe ese bloque en el juego, aunque el profesor lo active;
  - las clases sin grado lo reciben siempre;
  - se resaltan los grados que tienen una clase usando el bloque.
- **Profesores:**
  - **invitar**: crea la cuenta con una contraseña temporal que se muestra una vez, y el profesor tiene que cambiarla al entrar;
  - **suspender o reactivar**: suspender cierra sus sesiones abiertas y no le deja entrar; sus alumnos siguen jugando;
  - **reiniciar la contraseña**: da una temporal nueva y cierra sus sesiones;
  - la lista muestra clases, alumnos, último ingreso y estado.
- **Transferir una clase** completa a otro profesor:
  - los alumnos, partidas, respuestas y progreso siguen con la clase;
  - los bloques del Códice que solo usa esa clase pasan al nuevo profesor;
  - los que el anterior también usa en otras clases se copian con sus fichas, y la clase queda con la copia.
- **Cambiar la contraseña** desde el panel del profesor (obligatorio tras una invitación o un reinicio). Cierra las demás sesiones de esa cuenta.

### Seguridad
- La sesión del profesor se comprueba contra la base en cada pedido. Una cuenta suspendida, o con la contraseña reiniciada (otra «generación» de sesión), deja de entrar al momento.
- El inicio de sesión del admin tiene su propio límite de intentos, más estricto, y gasta el mismo tiempo si el correo no existe.

### Cambiado
- La vista previa de la ficha pasa a `src/teacher/codexPreview.ts` y la usan los dos paneles.
- El `Dockerfile` copia `admin.html` y la herramienta para crear el admin.

### Pruebas
- `server/__tests__/admin.test.mjs`: grados iguales en el servidor y el navegador, la contraseña temporal y la generación de la sesión.
- Prueba de punta a punta contra la base temporal local, 40 pasos:
  - sesiones y permisos;
  - publicar, devolver con nota, aprobar y volver a publicar;
  - grados, incluido que un grado apagado deja al alumno sin ese bloque;
  - invitar, cambiar la contraseña, suspender, reactivar y reiniciar;
  - transferir moviendo o copiando los bloques.
- En el navegador: la cola de revisión con su vista previa, la tabla de grados, una invitación y el cambio obligatorio de contraseña.

---

## [0.25.3] — alpha 0.25.3 — 2026-12-10

Cuarta y última fase del **panel del profesor**: **el juego usa el contenido de la clase**. Cuando un alumno juega con su clase, las salas de acertijo y las hojas clave del Códice salen de las fichas que publicó su profesor en los bloques activos. Los invitados siguen con las 10 culturas de prueba. Cambian la base de datos (2 columnas nuevas, se crean solas) y la partida (el contenido viaja en la foto del servidor): el navegador abierto con la versión anterior tendrá que recargar.

### Agregado
- **El servidor arma la partida con el contenido de la clase:**
  - al empezar, lee las fichas publicadas de los bloques activos de la clase del anfitrión (`studentContent`);
  - en el cooperativo, todo el grupo juega con el contenido de la clase del anfitrión.
- **Salas de acertijo con las fichas de la clase:**
  - el piso solo sortea los formatos que permiten los bloques activos; ninguno marcado = todos;
  - si las fichas no alcanzan, primero baja de nodos y luego **rellena con fichas de repaso**: las de bloques que estuvieron activos antes en esa clase;
  - sin repaso, cambia al **formato básico de 3 elementos**;
  - con menos de 3 fichas, ese básico sale con las culturas de prueba. Nunca sale una sala rota.
- **El Muro del Cronista usa la frase del profesor** si tiene de 3 a 5 huecos. Las tablillas de más salen de las otras fichas, y la pista es la pista poética. Sin frase válida, usa la plantilla de siempre.
- **Códice del alumno:**
  - las hojas clave (Línea del Tiempo, Regiones y Eras, Reliquias) listan las fichas de la clase, las de esta semana y las de repaso;
  - sección nueva **«Fichas de la clase»** con la hoja que escribió el profesor para cada ficha: resumen, texto, reliquia, hito, pista y etiquetas. Está siempre a mano y no hay que buscarla en cofres.
- **Historial de bloques:** desactivar un bloque ya no lo borra de la clase. Queda como historial y el juego lo usa de repaso (columnas `active` y `activated_at` en `class_blocks`).
- **Panel:** la matriz de dominio mide las fichas de los bloques activos de la clase. Sin contenido, mide las 10 culturas de prueba.

### Seguridad
- Todo texto del profesor que llega a una hoja del Códice se escapa, y el color de la ficha se valida. Las notas de los pilares ya usaban texto plano.
- Las fichas se vuelven a validar al empezar la partida (glifo de la lista, topes, región, zona y era válidas).

### Pruebas
- `classContentGame.test.ts`:
  - validación de lo que llega de la base;
  - los 9 formatos arman sus salas solo con fichas de la clase;
  - el repaso, el básico de 3 y el último recurso;
  - los formatos permitidos;
  - el mapa de un invitado no cambia;
  - el Muro con la frase y la pista del profesor;
  - el escapado de las hojas clave;
  - el contenido viaja del servidor al navegador una sola vez.
- Prueba real con la base temporal local: un alumno con 7 fichas publicadas recibió Nazca, Intihuatana y Muro armados con ellas, y el Códice mostró sus hojas clave y la sección «Fichas de la clase».

---

## [0.25.2] — alpha 0.25.2 — 2026-12-10

Tercera fase del **panel del profesor**: el **editor de contenido**. La pestaña «Preguntas» cambia de uso: ahora es «Contenido», donde el profesor carga sus bloques y fichas del Códice. El juego todavía no las usa: eso llega en la 0.25.3. Cambia la base de datos (3 tablas nuevas, se crean solas al arrancar).

### Agregado
- **Tablas nuevas:**
  - `codex_blocks`: los bloques del profesor (nombre, descripción, formatos permitidos);
  - `codex_entities`: las fichas de cada bloque;
  - `class_blocks`: qué bloques están activos en cada clase, en orden.
- **Rutas del profesor** (cada una comprueba que el bloque, la ficha o la clase sea suya):
  - `GET /api/teacher/content`: sus bloques con sus fichas, y los activos de una clase;
  - crear, cambiar y borrar bloques y fichas, y mover una ficha arriba o abajo;
  - `PUT /api/teacher/classes/:id/blocks`: los bloques activos de la clase.
- **`server/content.mjs`** limpia lo que llega del panel: nombre y glifo obligatorios, recorta textos, limpia etiquetas (MAYÚSCULAS sin tildes) y pone topes: 40 fichas por bloque y 60 bloques por profesor.
- **Pestaña «Contenido»:**
  - Los bloques son del profesor y sirven para todas sus clases. En cada clase se marca cuáles están activos; la pestaña dice cuántos.
  - En cada bloque se eligen los **formatos de sala permitidos** (ninguno marcado = todos).
  - **Aviso de mínimo:** avisa si hay menos de 7 fichas publicadas, menos de 2 etiquetas compartidas por 3 fichas o más, menos de 3 periodos distintos, o fichas en borrador. Deja publicar igual.
- **Ficha** (editor con vista previa en vivo de la página del Códice):
  - nombre y nombre corto;
  - glifo: los 10 de prueba más 12 de un juego base (la librería llega en la etapa 7), y su color;
  - orden, periodo, año (negativo = a.C.) y su texto, que se arma solo;
  - etiquetas: región, zona, era y etiquetas libres;
  - vínculos: reliquia u obra con su ícono, e hito;
  - textos: resumen, texto del Códice, pista poética y frase del Muro del Cronista, con las palabras escondidas entre llaves («La cultura {Moche} modeló el {Huaco retrato}»).
  - Avisos de la ficha: el Muro con llaves sin cerrar es un error y no deja publicar. Sin huecos, sin texto, sin año o sin región son avisos.
- **Estado de cada ficha:** borrador → en revisión → aprobada. Hasta que exista el admin (etapa 5), «Publicar» la aprueba directo.
- `src/data/codexContent.ts`: los glifos, los topes, los avisos y la conversión de una ficha del profesor a ficha del juego (para la 0.25.3).

### Cambiado
- Se quita el editor de preguntas del panel. El juego ya no las usa desde la 0.22. Sus tablas y rutas siguen en el servidor, sin uso.

### Pruebas
- `server/__tests__/content.test.mjs`: los glifos, topes y formatos son los mismos en el servidor y en el juego, y se prueba la limpieza de bloques, fichas y etiquetas.
- `codexContent.test.ts`: aviso de mínimo, etiquetas compartidas, periodos, avisos de la ficha y la conversión a ficha del juego.
- Prueba real en el panel con la base temporal local:
  - un bloque con una ficha publicada y otra en borrador; publicar con el Muro roto queda bloqueado;
  - mover fichas y activar el bloque en la clase;
  - un segundo profesor no ve, no cambia y no activa el bloque del primero.

---

## [0.25.1] — alpha 0.25.1 — 2026-12-10

Segunda fase del **panel del profesor**: el panel ya muestra lo que mide la telemetría de la 0.25.0. Mide desarrollo y uso, no notas. El juego no cambia.

### Agregado
- **Ruta `GET /api/teacher/classes/:id/kpis`:** los eventos de la clase de los últimos 120 días (hasta 50 000), solo para el profesor dueño de la clase. El panel los resume en el navegador, donde están las fichas y las hojas del Códice.
- **Pestaña «Resumen»** (la primera al entrar; reemplaza a «Estadísticas»):
  - alumnos activos (últimos 7 días), tiempo jugado promedio, % de salas resueltas sin errores, % de sellos de jefe superados y % de alumnos que leen el Códice;
  - **semáforo** de formatos y de fichas, de más errores a menos: 🟢 desde 70 % sin errores, 🔴 por debajo de 40 %, ⚪ con menos de 3 salas;
  - **alertas**:
    - 💤 inactivo: X días sin jugar (7 por defecto; el profesor lo cambia ahí mismo) o nunca jugó;
    - ⚡ impulsivo: 6 o más errores en al menos 3 salas y ninguna lectura del Códice;
    - 🛡️ bloqueado en combate: resuelve al menos 60 % de las salas sin errores, pero cayó 2 o más veces contra el mismo jefe.
  - La pestaña muestra cuántas alertas hay.
- **Pestaña «Matriz de dominio»:** alumnos × las 10 fichas del Códice, en 4 colores:
  - gris: no encontrada;
  - ámbar: recogida (hoja o sala) pero no leída;
  - azul: leída, pero pendiente o fallada;
  - verde: resuelta en una sala sin errores.
  - Una doble página cuenta como leída desde 2 s. Las hojas de cronología, regiones y reliquias tratan todas las fichas.
- **Ficha del alumno** (botón «Ver», o su nombre en las alertas y la matriz):
  - perfil: 🔎 investigador (lee y acierta), ⚡ impulsivo (prueba sin leer) o ⚖️ equilibrado;
  - clase favorita (la de más tiempo jugado), tiempo, salas, sellos y lecturas;
  - sus fichas en los 4 colores, sus caídas contra cada jefe y el historial de partidas (clase, tiempo, piso, resultado y compañeros).
- **Reporte de KPIs (Excel):** una fila por alumno con tiempo, partidas, clase favorita, salas, sellos, lecturas, hojas, caídas, perfil y fichas resueltas. Sin notas.

### Cambiado
- **Alumnos:** las columnas «Respondidas» y «Aciertos» pasan a «Tiempo», «Salas sin errores» y «Perfil».
- **Se quita** lo que medía preguntas que ya no existen: «% de aciertos», «preguntas más falladas», los aciertos por tema de la ficha y las columnas por tema del Excel.
- Una caída contra un jefe se atribuye al jefe de esa partida y ese piso aunque llegue antes que su sello.

### Pruebas
- `teacherKpis.test.ts`: hojas → fichas, los 4 colores de la matriz, el resumen, el semáforo, las 3 alertas (con el margen de días), la ficha y el reporte sin notas.
- Prueba real en el panel con una base de datos temporal local y 4 alumnos de prueba: resumen, 3 alertas, matriz y ficha.

---

## [0.25.0] — alpha 0.25.0 — 2026-12-10

Primera fase del **panel del profesor** (rama `panel-0.25`): la **telemetría del aula**. Ahora el juego manda al servidor lo que el panel va a medir (desarrollo y uso, no notas). Cambian la base de datos (tabla nueva, se crea sola al arrancar), la API (`POST /api/events`) y dos eventos de la partida (`playerHit.cause`, `bossSeal`): el navegador abierto con la versión anterior tendrá que recargar.

### Agregado
- **Tabla `game_events`:**
  - Columnas: alumno, run, tipo, datos (JSONB) y fecha.
  - Índices por alumno y fecha, por tipo y fecha, y por run.
- **`POST /api/events`:**
  - Recibe hasta 30 eventos por petición y los guarda en una sola consulta, unidos a la run del alumno.
  - Solo alumnos: los invitados no guardan nada.
  - `server/telemetry.mjs` limpia cada evento: deja solo los campos de su tipo, recorta textos y listas, y pone tope a los números.
- **Los 6 eventos del plan:**

  | Evento | Datos |
  |---|---|
  | `acertijo` (sala resuelta) | formato, fichas de la sala, errores, distractores, si se rellenó, calidad del cofre, piso y si lo abrió él |
  | `codice` (cerrar el Códice) | tiempo abierto y tiempo en cada doble página (con sus hojas) |
  | `hoja` (hoja recogida) | cuál, de dónde (cofre, atril, santuario), piso y si la tomó él |
  | `sello` (sello de jefe) | jefe, número de sello de cuántos, % del umbral, minijuego, superado o fallado y piso |
  | `muerte` (caer) | piso, sala, nivel y causa: `jefe`, `sello` (castigo o presión del minijuego), `enemigo` o `trampa` |
  | `partida` | clase, tiempo jugado, piso máximo, resultado (`victoria`, `derrota` o `salida`) y compañeros del cooperativo |

- **Cooperativo:** cada alumno manda lo suyo desde su navegador.
  - Los acertijos, las hojas y los sellos son del grupo: todos los registran, y `self` dice quién lo hizo.
  - La muerte, el Códice y la partida son de cada uno.
- **Simulación:**
  - Cada golpe al jugador dice de dónde vino (`playerHit.cause`).
  - El jefe avisa cuando termina cada sello (`bossSeal`), superado o fallado, también si se acabó el tiempo.
- Los eventos salen en lote cada 3 s. Al cambiar de pestaña también salen, y al cerrar la página salen con `sendBeacon`. Irse a media partida la cierra como «salida», con lo que quedaba del Códice abierto.

### Pruebas
- `server/__tests__/telemetry.test.mjs`: campos permitidos y recortes, causas y resultados válidos, tiempos del Códice, tipos desconocidos y el tope de 30.
- `classroomTelemetry.test.ts`: la causa de cada tipo de golpe.
- `simBoss.test.ts`: `bossSeal` al superar el sello (sello 1, umbral 75 %) y al acabarse el tiempo (fallado).
- Prueba real con una base de datos temporal local: se guardaron el Códice, la muerte por enemigo y la partida «salida», todos unidos a la run de la alumna.

---

## [0.24.3] — alpha 0.24.3 — 2026-12-10

Última fase del **rework del pistolero** (rama `pistolero-0.24`): el **Tier III nuevo**, que reemplaza al de la 0.20.0. Cambian los datos del juego (`src/data/`) y el estado que viaja por la red (el pistolero suma `fullCharges`, y sus balas cambian `seek` por el campo opcional `markDamage`): el navegador abierto con la versión anterior tendrá que recargar.

### Quitado
- El Tier III de la 0.20.0: **Full Shot perforante**, **Fanning con rebote cazador** y **doble moneda**.

### Agregado (Tier III)
- **[Q] Full Shot · Sobrecarga:**
  - Con la **carga completa** quedan **3 balas cargadas** (cada una con 2 explosiones) para los próximos disparos del revólver. Cada disparo gasta 1 bala del tambor.
  - La ranura Q muestra 💥×2 (3), y Q espera 1 s después de la última bala cargada.
  - Si usas el **Fanning** con esas balas cargadas, el abanico **las gasta todas**. Cada una de sus balas deja una **marca** en cada enemigo que toca (o atraviesa), y la marca se incrusta y explota a los 0,2 s (1 explosión, también contra el jefe).
  - Una carga simple (un toque) sigue esperando al revólver y no se gasta en el Fanning.
- **[R] Fanning · Sobrecarga:**
  - **Alcance ×3** del normal (900 px en vez de 600).
  - **Balas perforantes:** atraviesan enemigos (un golpe por enemigo) y siguen rebotando hasta gastar su alcance.
- **[F] Coin Shot · Cadena:**
  - Vuelve a ser **una sola moneda** por lanzamiento.
  - Al partirse, sus **2 mitades** buscan primero **otras monedas** (cada una a una distinta, sin repetir la que ya busca otra mitad) y después enemigos.
  - En cada salto el **multiplicador se acumula**: el de la moneda nueva × 1,25, sobre el daño que ya traía la mitad.
  - Las mitades también heredan la perforación y las marcas del Fanning.

### Cambiado
- Textos de Tier III del catálogo (Full Shot, Fanning y Coin Shot). El Dead Eye sigue sin Tier III.
- `tools/classBot.mjs` anota las 3 cargas, las balas perforantes y las marcas.

### Pruebas
- Se reescribió `gunslingerTier3.test.ts`:
  - 3 balas cargadas ×2 y el enfriamiento después de la última.
  - Un toque deja una sola bala cargada.
  - El Fanning gasta las cargas y lleva las marcas, y una carga simple no se gasta en él.
  - Alcance ×3 y perforación del Fanning.
  - La bala perforante golpea a los 3 enemigos en fila, una vez cada uno.
  - Las marcas explotan a los 0,2 s.
  - La cadena de monedas: dos mitades a monedas distintas y multiplicador acumulado.
  - Los textos nuevos.
- Se ajustó la prueba del salto de moneda en moneda al multiplicador acumulado.

---

## [0.24.2] — alpha 0.24.2 — 2026-12-10

Tercera fase del **rework del pistolero** (rama `pistolero-0.24`): **monedas** y **Dead Eye**. Cambian los datos del juego (`src/data/`) y el estado que viaja por la red (se quita la racha de monedas; las balas suman el campo opcional `halfOf`): el navegador abierto con la versión anterior tendrá que recargar.

### Cambiado
- **[F] Coin Shot:**
  - La **moneda** es un blanco: se le dispara y se activa **una sola vez**.
  - Sus dos **mitades** son proyectiles y no se les puede disparar.
  - **Las mitades heredan la bala que partió la moneda:**
    - Una bala normal da mitades normales, que siguen dando maná al acertar.
    - Una bala del **Fanning** da mitades que **rebotan** en muros y rocas, como el abanico.
    - Una bala del **Full Shot** da mitades que **se incrustan y explotan**, con su carga de 1 o 2 explosiones y el multiplicador de la moneda.
  - El Full Shot ya no hace explotar la moneda en el acto: la parte, como cualquier bala. Sus explosiones siguen haciendo explotar las monedas que alcanzan.
  - El salto de una mitad a otra moneda (+25 %) queda **solo para el Tier III** (doble moneda) hasta que llegue el Tier III nuevo en la 0.24.3.
- **[X] Dead Eye:**
  - **Cuenta todos los multiplicadores.** Del objetivo: vulnerable, atado del curandero y fase vulnerable del jefe. Del jugador: lo que sus objetos y bendiciones suman a su daño.
  - El número que flota es el daño que hace de verdad.
  - **Sin tope contra jefes:** se quitó el límite del 20 % de su vida máxima por tiro. Lo frena su umbral, como a cualquier daño.
  - **Se quitó la racha de monedas:** cada tiro gasta siempre 2 balas y ya no hay tiro gratis. Se quitó también el indicador ●●○ de la ranura X.
- Textos del catálogo actualizados (Coin Shot, su Tier III y Dead Eye).

### Pruebas
- Pruebas nuevas:
  - La moneda se activa una sola vez y no salta sin el Tier III.
  - Las mitades heredan el Full Shot (se incrustan y explotan) y el Fanning (rebotan).
  - El Dead Eye cuenta el estado vulnerable y los objetos del jugador.
  - Con 3 balas dispara un solo tiro.
  - Reglas puras: plan sin tope contra jefes y `damageMultOf`.
  - Réplica: `halfOf` viaja por la red.
- Se quitaron las pruebas de la racha.
- `tools/classBot.mjs` anota las mitades que heredan el Fanning o el Full Shot, en lugar de la racha.

---

## [0.24.1] — alpha 0.24.1 — 2026-12-10

Segunda fase del **rework del pistolero** (rama `pistolero-0.24`): **Full Shot imbuidor** y **Fanning base**. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Cambiado
- **[Q] Full Shot, ahora imbuidor:**
  - Q ya no dispara: **carga la próxima bala**. Un toque la carga para 1 explosión; mantenerla 0,9 s la carga dos veces (2 explosiones). El maná se gasta al soltar.
  - **El próximo disparo del revólver sale como Full Shot** y gasta 1 bala, como cualquier tiro.
  - La bala **se incrusta** en lo que toca (enemigo, muro, roca o el final de su alcance) y **explota a los 0,2 s**. Si se clavó en un enemigo, explota donde esté él. Con 2 cargas, la segunda explosión llega 0,23 s después.
  - **Empuje reducido:** 150 en vez de 300.
  - Con una bala cargada, Q no hace nada. Después del tiro, Q espera **1 s** (antes 0,9 s).
  - Las monedas siguen explotando al instante con su multiplicador.
  - Se ve un brillo naranja en la boca del revólver (amarillo con 2 cargas), y la ranura Q muestra 💥 o 💥×2.
- **[R] Fanning:**
  - **Alcance ×2:** cada bala llega a 600 px (antes 300).
  - **Rebote sin límite** en muros, rocas y bordes, hasta gastar el alcance o chocar con un enemigo (antes 2 rebotes).
  - Las monedas siguen sin gastar rebote.
- Textos del catálogo de las dos habilidades actualizados.

### Pruebas
- Pruebas nuevas: la carga de 1 y 2 explosiones, que Q no dispara ni gasta bala, que el tiro siguiente sale como Full Shot, y que la bala se incrusta, sigue al enemigo y explota a los 0,2 s.
- Se ajustaron las del Fanning (alcance de 600 y rebotes sin límite) y las del Tier III perforante (ahora disparan después de cargar).
- `tools/classBot.mjs` anota la bala cargada, el Full Shot incrustado y si el jugador está caído.

---

## [0.24.0] — alpha 0.24.0 — 2026-12-10

Empieza la **etapa 3: rework del pistolero** (rama `pistolero-0.24`; plan en `mejoras/Plan_Maestro_Dic2026.md`). Primera fase: **bala, recarga y lazo**. Antes de empezar se unió la etapa del curandero (0.23.0–0.23.3) a `main`. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Cambiado
- **Bala del revólver:** radio 7 → **8**, y el dibujo es más ancho (14 × 11 en vez de 12 × 9) para que se vea mejor.
- **Recarga bala por bala:**
  - Al vaciar el tambor entra **1 bala cada 0,2 s**: 6 balas en 1,2 s. Antes se cargaban las 6 de golpe a los 1,11 s.
  - **Disparar corta la recarga:** con alguna bala ya cargada se puede disparar, y te quedas con las que entraron. Al vaciarlo otra vez, empieza de nuevo.
  - El Fanning, el Full shot y el Dead Eye también pueden usar las balas que ya entraron.
  - El HUD muestra las balas que van entrando y el arco de la recarga avanza bala a bala.
- **Mostazero:** la recarga pasiva también va a 1 bala cada 0,2 s (antes cada 0,185 s).
- **Qorilazo → tajo en cono** hacia adelante: 150 px de alcance y 50° a cada lado, en vez de una cuerda recta de 26 px de ancho.
  - Mantiene el empuje según la vida del enemigo y el aturdimiento de la punta (el último 30 % del alcance).
  - Deshace las balas enemigas en todo el cono. Sigue sin hacer daño.
  - Se dibuja como una cuerda que barre el abanico y deja la estela del área, con la franja de la punta en dorado.
- Texto de la ficha del pistolero actualizado.

### Pruebas
- Pruebas nuevas de la recarga bala por bala, de disparar mientras recarga y del tajo en cono. Se ajustaron las del Mostazero y el Dead Eye a los tiempos nuevos.

---

## [0.23.3] — alpha 0.23.3 — 2026-12-10

Cuarta fase del **Curandero del Yanantin** (rama `curandero-0.23`): el **Tier III** de la urna, los espejos y el atado, con las cifras de la ficha. El Juicio del Altar no tiene Tier III. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **[Q] Urna, Tier III: la sobrecarga.** Hay que dispararle a la urna: un anillo marca dónde.
  - El **1.er disparo** la carga con su postura y el anillo brilla de ese color. El **2.º** la hace explotar en todo su radio (140) y la urna se gasta.
  - **☀☀ Ofrenda:** cura 45 al instante y deja un aura dorada que cura 8/s durante 3 s.
  - **☾☾ Azufre:** 60 de daño y rompe la armadura (vulnerable: +25 % de daño durante 4 s). Deja un charco de azufre verde que hace 10/s durante 3 s.
  - **☀☾ Equilibrio:** cura 25 y hace 35 de daño con empuje.
  - En Tier I y II los disparos atraviesan la urna como antes.
- **[F] Espejos, Tier III: agua viva.** En vez del abanico o el rayo, lo que cruza un espejo deja un efecto de 1 s que pega cada 0,25 s. Si vuelves a disparar por el mismo espejo, el efecto empieza de nuevo.
  - **1 espejo:** un cono de 220 px y 60°, débil: 4 de daño o 1,5 de curación por golpe.
  - **2 espejos alineados:** un haz del largo del rayo (700 px), fuerte: 12 de daño o 4 de curación por golpe.
  - Daña en Condena, también al jefe, y cura a los aliados en Gracia.
- **[R] Atado, Tier III: doble atado.**
  - Hasta 2 vínculos, puestos de uno en uno. Con 2, el siguiente mueve el más viejo.
  - Cada vínculo cuesta 2,7 de maná/s (−55 %), o sea 5,4/s con los dos.
  - Lanzarlo sobre un objetivo ya atado no hace nada ni gasta maná. Lanzarlo al vacío los corta todos.
- 9 pruebas nuevas en `healer.test.ts` (45 en total).

### Cambiado
- Los textos de Tier III del catálogo tienen las cifras.
- `tools/classBot.mjs`: con `TIER3=1`, el curandero le dispara a su urna (puesta a 120 px) y a su último espejo, y anota la carga, el aura, el azufre, el cono, el haz y el doble atado.

---

## [0.23.2] — alpha 0.23.2 — 2026-12-10

Tercera fase del **Curandero del Yanantin** (rama `curandero-0.23`): **[R] Atado de Cera** con sus orbes y la definitiva **[X] Juicio del Altar**, en Tier I y II, con las cifras de la ficha. Con esto las 4 habilidades del curandero están hechas; el Tier III llega en la 0.23.3. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **[R] Atado de Cera** (Paracas, 10 de maná al lanzarlo y 6 por segundo mientras dura):
  - Se lanza hacia el cursor (hasta 420 px) sobre el aliado o el enemigo más cercano al punto.
  - **Aliado:** lo cura 5 por segundo (7 en Tier II).
  - **Enemigo:** recibe un 20 % más de daño (25 % en Tier II) y suelta 1 orbe de curación por cada 10 de vida que pierde. Cada orbe cura 4 al primer jugador que pasa cerca y se apaga a los 6 s.
  - Lanzarlo a otro objetivo mueve el vínculo; lanzarlo al vacío lo corta sin gastar maná. Se corta solo a más de 520 px, si el objetivo muere o si no queda maná.
  - Se ve como una cuerda de cera que ondula: dorada hacia un aliado, naranja hacia un enemigo. Los orbes son puntos verdes. La ranura R muestra 🕯️ mientras hay un vínculo.
- **[X] Juicio del Altar** (Inca, definitiva; exige la barra de maná llena y la vacía):
  - Lee las 3 últimas cargas del visor (sin 3 cargas no se usa y avisa) y actúa en un radio de 180 alrededor del curandero (220 en Tier II).
  - **☀☀☀ Milagro del Inti:** cura 60 a los jugadores del área (75 en Tier II) y les da 2 s de invulnerabilidad.
  - **☾☾☾ Ira del Supay:** inmoviliza 1,5 s a los enemigos del área y la deja activa 3 s, con 20 de daño cada 0,5 s (25 en Tier II), también al jefe.
  - **Mezcla, Sincretismo:** cura 30 y hace 50 de daño con empuje (38 y 62 en Tier II).
  - La ranura X muestra qué juicio saldría con las cargas de ahora (☀☀☀, ☾☾☾ o ☀☾).
- Estados nuevos `atado` y `atadoFuerte` (+20 % / +25 % de daño recibido).
- Pruebas del atado y del juicio en `healer.test.ts` (36 en total).

### Cambiado
- **Decisión: el Juicio del Altar borra las 3 cargas** al usarlo; hay que volver a armar el visor disparando. Era la propuesta pendiente de la ficha; si se prefiere que las conserve, es un cambio de una línea.
- Como la definitiva vacía el maná, también corta el atado activo.
- El atado y el juicio ya se ofrecen (se quitó `implemented: false`); las descripciones del catálogo tienen las cifras nuevas.
- `tools/classBot.mjs` prueba el atado apuntando al compañero o al enemigo más cercano y anota orbes, Supay y juicio.

---

## [0.23.1] — alpha 0.23.1 — 2026-12-10

Segunda fase del **Curandero del Yanantin** (rama `curandero-0.23`): **[Q] Urna de Ofrenda** y **[F] Espejos de Agua**, en Tier I y II, con las cifras de la ficha. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **[Q] Urna de Ofrenda** (Chavín, 25 de maná, 8 s de enfriamiento):
  - Se pone en el cursor (hasta 260 px), toma la postura actual y dura 5 s. Una urna nueva reemplaza a la anterior.
  - **Gracia ☀:** cada medio segundo cura y da maná a los jugadores de su radio, el curandero incluido: 4 de vida/s y 2 de maná/s en un radio de 110. En Tier II: 6/s, 3/s y radio 140.
  - **Condena ☾:** los enemigos de su radio van un 35 % más lentos (45 % en Tier II). Los jefes no.
  - Se ve como una vasija de barro sobre su área, dorada o violeta, con un arco que marca lo que le queda. La ranura Q muestra los segundos.
- **[F] Espejos de Agua** (Mochica, 15 de maná por espejo, 2 cargas que se recargan cada 3 s):
  - **Tocar F** pone un espejo a 60 px, mirando hacia el cursor. Dura 5 s (7 s en Tier II). Con dos espejos ya puestos, el nuevo reemplaza al más viejo.
  - **Mantener F** (0,35 s) gira 180° los espejos activos, sin gastar maná.
  - Solo afectan a los proyectiles del curandero. Un proyectil que cruza un espejo, por cualquiera de sus caras, sale por la cara de adelante:
    - **1 espejo:** abanico de 3 proyectiles al 70 % (85 % en Tier II), en daño o en curación. Los del abanico ya no cruzan espejos.
    - **2 espejos alineados** (a menos de 400 px y con menos de 30° entre sus ejes): un **rayo** de 600 px (700 en Tier II) que atraviesa todo y hace el doble. En Condena, daño a cada enemigo y al jefe; en Gracia, curación a cada aliado.
  - Se ven como una placa de agua con una flecha hacia su cara de adelante, y una línea une a los espejos alineados. La ranura F muestra las cargas listas.
- Estados `lentoUrna` y `lentoUrnaFuerte`. El enemigo usa el lento más fuerte que tenga.
- `KitEnv.giveMana`, para dar maná a cualquier jugador de la partida.
- Pruebas: 13 más en `healer.test.ts` (24 en total). `tools/classBot.mjs` cuenta la urna y los espejos, y toca F rápido con el curandero.

### Cambiado
- La urna y los espejos ya se ofrecen al subir de nivel. El atado y el juicio llegan en la 0.23.2.
- Al cambiar de sala, la urna y los espejos se van, igual que los proyectiles.

### Notas
- El Tier II usa las cifras de la ficha, no la regla Ornn. El costo de maná sí sigue la regla general de las habilidades, así que en Tier II baja un poco.

---

## [0.23.0] — alpha 0.23 — 2026-12-10

Primera fase del **Curandero del Yanantin** (rama `curandero-0.23`, `mejoras/Ficha_Curandero_0.23.md`): la clase, el báculo dual, el visor de cargas, el sprite y la ficha. Las cifras son **de prueba**, las de la ficha. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **Clase nueva: Curandero del Yanantin** (`curandero`): 90 de vida, 120 de maná, velocidad 250 y 18 de daño base por proyectil.
- **Báculo dual (clic / J):** un proyectil cada 330 ms (velocidad 460, radio 8, alcance 560 px).
  - **Condena ☾:** daña al primer enemigo que toca, y también al jefe y sus mecanismos. No afecta a los aliados. Da +3 de maná por cada proyectil que pega.
  - **Gracia ☀:** atraviesa a los enemigos y cura 6 al primer aliado herido que toca. El curandero recupera 2 de vida y gana +2 de maná. Los aliados con la vida llena no la frenan.
  - Las dos posturas golpean los mecanismos de las salas de acertijo. Con la piedra del Amaru en la mano, el clic la lanza, como en las otras clases.
- **Cambio de postura (clic derecho):** al instante y sin enfriamiento, con un anillo y un aviso del color de la postura. Empieza en Condena.
- **Cargas:** cada disparo guarda su símbolo. El **visor del HUD** (sobre las ranuras) muestra las 3 últimas, la más nueva a la derecha, y la postura actual. Las cargas siguen al cambiar de sala; los proyectiles en vuelo se van.
- **Sprite LPC** de chamán andino: camisa crema, poncho granate, pantalón y sandalias marrones, pelo largo atado, cintillo y collar de plata. Lo arma `tools/lpc/compose-healer.mjs`, y los créditos nuevos van en `public/lpc/CREDITS.txt`. El **báculo** se dibuja en el juego: una vara con cintas y una cabeza de medio sol y media luna, donde brilla la mitad de la postura actual.
- **Ficha de clase** en el lobby, con el texto de la ficha.
- **Habilidades en el catálogo:** Urna de Ofrenda (Q, Chavín), Atado de Cera (R, Paracas), Espejos de Agua (F, Mochica) y Juicio del Altar (X, Inca). Llegan en las fases 0.23.1–0.23.3; mientras tanto no se ofrecen al subir de nivel.
- `KitEnv` gana `healPlayer` y `missingHp`, para curar a cualquier jugador de la partida.
- Pruebas: `healer.test.ts` (11). `tools/classBot.mjs` acepta `curandero` como invitado.

### Cambiado
- Con 4 clases, el cuarto jugador del lobby entra con el curandero en vez de sin clase (`lobby.test.ts`).
- El texto de la munición del HUD fija su color, porque el visor del curandero lo comparte.

---

## [0.22.3] — alpha 0.22.3 — 2026-12-10

Última fase del **Códice modular** (rama `codice-0.22`): los dos formatos que faltaban, **Haces de luz** y **Ruedas del Intihuatana**, y **los 9 formatos salen ya en las partidas normales**. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **Haces de luz** (`rules/puzzles/haces.ts`):
  - Tablero de 5×5 o 6×6 al costado del cofre, con un emisor ☀ y un receptor ◎ (arriba o abajo del tablero), espejos, bloques de piedra y prismas con el glifo de una cultura.
  - Un golpe o [E] gira un espejo 90°. El haz se ve en todo momento.
  - Hay que llevar la luz al receptor atravesando TODOS los prismas de las culturas que cumplen la regla de la nota y NINGUNO de los otros, y validar en el cofre. Si está mal, cuenta como error y el aviso dice por qué: no llega, cruza un prisma prohibido o le faltan prismas.
  - **Generación inversa:** primero se traza el camino de la luz con sus espejos y se ponen sobre él los prismas buenos. Los prohibidos y las piedras van, sobre todo, donde caería la luz con un espejo mal girado. Hay 0 a 2 espejos de más. Al final se desordenan los espejos del camino, así que la sala nunca empieza resuelta.
- **Ruedas del Intihuatana** (`rules/puzzles/intihuatana.ts`):
  - Hay 3 o 4 anillos alrededor del cofre. El de dentro es la Cultura; los otros, el Periodo, el Año o la Reliquia. Cada anillo tiene de 3 a 5 opciones.
  - Al sur hay una palanca por anillo. Usarla ([E] o un golpe) desde su lado izquierdo gira el anillo −1; desde el derecho, +1. Con el golpe, el lado lo decide dónde está el jugador, no dónde cae el golpe.
  - La nota da el hito de una cultura. Hay que alinear su fila sobre la franja dorada que va del pilar al cofre y validar en el cofre. Si está mal, cuenta como error.
- **Los 9 formatos en las partidas normales:** cada piso sortea 3 formatos distintos entre los 9.
- **Panel de depuración:** el botón «🧩 Sala de acertijo» lleva a una sala de acertijo, y cada clic pasa al formato siguiente. Funciona también en las partidas por el servidor, donde [T] no funcionaba.
- `src/__tests__/codexPuzzles4.test.ts`: cubre 1000 semillas de cada formato nuevo (siempre con solución y sin empezar resueltas), los espejos, las palancas por lado, las dos salas resueltas en la simulación y los 9 formatos repartidos por el generador.
- `tools/puzzleBot.mjs` resuelve las 9 salas contra el servidor.

### Cambiado
- Los formatos de cada piso salen de su propia tirada de la semilla. De la tirada principal se gastan las mismas que antes, así que el resto del mapa de cada semilla no cambia.
- **Hojas clave:** ahora dos salas de un piso pueden pedir la misma hoja. Si ya hay una antes de la sala, no se pone otra.
- Las hojas clave mencionan los formatos nuevos: la Línea del Tiempo sirve para el Intihuatana y el Mapa de Regiones, para los Haces de luz.
- El encabezado de la sala dice «Tablero N×N» en los Haces y «N anillos» en el Intihuatana.

## [0.22.2] — alpha 0.22.2 — 2026-12-10

Tercera fase del **Códice modular** (rama `codice-0.22`): dos formatos nuevos, las **Balanzas** y el **Muro del Cronista**. Igual que el Altar y Nazca, por ahora solo salen con la depuración (orden `puzzleRoom` o [T] en la sala); las partidas normales siguen con los 3 de siempre hasta la 0.22.3. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **Balanzas** (`rules/puzzles/balanzas.ts`): 2 o 3 altares de categoría (por región, zona del Perú o era) alrededor del cofre y de 4 a 6 reliquias que se cargan con [E]. Cada reliquia va al altar de su cultura (un altar recibe varias); las que no son de ningún altar se dejan fuera. Se valida en el cofre: un error si hay alguna mal puesta.
- **Muro del Cronista** (`rules/puzzles/muro.ts`): el pilar del norte muestra una crónica con 3 a 5 huecos y en la sala hay tablillas de más. Se carga una tablilla y se encaja en el pilar con [E]: llena el primer hueco libre. Si no es la que va ahí, cuenta como error y cae al suelo. De lejos el pilar muestra garabatos; de cerca, la frase con sus huecos.
- **Cómo se marcan los huecos:** la palabra escondida va entre llaves, por ejemplo «Los {Paracas} tejieron el {Manto Ritual}» (`parseWallTemplate`). Así podrá escribir sus frases el profesor. Por ahora el juego arma las frases con los datos de cada cultura (nombre, año, periodo, región y reliquia).
- `src/__tests__/codexPuzzles3.test.ts`: 1000 semillas de cada formato, validación de las balanzas, huecos en orden y ambas salas resueltas dentro de la simulación.
- `tools/puzzleBot.mjs` resuelve las 7 salas contra el servidor (se acerca a cada pieza y a cada nodo por el lado más libre; límite de 5 minutos).

### Cambiado
- Las piezas que se cargan buscan sitio en una cuadrícula de toda la sala: siempre quedan lejos de los nodos, del cofre, de las puertas y de las vasijas de las esquinas, y más separadas entre sí (84 px), para que [E] no agarre la de al lado. Antes, con 6 nodos, algunas caían encima de un nodo.
- Las hojas clave mencionan los formatos nuevos (la Línea del Tiempo sirve para el Muro; el Mapa de Regiones, para las Balanzas).

### Corregido
- Junto al cofre, si hay una pieza pegada al jugador, [E] la agarra en vez de validar (antes podía sumar un error sin querer).

## [0.22.1] — alpha 0.22.1 — 2026-12-10

Segunda fase del **Códice modular** (rama `codice-0.22`): dos formatos nuevos, el **Altar de Sacrificio** y las **Líneas de Nazca**. Por ahora solo salen con la depuración (orden `puzzleRoom` o [T] en la sala); las partidas normales siguen con Interruptores, Antorchas y Pedestales hasta la 0.22.3. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- **Altar de Sacrificio** (`rules/puzzles/altar.ts`): de 3 a 6 estatuas con glifos alrededor del cofre. Hay que **romper con el arma** (espada, maza, balas) las que **no** cumplen la regla de la nota y dejar en pie las que sí. **Una sola oportunidad:** romper una que debía quedar abre el cofre en COMÚN y empobrecido; acertar lo abre en ÉPICO con más botín. Las estatuas en pie frenan al jugador.
- **Líneas de Nazca** (`rules/puzzles/nazca.ts`): tablero de 4×4 o 5×5 a un lado del cofre (al lado contrario de la puerta este u oeste). Al pisar la **S** se enciende la estela; hay que llegar a la **E** en línea recta (sin diagonales), pisando **todas** las baldosas de culturas que cumplen la regla y ninguna otra. Pisar una prohibida, cruzar la propia estela o llegar a la E sin haberlas pisado todas cuenta como error y reinicia. Salir del tablero o ir en diagonal borra la estela sin contar error. El tablero se genera al revés (primero el camino, luego el relleno), así que siempre tiene solución.
- Economía provisional del altar en `balanceConfig.ts` (`altarSacrifice`): acertar da oro ×1,5 y un recurso de forja más; fallar da la mitad de oro. Se ajusta cuando cambie la economía de cofres.
- `src/__tests__/codexPuzzles2.test.ts`: 1000 semillas de cada formato nuevo, una sola oportunidad del altar, errores de Nazca, posición del tablero y botín del altar.
- `tools/puzzleBot.mjs` también rompe estatuas y traza Nazca contra el servidor (las 5 salas, sin errores).

### Cambiado
- La hoja clave «Mapa de Regiones y Eras» sirve también para el Altar y Nazca.
- El aviso del cofre muestra cuántos recursos da (×2 en coop, más en el altar acertado).

### Corregido
- La orden de depuración `puzzleRoom` reutiliza salas (hay 3 salas y 5 formatos): ahora arma un acertijo nuevo y vuelve a cerrar el cofre si ya estaba abierto.

## [0.22.0] — alpha 0.22 — 2026-12-10

Primera fase del **Códice modular** (etapa 0.22, rama `codice-0.22`). Las salas de acertijo dejan de estar fijas en 4 culturas y 4 espacios: ahora se arman con las fichas del Códice, tienen de 3 a 6 nodos y pueden traer distractores. Cambian los datos del juego (`src/data/`): el navegador abierto con la versión anterior tendrá que recargar. El protocolo no cambia.

### Añadido
- `src/data/codexEntities.ts`: las **10 culturas de prueba** del Códice (Caral, Chavín, Paracas, Nazca, Mochica, Lima, Tiahuanaco, Wari, Chimú, Inca) con glifo, color, periodo, año, región, zona, era, reliquia e hito; y los 6 criterios de las antorchas (costa, sierra, norte, sur, a.C., d.C.). Las fechas y zonas son de prueba, para revisar.
- `src/rules/puzzles/`: **registro de formatos**. Cada formato (`interruptores.ts`, `antorchas.ts`, `pedestales.ts`) dice cómo se arma, cómo se comprueba que tiene solución y qué hoja clave usa.
  - **Interruptores:** culturas de periodos distintos (nunca empatan), en orden de antigüedad o al revés.
  - **Antorchas:** un criterio al azar; siempre hay que encender al menos una y dejar al menos una apagada (las que no cumplen son los distractores).
  - **Pedestales:** una reliquia por base y 1–2 reliquias de más que no tienen base.
- Regla **«avisar y rellenar»**: si las fichas no alcanzan, la sala baja de nodos (hasta 3), luego rellena con otras fichas y, si aun así no alcanza, pasa a Interruptores de 3 (marca `fallback`). Cada sala armada se comprueba: nunca sale una sin solución.
- `src/sim/room/puzzleLayout.ts`: los nodos van en **círculo alrededor del cofre** (triángulo, cuadrado, pentágono o hexágono), con el norte libre para el pilar; si un nodo queda pegado a la puerta, la figura gira o se ensancha hasta que quepa.
- `src/data/codexKeyPages.ts`: las 3 hojas clave (Línea del Tiempo, Mapa de Regiones y Eras, Reliquias) se arman con las fichas, así que siempre dicen lo mismo que piden las salas.
- Depuración: orden `puzzleRoom` (lleva al grupo a una sala de acertijo, con el formato pedido).
- `tools/puzzleBot.mjs`: anfitrión e invitado contra el servidor real; resuelven una sala de cada formato caminando y con [E], y comprueban el cofre doble.
- `src/__tests__/codexPuzzles.test.ts`: 1000 semillas por formato (todas con solución y de 3 a 6 nodos), distractores, relleno, posiciones lejos de puertas, pilar y cofre, y el cofre doble en coop.

### Cambiado
- **El cofre hace de altar:** con [E] junto al cofre cerrado se validan Antorchas y Pedestales (ya no hay altar aparte). Si todos los pedestales están bien puestos, la sala se resuelve sola.
- Formatos renombrados: `SECUENCIAL` → `INTERRUPTORES`, `BOOLEANO` → `ANTORCHAS`, `PARES` → `PEDESTALES`. Los nodos se numeran I a VI.
- **Cooperativo:** los errores de la sala son del grupo y el cofre del acertijo da el **doble** (2 recursos de forja y el doble de oro) cuando hay más de un jugador.
- El cartel de la sala dice el formato y cuántos nodos tiene; [T] de depuración pasa por los formatos del registro.

### Sin cambios
- Los jefes siguen usando los glifos ◆▲●✦ y ☽⬢✧❖ y las 4 secciones del Códice para los Tiers (eso cambia en las etapas 0.27 y 0.28).

## [0.21.0] — alpha 0.21 — 2026-12-09

Oracle se actualiza solo con cada push a `main`, igual que Railway. No cambia el código del juego ni el protocolo. Rama `auto-oracle-0.21.0`.

### Añadido
- `.github/workflows/deploy-oracle.yml`: en cada push a `main` (o a mano con «Run workflow») empaqueta el código, lo copia por SSH al servidor de Oracle, corre `actualizar.sh` y comprueba `/health`. Usa una llave SSH solo para GitHub y fija la huella del servidor (`ORACLE_KNOWN_HOSTS`). Sin el secreto `ORACLE_HOST` no hace nada.
- `deploy/oracle/actualizar.sh`: compila la versión nueva en `~/gdc.new` mientras la actual sigue en línea; solo si compila cambia de carpeta y reinicia. Conserva el `.env` del servidor y espera a que el juego quede sano.
- `.gitattributes`: los `.sh` siempre con saltos de línea de Linux.

### Cambiado
- `deploy/oracle/GUIA.md`, sección 8: actualización automática, sus tres secretos y cómo hacerlo a mano.

## [0.20.4] — alpha 0.20.4 — 2026-12-09

### Añadido
- `deploy/oracle/docker-compose.yml` pasa `GAME_DEBUG` al juego: con `GAME_DEBUG=1` en `.env`, el panel de depuración (`?debug=1`) actúa también en el servidor de Oracle (vida infinita y demás).
- `deploy/oracle/.env.example`: línea `GAME_DEBUG` (vacía = apagado) con su aviso.

## [0.20.3] — alpha 0.20.3 — 2026-12-09

Preparación para montar el juego en **Oracle Cloud Always Free (Santiago de Chile)**, fase L3 del plan de latencia (`mejoras/Plan_Latencia.md`): desde Perú, Railway (California) da ~170 ms y Santiago ~37 ms. Railway sigue igual; esto es para una copia de prueba. No cambia el código del juego ni el protocolo (sigue en 9). Rama `oracle-0.20.3`.

### Añadido
- **`deploy/oracle/`:**
  - `docker-compose.yml`: el juego (el mismo `Dockerfile`), Postgres 17 y Caddy en una sola máquina.
  - `Caddyfile`: HTTPS automático (Let's Encrypt) y proxy al juego, WebSocket incluido. Sin dominio propio sirve `IP.sslip.io`.
  - `.env.example`: las variables a completar (dominio, claves de Postgres, `SESSION_SECRET`).
  - `GUIA.md`: los pasos (cuenta, llave SSH, máquina ARM gratis, los dos cortafuegos, Docker, encender, medir el ping, actualizar, copias diarias de la base de datos y mudanza desde Railway).
- La base de datos local va sin SSL con `?sslmode=disable` en `DATABASE_URL` (pg lo aplica antes que `server/db.mjs`).

### Cambiado
- `.gitignore`: deja subir `deploy/oracle/.env.example`; el `.env` real sigue fuera.
- `.dockerignore`: la carpeta `deploy` no entra en la imagen del juego.

---

## [0.20.2] — alpha 0.20.2 — 2026-12-08

Tier III del **guerrero inca**, segunda parte: fase 3 y última del plan `mejoras/Plan_Tier3_0.20.md`. Con esto las cuatro habilidades del guerrero tienen Tier III (el Salto también, por decisión del autor). Rama `tier3-0.20`. El protocolo sigue en 9.

### Añadido
- **Giro Tier III: torbellino.**
  - Se prepara quieto como siempre (con la armadura de casteo) y luego da **3 golpes seguidos**, uno cada 0,35 s.
  - Mientras gira **se mueve al 50 %**; cada golpe sale donde está en ese momento.
  - Cada golpe cura su 5 % del daño, como el giro normal.
  - Mientras gira no hay champi ni mazazo en línea.
- **Salto del Inti Tier III: tierra rota.**
  - Al caer deja **grietas durante 3 s** en un círculo de 150 px.
  - Los enemigos que las pisan quedan **lentos (−40 %)**; el efecto dura 0,3 s después de salir.
  - Al caer aparece «Tierra rota». Las grietas se borran al cambiar de sala.
  - La vista dibuja una mancha oscura con grietas que salen del centro y se apagan el último medio segundo. Las rocas quedan por encima.
- **Estado nuevo «lento»** (`control.lento` en `rules/status.ts`, `STATUS.lento`): el enemigo avanza al 60 % sin cambiar la velocidad que eligió (`stepEnemies`). Sirve para cualquier efecto futuro que frene.
- Los textos de Tier III de las fichas del Giro y del Salto describen cada cambio.
- Números nuevos:
  - `BALANCE.warrior.spin`: `tier3Hits` y `tier3MoveFactor`;
  - `BALANCE.warrior.salto`: `tier3CrackMs` y `tier3CrackRadius`;
  - `BALANCE.status.slowedSpeedMult`.
- Estado del guerrero que viaja en la foto: `spinHitsLeft`, `spinTier3`, `saltoTier3` y `cracks`.
- Pruebas: 7 más en `src/__tests__/warriorTier3.test.ts` (509 en total).
- `tools/classBot.mjs` cuenta «torbellino», «grietas» y «lentos». Con `TIER3=1` el bot guerrero vio las tres contra el servidor, sin errores.

### Revisado en el navegador
- La elección de habilidad y el aviso de la definitiva muestran los textos nuevos del Tier III, y las 4 casillas del guerrero muestran «III».
- El Salto deja las grietas dibujadas en el suelo, bajo las rocas.
- El torbellino mata a los enemigos cercanos y el héroe se mueve mientras gira.
- No se midió a ojo la velocidad del 50 % ni el −40 % de los enemigos: los cubren las pruebas.

---

## [0.20.1] — alpha 0.20.1 — 2026-12-08

Tier III del **guerrero inca**, primera parte: fase 2 del plan `mejoras/Plan_Tier3_0.20.md`. Rama `tier3-0.20`. Como en las otras clases, una habilidad llega a Tier III con 4 hojas de su sección del Códice.

### Añadido
- **Provocar Tier III: grito que quiebra.**
  - Los enemigos provocados también quedan **vulnerables** (reciben ×1,25 de daño) mientras dura la furia.
  - Vale también para los jefes, incluido el final.
  - El texto del grito dice «¡QUIEBRA!» en vez de «¡FURIA!».
- **Castigo Tier III: rencor.**
  - El daño acumulado **ya no baja con el tiempo** (`holdStoredDamage` en `sim/player/storedDamage.ts`).
  - El golpe **aturde 0,6 s** a los enemigos que toca y al jefe de piso. El jefe final no se aturde, como con el resto de aturdimientos.
  - El número del daño lleva «· aturde».
- Los textos de Tier III de las fichas de Provocar y Castigo describen cada cambio; el Giro y el Salto siguen «desactivados» hasta la 0.20.2.
- Números nuevos en `BALANCE.warrior`: `fury.tier3Vulnerable` y `castigo.tier3StunMs`.
- Pruebas en `src/__tests__/warriorTier3.test.ts` (8).
- `tools/classBot.mjs` cuenta «quiebra» y «castigo aturde». Con `TIER3=1` el bot guerrero vio las dos contra el servidor, sin errores.

### Pendiente
- **Revisión a ojo:** el vulnerable de Provocar y el aturdimiento del Castigo no se revisaron en el navegador.

---

## [0.20.0] — alpha 0.20.0 — 2026-12-08

Tier III del **pistolero morochuco**: fase 1 del plan `mejoras/Plan_Tier3_0.20.md`. Rama `tier3-0.20`. Como en el caballero, una habilidad llega a Tier III con 4 hojas de su sección del Códice.

### Añadido
- **Full Shot Tier III: perforante.**
  - La bala atraviesa hasta 2 enemigos y explota en cada uno.
  - Después sigue hasta la explosión final: 3 explosiones como máximo.
  - Con la carga 2, cada punto repite su explosión.
- **Fanning Tier III: rebote cazador.**
  - Cada bala rebota una vez más (3 rebotes).
  - Después de cada rebote gira hacia el enemigo más cercano dentro de un cono de 40°, a 280 px como máximo.
- **Coin Shot Tier III: doble moneda.**
  - Un lanzamiento tira 2 monedas abiertas en V (24°), con un solo costo y un solo uso.
  - Al partir una, la mitad salta a la otra con +25 %; las dos cuentan en la racha del Dead Eye.
- El Dead Eye sigue sin Tier III, por decisión de diseño.
- Los textos de Tier III de las fichas describen cada cambio; antes decían «Pendiente».
- **Orden de depuración `codexPages`** («📜 Todas las hojas» en el panel ⚙ DEBUG): el grupo recibe todas las hojas del Códice, así que todas las habilidades pasan a Tier III.
- `tools/classBot.mjs`:
  - con `TIER3=1` usa esa orden;
  - cuenta «perfora», «cazador» y «2 monedas».
- Pruebas en `src/__tests__/gunslingerTier3.test.ts` y la de la orden en `replica.test.ts`.
- Los números nuevos están en `BALANCE.gunslinger`:
  - `fullShot.tier3Pierce`;
  - `fanning.tier3ExtraBounces`, `tier3SeekHalfAngleDeg` y `tier3SeekRange`;
  - `coin.tier3SpreadDeg`.

---

## [0.19.1] — alpha 0.19.1 — 2026-12-08

Revisión del **Guerrero inca** en el navegador. Se vieron bien el combo del champi, el mazazo en línea, Provocar, el Giro, el Castigo y el Salto del Inti. La revisión encontró dos errores, ninguno propio del guerrero. Rama `revision-guerrero`.

### Corregido
- **Al recargar la página en plena partida, el héroe no respondía.**
  - La página nueva vuelve a numerar sus comandos desde 1, pero el servidor recordaba el número más alto de la sesión anterior y descartaba los nuevos como repetidos.
  - El héroe quedaba sin control tanto tiempo como se había jugado antes de recargar.
  - Ahora el servidor olvida ese número al reconectarse el jugador (`MatchRunner.reconnected`).
  - Venía desde que se retoma la partida al recargar (0.12.8).
- **El héroe podía quedar atrapado dentro de una roca** al entrar a una sala sin puerta de llegada, por ejemplo con la orden de depuración «⚔ Sala de combate».
  - Ahora la entrada busca el punto libre más cercano, sin rocas, muros ni pinchos (`freeSpotNear` en `goToRoom`).

### Añadido
- Pruebas de los dos casos.
  - Comandos que vuelven a contar desde 1 tras reconectar (`coop.test.ts`).
  - Entrada sin puerta en todas las salas de combate de 5 semillas: el héroe nunca queda sobre un sólido ni sobre pinchos (`replica.test.ts`).

---

## [0.19.0] — alpha 0.19.0 — 2026-12-08

Pendiente del **Guerrero inca**: sistema de interrupciones y **armadura de casteo**. Rama `pendientes-guerrero`.

### Añadido
- **Interrupciones.** Un golpe que quita vida (de enemigos, del jefe o de trampas) corta lo que el héroe carga o canaliza:
  - la carga del **Tajo** del caballero;
  - la carga del **Full shot** del pistolero;
  - la canalización del **Dead Eye** del pistolero.
- Lo cortado no se lanza y no gasta maná ni balas. Para volver a cargarlo hay que soltar la tecla y apretarla otra vez.
- Sobre el héroe aparece «¡Interrumpido!» en rojo.
- **Armadura de casteo del guerrero.** El golpe no corta la preparación del mazazo en línea ni la del Giro. Sobre el guerrero aparece «Armadura» en dorado.
- Un golpe que no quita vida (vida infinita, inmunidad, bloqueo total) no interrumpe nada.
- En el código, `PlayerKitSim.onDamaged()` devuelve `'interrumpido' | 'armadura' | null`. Lo llama `hitMatchPlayer` cuando el golpe quita vida y no deja caído al héroe.
- Pruebas nuevas en `src/__tests__/interrupt.test.ts`.

### Cambiado
- `tools/classBot.mjs`:
  - el grupo siempre juega sin vida infinita y va a una sala de combate;
  - cuenta los avisos «interrumpido» y «armadura» que llegan como eventos.

---

## [0.18.6] — alpha 0.18.6 — 2026-12-08

Pendiente del **Guerrero inca**: el bot ya prueba el Castigo contra el servidor. Rama `pendientes-guerrero`.

### Añadido
- **Orden de depuración `combatRoom`** («⚔ Sala de combate» en el panel ⚙ DEBUG):
  - Lleva al grupo a la sala de combate sin limpiar más cercana al inicio del piso, también desde el campamento.
  - Si se repite, va a otra.
  - Si no quedan salas sin limpiar, avisa.
  - El servidor la acepta como las demás órdenes de depuración (`readDebug`).
- `tools/classBot.mjs`, con el guerrero de invitado:
  - el grupo juega sin vida infinita y va a una sala de combate;
  - el guerrero recibe golpes, acumula daño y usa el Castigo;
  - anota si está en una sala, si hay enemigos, lo acumulado y el Castigo.

  Resultado contra el servidor:

  | Qué anota | Fotos |
  |---|---|
  | En la sala de combate | 1080 |
  | Con enemigos | 647 |
  | Con daño acumulado | 629 |
  | Castigo en enfriamiento | 240 |

  0 errores.
- **Prueba** en `replica.test.ts`: la orden lleva desde el campamento a una sala de combate con enemigos, y al repetirla va a otra.

### Pendiente
- **Armadura de casteo:** necesita un sistema de interrupciones (que un golpe corte lo que hace un personaje), que hoy no existe para ninguna clase.

---

## [0.18.5] — alpha 0.18.5 — 2026-12-08

Sexta y última fase del **Guerrero inca**: su definitiva, el **Salto del Inti**. Con esto el guerrero tiene sus 4 habilidades. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Salto del Inti [X]** (definitiva) en `sim/classes/warrior/salto.ts`.
  - **Salto:** hacia el cursor, a su distancia, entre 48 px y el alcance (320 px). Dura 0,52 s en el aire.
  - **En el aire:** es invulnerable, no ataca y pasa por encima de las rocas.
  - **Si el punto cae en una roca o fuera de la sala:** aterriza en lo libre más cercano de la misma línea, sin salir de la sala.
  - **Al caer:**
    - **Justo debajo** (56 px): daño ×1,6, el stun largo (1,5 s) y vulnerable lo que dure. No los mueve.
    - **El resto del radio** (170 px): daño normal, los atrae hacia el punto de caída y quedan con un stun corto (0,6 s) y vulnerables lo que dure.
    - **Rocas:** rompe las de justo debajo. Quedan rotas en la sala (también al volver) y dejan de frenar.
    - **Jefes:** el del radio es atraído (hasta 90 px), aturdido y vulnerable. El jefe final (Amaru) recibe la atracción, el daño y el vulnerable, pero no se aturde.
    - **Daño:** el mismo para cada uno (60, crece con el nivel y las hojas). No crece con la cantidad de enemigos. Suma la furia si está activa.
    - No deja furia después.
  - **Costo:** la barra de maná llena, con 12 s de enfriamiento.
  - Se otorga en el nivel 10, como las definitivas de las otras clases.
  - Cifras en `BALANCE.warrior.salto`.
- **Distancia al cursor en el comando** (`PlayerCommand.aimDist`, opcional). El servidor la acota entre 0 y 4000 px. Si falta, la habilidad usa su alcance máximo.
- **Movimiento en el aire** (`mode: 'aire'`): el jugador se mueve sin chocar con las rocas, solo con los bordes de la sala.
- **Rocas rotas:**
  - `DungeonRoom.brokenRocks` (viaja con el mapa) y `breakRoomRocks` en `sim/match/rooms.ts`.
  - La vista (`RoomView`) vuelve a dibujar las rocas cuando cambia la lista.
- **Atraer al jefe:** `pullBoss` lo desliza hacia un punto, solo en combate.
- **Vista:**
  - En el salto, el sprite sube y baja en parábola sobre su sombra, que se achica en lo alto.
  - Se marca dónde caerá: el radio en naranja y el punto dulce en dorado.
  - La caída es una onda que se abre (efecto `saltoImpact`), con polvo.
- `tools/classBot.mjs` anota el salto. Contra el servidor usó Provocar, Giro y Salto con 0 errores.
- **Pruebas** en `warrior.test.ts`:
  - las 4 habilidades hechas y la definitiva otorgada en el nivel 10;
  - distancia del cursor y alcance máximo;
  - invulnerable en el aire;
  - roca en el punto de caída y borde de la sala;
  - daño, stun y atracción al caer;
  - maná lleno;
  - jefe final atraído pero no aturdido;
  - rocas rotas que no vuelven.

### Pendiente
- **Revisión a ojo:** el salto, la parábola y las rocas rotas no se revisaron en el navegador. En el campamento no se lanzan habilidades.
- **Castigo sin probar con el bot:** el bot sigue sin probar el Castigo contra el servidor, porque juega con vida infinita y nunca acumula daño.
- **Armadura de casteo:** sigue pendiente, porque el juego no tiene un sistema de interrupciones.

---

## [0.18.4] — alpha 0.18.4 — 2026-12-08

Quinta fase del **Guerrero inca**: el **daño acumulado** y la habilidad **Castigo**. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Daño acumulado**, un recurso de cualquier jugador (`sim/player/storedDamage.ts`). Hoy solo lo usa el guerrero.
  - **Qué suma:** el daño que le quitan enemigos, jefes y balas enemigas, hasta su vida máxima.
  - **Qué no suma:** las trampas, ni lo que bloquea o esquiva.
  - **Decaimiento:** tras 3 s sin recibir golpes, baja un 15 % por segundo de lo acumulado, un poco en cada tick. Un golpe nuevo reinicia la espera.
  - **Al caer** se pierde.
  - Vive en `PlayerState.storedDamage` (viaja en la foto). Cifras en `BALANCE.storedDamage`.
- **Castigo [F]** en `sim/classes/warrior/castigo.ts`: devuelve todo lo acumulado en un trapecio hacia el cursor.
  - **Forma:** 220 px de largo; 64 px de ancho junto al guerrero y 176 px al final. Sin punto dulce y sin empuje. Jefes incluidos.
  - **Multiplicador según la vida del guerrero:**

    | Vida | Multiplicador |
    |---|---|
    | Más del 75 % | ×1 |
    | Entre 50 y 75 % | ×1,5 |
    | Menos del 50 % | ×2 |

  - **Furia:** suma su +10 %.
  - **Vulnerables:** reciben su ×1,25, como con cualquier golpe.
  - **Costo:** no cuesta maná. Se recarga en 4 s.
  - **Sin nada acumulado no sale:** avisa con un mensaje.
  - Ya se ofrece al subir de nivel. El guerrero tiene sus 3 elecciones: Provocar, Giro y Castigo. La definitiva (Salto) sigue sin otorgarse.
  - Cifras en `BALANCE.warrior.castigo`.
- **Vista:**
  - Bajo la casilla F, una barra con lo acumulado (sobre la vida máxima) y el número `💢N`.
  - Al lanzarlo, una onda roja en forma de trapecio (efecto `castigoWave`) y el daño en texto, con el multiplicador si es mayor que 1.
- `tools/classBot.mjs` anota lo acumulado y el uso del Castigo.
- **Pruebas** en `warrior.test.ts`:
  - acumula de enemigos y no de trampas, con la vida máxima como tope;
  - decaimiento tras 3 s;
  - multiplicadores según la vida;
  - forma del trapecio;
  - golpe con ×2 que gasta todo y se enfría;
  - no sale sin nada acumulado;
  - vulnerable y furia;
  - se pierde al caer.

### Pendiente
- **El bot no probó el Castigo contra el servidor.** Juega con vida infinita y sin salir del campamento, así que nunca recibe daño. Sí usó Provocar y el Giro, con 0 errores.
- **La barra y la onda no se revisaron a ojo** en el navegador.

---

## [0.18.3] — alpha 0.18.3 — 2026-12-08

Cuarta fase del **Guerrero inca**: la habilidad **Giro**. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Giro [R]** en `sim/classes/warrior/spin.ts`. Sigue el recorrido del mazazo en línea: se prepara quieto 0,3 s, gira y vuelve a la postura (350 ms más), sin moverse ni atacar con el champi.
  - **Golpe:** pega a todo lo que está a 130 px o menos (más el radio de su cuerpo), jefes incluidos. Solo hace daño: sin empuje, atracción ni ralentización.
  - **Borde del giro (la cabeza del mazo):** los últimos 40 px del radio pegan ×1,5.
  - **Curación:** el 5 % del daño total que hace el giro. A un enemigo que muere solo se le cuenta la vida que le quedaba. No cura si el guerrero está caído.
  - **Furia:** el giro también recibe el +10 % de daño.
  - **Costo:** 20 de maná, con 6 s de enfriamiento. El daño (45) crece con el nivel y las hojas de la afinidad, como las demás habilidades.
  - En los acertijos golpea los mecanismos de alrededor.
  - Ya se ofrece al subir de nivel. El guerrero tiene 2 elecciones: Provocar y Giro.
  - Cifras en `BALANCE.warrior.spin`.
- **Vista:**
  - Durante la preparación se marca el radio, que se llena hacia el giro, con el borde en dorado, y el champi se lleva hacia atrás.
  - El efecto `maceSpin` dibuja el champi dando una vuelta completa con la estela dorada.
- `tools/classBot.mjs` anota el giro.
- **Pruebas** en `warrior.test.ts`:
  - el borde pega ×1,5;
  - preparación quieto y golpe en el radio, sin empuje y sin tocar a los de afuera;
  - curación del 5 %;
  - +10 % en furia;
  - no se mezcla con el mazazo en línea;
  - daña al jefe.

### Cambiado
- El mazazo en línea no sale mientras dura el giro, y el giro no sale durante el mazazo.

### Pendiente
- El giro no se revisó a ojo en el navegador. El bot contra el servidor lo usó (19 fotos girando), con 0 errores.

---

## [0.18.2] — alpha 0.18.2 — 2026-12-08

Tercera fase del **Guerrero inca**: la habilidad **Provocar** y la **furia**. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Provocar [Q]** en `sim/classes/warrior/provocar.ts`: un grito que activa la furia durante 5 s. Cuesta 25 de maná y se recarga en 12 s.
  - Los enemigos a 280 px o menos (más el radio de su cuerpo) quedan **provocados** 5 s. Esto incluye a los jefes, también al jefe final.
  - Se ve un anillo rojo, tiembla la pantalla y aparece el texto «¡FURIA!».
  - Ya se ofrece al subir de nivel (en el nivel 3 es la única habilidad del guerrero que se puede elegir).
- **Furia** (`BALANCE.warrior.fury`):
  - +10 % de daño con el champi y el mazazo.
  - Cada enemigo golpeado durante la furia que muere cura 6 % de la vida máxima. No cura si el guerrero está caído.
- **Estado provocado** (`control.provocado` en `rules/status.ts`, `provocado` en `statusCatalog.ts`):
  - El enemigo guarda quién lo provocó (`tauntedBy`, viaja en la foto). Persigue y ataca solo a ese jugador, aunque haya otro más cerca.
  - El ataque cuerpo a cuerpo del enemigo (`enemyStrike`) lleva el jugador objetivo, y la partida le aplica el golpe a ese jugador.
  - El jefe provocado elige como blanco al que lo provocó, si sigue en la partida y en juego. Si no, vuelve al más cercano.
- **Vista:**
  - Aura roja que late alrededor del guerrero en furia.
  - Marca roja sobre los enemigos y jefes provocados por ese jugador.
  - Insignia `🔥Ns` en la casilla Q mientras dura la furia.
- `tools/classBot.mjs` anota cuántas fotos ve la furia activa.
- **Pruebas** en `warrior.test.ts`:
  - lanzamiento, radio, maná y recarga;
  - bloqueo sin maná;
  - +10 % de daño y 5 s de duración;
  - curación al matar;
  - el enemigo provocado persigue al que lo provocó;
  - la partida dirige el golpe al que provocó;
  - el jefe final se provoca pero no se aturde.

### Cambiado
- El champi y el mazazo calculan el daño con `warriorDamage` (`warrior/shared.ts`), que suma la furia.

### Pendiente
- **Armadura durante el lanzamiento:** el juego aún no tiene un sistema de interrupciones para ninguna clase, así que todavía no hace nada.
- El aura y las marcas no se revisaron a ojo dentro de una sala de combate. El bot contra el servidor sí vio la furia activa (149 fotos), con 0 errores.

---

## [0.18.1] — alpha 0.18.1 — 2026-12-08

Segunda fase del **Guerrero inca**: el mazazo en línea (clic derecho) y el estado **vulnerable**. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Mazazo en línea (clic derecho)** en `sim/classes/warrior/slam.ts`.
  - **Preparación:** 0,3 s, quieto. Después golpea el suelo en una línea de 256 × 64 px (4 baldosas por 1) hacia donde apuntaba al apretar.
  - **Al golpear:** queda quieto 250 ms más mientras termina el golpe, sin ataque básico durante todo el mazazo. Se puede volver a usar al terminar, más 54 ms (25 % del golpe de la espada).
  - **Según la distancia a la cabeza del mazo** (el final de la línea):
    - El aturdimiento va de 0,5 s junto al guerrero a 1,5 s en la cabeza.
    - En la cabeza (los últimos 64 px), el daño es ×1,5.
    - Fuera de la cabeza, el daño es el normal, sin empuje.
  - **Vulnerable:** todo lo que toca queda vulnerable mientras dure su aturdimiento.
  - **Jefes:** reciben daño, aturdimiento y vulnerable. El jefe final (Amaru) recibe el daño y el vulnerable, pero no se aturde.
  - Da maná si acierta, como la espada, y golpea los mecanismos de los acertijos en la cabeza del mazo.
  - Cifras en `BALANCE.warrior.slam`.
- **Estado vulnerable:** recibe ×1,25 de daño (`BALANCE.status.vulnerableDamageMult`). Es la etiqueta `dano.vulnerable` en `rules/status.ts` y el estado `vulnerable` en `statusCatalog.ts`. Sirve para enemigos, jefes y cualquier objetivo con estados.
- **Estados del jefe** (`SimBoss.status`, viaja en la foto):
  - `stunBoss`: aturde al jefe, que se queda quieto, corta su ataque en curso y no ataca. No aturde al jefe final ni a un jefe fuera de combate (minijuego, vulnerable o derrotado).
  - `makeBossVulnerable`: lo deja vulnerable.
- **Vista:**
  - Mientras se prepara se marca la línea, que se llena hacia el golpe, con la cabeza del mazo en dorado, y el champi sube por detrás.
  - Al golpear, el suelo se agrieta en zigzag a lo largo de la línea (efecto `slamCrack`) y la pantalla tiembla.
  - Los enemigos vulnerables se ven morados.
  - El jefe aturdido tiene estrellas que giran, y el jefe vulnerable un anillo morado.
- `tools/classBot.mjs` cuenta la preparación y el golpe del mazazo en línea del guerrero.
- Tests en `warrior.test.ts`: aturdimiento y daño según la distancia, la línea que toca o no, quieto durante el mazazo, el vulnerable ×1,25, la espera para reutilizarlo, el jefe aturdido (quieto y sin disparar) y el jefe final sin aturdir.

### Cambiado
- La línea de controles y la descripción del guerrero nombran el mazazo en línea.

---

## [0.18.0] — alpha 0.18 — 2026-12-08

Primera fase del **Guerrero inca** (`mejoras/Guerrero inca.md`, plan en `mejoras/Plan_Guerrero_Inca_0.18.md`): la clase base con su champi. Sus habilidades llegan en las fases 0.18.1–0.18.5. Rama `guerrero-0.18`. Todas las cifras son de prueba.

### Añadido
- **Clase `guerrero`** en `classCatalog.ts`: 140 de vida, 32 de daño base (+35 % sobre el caballero), velocidad 230 y 80 de maná. Se puede elegir en el lobby.
- **Champi (clic / J):** combo de 2 mazazos iguales, de derecha a izquierda (`sim/classes/warrior/champi.ts`).
  - Cada golpe espera 290 ms (35 % más lento que los 215 ms de la espada).
  - El alcance es de 95 px y el medio arco de 1,24 rad: los dos, 35 % más grandes que los de la espada.
  - **Punto dulce:** la cabeza del mazo, desde 60 px del guerrero, pega ×1,3, también al jefe.
  - Empuja con 362, un 25 % más que la espada (290).
  - Igual que la espada: un pequeño impulso hacia adelante, maná por golpe acertado, y golpea a los jefes, los tótems y los mecanismos de los acertijos. Con la piedra del Amaru en la mano, la lanza.
- Cifras en `BALANCE.warrior.champi` (`balanceConfig.ts`).
- **Sus 4 habilidades en el catálogo**, con sus cifras de prueba: Provocar [Q], Giro [R], Castigo [F] y Salto del Inti [X], la definitiva. Están marcadas como no hechas (`implemented: false`).
  - El Salto pide la barra de maná llena: el plan decía 100 de maná, pero el guerrero solo tiene 80.
- **Vista** (`game/classes/WarriorKit.ts`): el champi en la mano (mango de madera y cabeza estrellada de bronce), que barre de derecha a izquierda en cada mazazo. El efecto `maceArc` dibuja una banda de piedra con la cabeza del mazo en dorado.
- **Sprite LPC** (`tools/lpc/compose-warrior.mjs` → `public/lpc/warrior.png` y `warrior.json`): piel morena, unku dorado, falda y faja rojas, llautu (cintillo rojo), orejeras, collar y brazaletes de oro, y sandalias. Los créditos de las 11 capas nuevas están en `CREDITS.txt`.
- `tools/classBot.mjs`: un segundo argumento elige la clase del invitado (`node tools/classBot.mjs 25 guerrero`).
- Tests en `warrior.test.ts`: estadísticas, el combo de 2 golpes con su espera, el punto dulce, el empuje, el alcance, y que no se ofrecen ni se otorgan habilidades sin hacer.

### Cambiado
- **Habilidades sin hacer:** `choosableSkillsOf` solo da las que ya están hechas, y la definitiva solo se otorga al nivel 10 si está hecha (`isSkillImplemented`).
- **Subir de nivel:** una elección de habilidad solo se suma si queda alguna para elegir. Si no, el panel de elección se abriría vacío y no se puede cerrar.
- `startComboSwing` (`sim/player/state.ts`) recibe el combo (golpes y esperas). Por defecto sigue siendo el de 3 golpes de la espada.
- Tests: `lobby.test.ts` cuenta 3 clases (el cuarto jugador entra sin clase). `classes.test.ts` pide 3 habilidades elegibles por clase en el catálogo, y que solo se ofrezcan las hechas.

### Pendiente
- **Armadura de casteo:** hoy ningún golpe interrumpe a ninguna clase, así que todavía no hay nada que proteger. Importará con el mazazo en línea y el giro, que se preparan quietos (0.18.1 y 0.18.3).
- Clic derecho (mazazo en línea y vulnerable): fase 0.18.1.

---

## [0.17.0] — alpha 0.17 — 2026-12-08

Salas XL con entradas por varios lados: el último punto de mapa de `mejoras/mejoras4.md`. Antes todas las puertas de una sala XL estaban en su celda ancla, y donde una celda extra tocaba otra sala solo había pared. Rama `salas-xl-0.17`. El protocolo sigue en 9 (el mapa sale de la semilla en el cliente y en el servidor).

### Añadido
- **Puertas en las celdas extra de las salas XL.** Si una celda extra toca otra sala de combate o la de inicio, ahí se abre una puerta entre las dos (`connectXlCells` en `rules/dungeonGenerator.ts`). Así se entra a la XL desde distintas posiciones.
  - Una sola puerta por par de salas.
  - Nunca hacia el jefe, el tesoro, los acertijos, el santuario ni la secreta: siguen siendo callejones con una puerta.
  - Se agregan después de elegir los tipos de sala, así el jefe y los callejones no cambian. Van antes de repartir las hojas clave, para que cada hoja quede en el camino más corto del mapa final.
  - Con la frecuencia normal de salas XL, en 400 mapas la mitad de las XL (149 de 292) gana al menos una puerta, con 172 puertas nuevas en total.
- `DungeonRoom.cellDoors`: las puertas de las celdas que no son la ancla (de la XL, o de una XL vecina). Las de la ancla siguen en `doors`.
- `roomDoorSlots(room)` da todas las puertas de una sala y `doorAt(room, dx, dy, dir)` la de un lado de una celda.
- Tests:
  - `xlRooms.test.ts`: las puertas nuevas son simétricas, una por par de salas y solo entre salas de combate o la de inicio. Cada puerta está en el borde de su celda, y se entra junto a ella.
  - `matchFlow.test.ts`: se cruza la puerta de una celda extra, se aparece en esa celda y se vuelve por la misma puerta.

### Cambiado
- **Terreno y vista.** Muros y puertas (`sim/room/terrain.ts`) y su dibujo (`scenes/play/RoomView.ts`) ponen la puerta de cada celda con `doorAt`, no solo en la ancla.
- **Llegada a la sala.** `roomEntryPoint` y `goToRoom` (`sim/run/matchFlow.ts`) reciben la sala de la que se viene. Con ella el grupo aparece junto a la puerta correcta aunque esté en otra celda de la XL.
- **Minimapa y mapa completo.** `HudScene` dibuja los pasillos desde la celda de cada puerta.
- **Recorrido del mapa.** El cálculo de distancias, las salas que se descubren al entrar y `pathFromStart` (las flechas hacia el jefe) usan todas las puertas.
- `rules.test.ts`: la simetría y el alcance de todas las salas cuentan también las puertas de las celdas.
- `xlRooms.test.ts`: el test que pedía el mismo grafo de puertas con y sin salas XL ahora compara solo las puertas del árbol.

### Verificación
- 430 tests pasan, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra el servidor de prueba, con la semilla `XLDEMO51`:
  - la sala de inicio tiene una puerta al sur que da a la celda superior derecha de una sala XL en L;
  - al cruzarla se entra a la L por esa celda (x = 1432), no por la ancla;
  - la puerta se cierra con los enemigos y se abre al limpiar;
  - de vuelta por la misma puerta se llega a la sala de inicio junto a su puerta sur.
  - Sin errores en el servidor; en la consola solo el 401 conocido.

## [0.16.3] — alpha 0.16.3 — 2026-12-08

Pistolero morochuco v3, fase 4 de 4 (`mejoras/Plan_Pistolero_v3_0.16.md`): la pasiva Mostazero. Es el punto A5 de `Pistolero morochuco v3.md` y cierra la parte A de la especificación. Rama `pistolero-0.16`. El protocolo sigue en 9.

### Añadido
- **Pasiva Mostazero (A5).** Es la única pasiva de la clase.
  - Tras 3 s sin disparar y sin recibir golpes (`mostazero.idleMs`), el revólver se recarga solo. Entra 1 bala cada 185 ms hasta llenar el tambor (`mostazero.bulletMs`, la recarga normal de 1110 ms repartida en 6).
  - "Disparar" es todo lo que gasta balas: el revólver, el Full shot, el Fanning y el Dead Eye. Lanzar monedas y el qorilazo no cuentan.
  - Cualquier golpe hostil cuenta, aunque no quite vida: por inmunidad o con la vida infinita de depuración.
  - Disparar o recibir un golpe corta la recarga pasiva y la espera de 3 s empieza de nuevo. Las balas que ya entraron se quedan, y se puede seguir disparando mientras recarga.
  - No corre durante la recarga normal (con el tambor vacío).
  - Aviso: con la primera bala de cada recarga pasiva aparece "Mostazero" sobre el jugador, y al llenarse el tambor suena la recarga.
- El estado del revólver (`GunState`) tiene los campos `idleMs`, `passiveMs` y `passiveBullets`, que viajan en la foto con el revólver. `idleMs` se detiene en 3000 para no cambiar en cada foto.
- En `rules/gunslinger.ts`, `tickMostazero` y `resetIdle`. `spendAmmo` llama a `resetIdle`.
- Los kits pueden enterarse de un golpe hostil con `onHostileHit`, que es opcional. La partida lo llama en cada golpe al jugador.
- Tests:
  - la espera de 3 s y luego 1 bala cada 185 ms hasta llenar el tambor;
  - disparar o recibir un golpe corta la pasiva;
  - la pasiva no corre durante la recarga normal;
  - en la simulación: el revólver se recarga solo, el aviso sale una vez por recarga, disparar la corta y al llenarse suena la recarga;
  - en la partida: un golpe hostil con vida infinita no quita vida pero corta la pasiva.
- `tools/classBot.mjs` cuenta las fotos con balas de la pasiva (`mostazero`).

### Cambiado
- La descripción del pistolero en la elección de clase menciona la pasiva.

### Verificación
- Pasan los 427 tests, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra un servidor de prueba aparte (puerto 3005):
  - **Campamento:** después de 3 disparos, el tambor se quedó en 3 hasta unos 3,2 s después del último tiro. Luego entraron las balas una a una (4, 5 y 6, cada ~185 ms) y apareció "Mostazero" con la primera.
  - **Disparo en medio de la pasiva:** un disparo justo cuando entró la primera bala la cortó. El tambor quedó en 3 y la pasiva volvió a empezar unos 3,2 s después de ese disparo.
  - **Sala con 3 enemigos:** con vida infinita y 8 s sin disparar, los golpes cortaron la espera 18 veces y el tambor se quedó en 3.
  - La tarjeta del pistolero en la elección de clase muestra la pasiva sin desbordarse.
- `tools/classBot.mjs`: todas las habilidades de las dos clases, sin errores (750 fotos en 25 s). La pasiva se vio en 267 fotos del pistolero.

## [0.16.2] — alpha 0.16.2 — 2026-12-08

Pistolero morochuco v3, fase 3 de 4 (`mejoras/Plan_Pistolero_v3_0.16.md`): el Dead Eye se potencia con una racha de monedas acertadas. Es el punto A4 de `Pistolero morochuco v3.md`. Rama `pistolero-0.16`. El protocolo sigue en 9.

### Añadido
- **Racha de monedas (A4).** Es un contador por jugador, de 0 a 3 (`deadEye.streakMax`).
  - **Acierto:** suma 1 cada moneda que una bala parte o hace explotar. También cuentan las que parte una mitad al saltar y las que hace explotar una explosión del Full shot: una cadena de 2 monedas suma 2.
  - **Falla:** una moneda que cae sin que le den reinicia la racha. Si la racha no estaba en 0, aparece "racha ✕" en gris donde cayó.
  - Las monedas que se descartan al cambiar de sala no cuentan como falla.
- **Dead Eye con racha.**
  - Con racha de 1 a 3, cada tiro gasta 1 bala en vez de 2, así que las balas impares también sirven. Cada tiro sigue costando 1/3 del maná máximo.
  - Con la racha en 3 se suma un tiro gratis, sin bala ni maná, hasta 4 tiros.
    - Va al final: solo se usa si el reparto necesita más tiros que los pagados.
    - Necesita al menos un tiro pagado, porque el Dead Eye sigue dependiendo de tener balas y maná.
    - Se ve en dorado: la línea del tiro y el daño.
  - Al disparar, la racha se gasta. Si el Dead Eye termina sin objetivos, no se gasta.
- **HUD:** la ranura [X] muestra la racha con puntos: ○○○, ●○○, ●●○ y ●●●.
- El estado del pistolero tiene el campo `coinStreak`, que viaja en la foto, y los tiros pendientes del Dead Eye llevan `free`.
- En `rules/gunslinger.ts`, las funciones puras `deadEyeBudget` (tiros pagados, tiros gratis y balas por tiro) y `addCoinStreak`.
- Tests:
  - sin racha, 2 balas por tiro; con racha, 1 bala por tiro; con racha 3, un tiro gratis; sin balas o sin maná, ninguno;
  - la racha sube de 1 en 1 hasta 3;
  - en la simulación, la cadena de monedas y el Full shot suman a la racha hasta el tope;
  - una moneda que cae reinicia la racha, y cambiar de sala no;
  - Dead Eye con racha 3: 4 tiros con el último gratis, 3 balas y todo el maná gastados, y la racha en 0;
  - con racha 1 y 3 balas dispara 3 tiros, y sin objetivos la racha no se gasta;
  - réplica: la racha llega a la copia del navegador.
- `tools/classBot.mjs` cuenta las fotos con racha (`racha`).

### Cambiado
- Las descripciones del Dead Eye y del Coin Shot en la elección de habilidad.

### Verificación
- Pasan los 422 tests, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra un servidor de prueba aparte (puerto 3005), con el pistolero en el piso 1:
  - La ranura [X] empezó en ○○○.
  - Una cadena de 2 monedas la dejó en ●●○, y una moneda que cayó sola la volvió a ○○○ con "racha ✕".
  - Una cadena de 3 monedas la llenó: ●●●.
  - En una sala con 5 enemigos, con 3 balas y racha 3, disparé el Dead Eye a media canalización. Salieron 4 tiros: 3 en rojo (-36) y el cuarto, gratis, en dorado (-32). Gastó las 3 balas, empezó a recargar y la racha volvió a ○○○.
  - El gasto de maná no se pudo ver ahí porque estaba activo el maná infinito; lo cubren los tests.
- `tools/classBot.mjs`: todas las habilidades de las dos clases, sin errores (752 fotos en 25 s). El bot no le apunta a las monedas, así que no arma rachas.

## [0.16.1] — alpha 0.16.1 — 2026-12-08

Pistolero morochuco v3, fase 2 de 4 (`mejoras/Plan_Pistolero_v3_0.16.md`): las monedas se encadenan y el Full shot las hace explotar. Son los puntos A6 y A3 de `Pistolero morochuco v3.md`. Rama `pistolero-0.16`. El protocolo sigue en 9.

### Añadido
- **Moneda con moneda (A6).** Cuando una bala parte una moneda y hay otra moneda en el aire a 380 px o menos (`coin.seekRadius`), una mitad salta primero a esa moneda. Es la prioridad 1: las monedas antes que los enemigos.
  - Al llegar, la parte con su daño ×1,25 (`coin.chainMult`), y aparece "×1.25" en naranja.
  - La última moneda de la cadena se parte hacia los enemigos, como siempre.
  - El multiplicador por tiempo cuenta una sola vez: el de la primera moneda.
  - En el camino, la mitad que salta atraviesa enemigos, rocas y mecanismos.
- **Full shot sobre monedas (A3).**
  - Si la bala cargada da en una moneda, la moneda explota con el daño del Full shot por su multiplicador, que aparece en naranja. Con la carga 2, la explosión se repite.
  - Toda explosión del Full shot hace explotar las monedas que alcanza, con el mismo daño y en cadena.
- Las mitades pueden tener como objetivo otra moneda (`{ coin: id }` en `BulletTarget`). Viaja en la foto como cualquier otro campo.
- Tests:
  - la mitad salta a la otra moneda y la parte con +25 %, y el enemigo recibe el daño exacto esperado;
  - el Full shot hace explotar la moneda con su multiplicador, y esa explosión hace explotar a la moneda de al lado pero no a la lejana;
  - réplica: la mitad que va hacia una moneda llega igual a la copia del navegador.
- `tools/classBot.mjs` cuenta las fotos con mitades que saltan (`salto`).

### Cambiado
- Las descripciones del Coin Shot y del Full Shot en la elección de habilidad.

### Verificación
- Pasan los 416 tests, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra un servidor de prueba aparte (puerto 3005), con el pistolero en el campamento:
  - **Cadena de monedas:** dos monedas en el aire a unos 75 px y un disparo a la que brillaba. Salió ×2.25 en blanco y ×1.25 en naranja en la otra, y hubo 3 mitades sueltas: una de la primera moneda y dos de la segunda.
  - **Full shot:** de carga 1, a la moneda que brillaba. Salió ×2.25 en naranja y las dos monedas desaparecieron juntas 243 ms después de soltar [Q], antes de que la segunda cayera sola.
- `tools/classBot.mjs`: todas las habilidades de las dos clases, sin errores (751 fotos en 25 s). El bot no le apunta a las monedas, así que no arma cadenas.

## [0.16.0] — alpha 0.16 — 2026-12-08

Pistolero morochuco v3, fase 1 de 4 (`mejoras/Plan_Pistolero_v3_0.16.md`): el Fanning rebota y sale al azar en un cono más cerrado. Son los puntos A1 y A2 de `Pistolero morochuco v3.md`. Rama nueva `pistolero-0.16`, creada desde `main`. El protocolo sigue en 9.

### Añadido
- **Las balas del Fanning rebotan.**
  - Rebotan en muros, rocas, puertas cerradas y el borde de la sala, hasta 2 veces cada una (`fanning.maxBounces`).
  - Invierten el eje con el que chocan, o los dos si entran de esquina. Cada rebote saca chispas.
  - El rebote no alarga el alcance (300 px en total) ni cambia el daño.
- **El Fanning y las monedas.** Si una bala del abanico toca una moneda, la parte como un disparo normal: las mitades salen con el multiplicador de la moneda. La bala rebota en la moneda y sigue, sin gastar uno de sus 2 rebotes.
- Campo `bounces` en las balas del jugador. Viaja en la foto junto con las balas.
- Tests:
  - el cono al 35 %, con ángulos al azar que se repiten con la misma semilla;
  - las balas que rebotan en una roca hieren a un enemigo que está detrás del jugador;
  - entre dos rocas, cada bala gasta sus 2 rebotes y se detiene;
  - la bala parte la moneda y sigue sin gastar rebote.
- `tools/classBot.mjs` cuenta las fotos con balas del abanico que ya rebotaron (`rebote`).

### Cambiado
- **La dispersión del Fanning es al azar y más cerrada.**
  - El cono queda al 35 % del de antes: 7,7° a cada lado del cursor (antes 22°).
  - Cada bala sale en un ángulo al azar dentro del cono, en vez de repartidas parejo.
  - El azar es el de combate del servidor, con semilla, así que todos los jugadores ven lo mismo. `fanningAngles` recibe la fuente de azar.
- La descripción y el rol del Fanning en la elección de habilidad ("Ráfaga con rebote").

### Verificación
- Pasan los 413 tests, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra el servidor, con el pistolero: [R] junto al muro izquierdo del primer cuarto del piso 1.
  - Las 6 balas llegaron al muro, rebotaron (les quedaba 1 rebote) y volvieron unos 200 px.
  - El desvío de cada bala quedó dentro del cono de 7,7°.
- `tools/classBot.mjs`: todas las habilidades de las dos clases, sin errores (750 fotos en 25 s). En 5 fotos hay balas del abanico que ya rebotaron.

## [0.15.1] — alpha 0.15.1 — 2026-12-08

Correcciones de `mejoras/mejoras4.md`: el Fanning sin cono previo y las rocas juntas dibujadas como una sola. Rama `latencia-0.15`. El protocolo sigue en 9.

### Añadido
- **Rocas juntas con dibujo combinado.** Cada roca revisa si tiene otra pegada arriba, a la derecha, abajo o a la izquierda (`rockTiles` en `sim/room/terrain.ts`). Según eso usa una de 16 piezas (`obstacle_rock_<n>` en `game/textures.ts`). En los lados con vecina, la piedra llega al borde de la baldosa y no lleva contorno ni sombra. Así dos o más rocas seguidas se ven como una sola piedra larga, en fila, en columna, en L o en bloque. La roca suelta se ve igual que antes.
- Test en `simRooms.test.ts`: las vecinas de cada roca, el tamaño de su colisión y que no quede hueco entre dos rocas juntas.

### Cambiado
- **Fanning (R) dispara al apretar.** Antes había que mantener [R] para ver el cono y soltar para disparar. Ahora se apreta y sale el abanico hacia el cursor, sin mostrar el cono y sin frenar al jugador mientras apunta. Se quitó el estado `fanAiming` de la simulación, de la foto de red y de la vista. Su descripción en la elección de habilidad cambió.
- **La colisión de las rocas juntas llega hasta el borde de la baldosa** en los lados con vecina. Antes quedaban 4 px de hueco entre dos rocas en fila y 12 px entre dos en columna. Ahora coinciden con el dibujo combinado. Las rocas sueltas miden lo mismo que antes (60 × 52).
- `tools/classBot.mjs` reconoce el Fanning por su tiempo de espera, porque ya no existe el momento de apuntar.

### Verificación
- 410 tests pasan, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, contra el servidor, con el pistolero:
  - en la sala XL "Damero de Piedra" del piso 1 los dos pares de rocas juntas se ven como una sola piedra larga cada uno;
  - las 16 piezas se revisaron sueltas y armadas en fila, columna, L y bloque de 2 × 2, sin cortes entre baldosas;
  - [R] vacía el tambor apenas se aprieta, sin cono. A los 120 ms ya hay 3 balas en el aire y el tambor está en 0, con [R] todavía apretada;
  - sin maná, el aviso sale al apretar.
- `tools/classBot.mjs`: todas las habilidades de las dos clases llegan a la copia del navegador, con 0 errores (751 fotos en 25 s).

## [0.15.0] — alpha 0.15 — 2026-12-08

Latencia, fase L2 (`mejoras/Plan_Latencia.md`): **el servidor pasa de 20 a 30 ticks por segundo**. Rama nueva `latencia-0.15`, creada desde `main`. El juego no cambia: la simulación sigue dando pasos de 60 Hz, ahora de a 2 por tick en vez de 3. El protocolo sigue en 9, y un navegador viejo funciona con el servidor nuevo.

### Cambiado
- **30 ticks por segundo** (`SERVER_TICK_HZ`). Un comando espera a lo más ~33 ms a que el servidor lo aplique (antes 50), y cada foto sale 30 veces por segundo.
- **El ritmo vive en un solo lugar**, `src/net/tickRate.ts` (`SERVER_TICK_HZ` y `SIM_STEPS_PER_TICK`). De ahí salen:
  - los pasos por tick de la partida en el servidor (`matchRunner.ts`);
  - la fila de comandos en espera, que sigue siendo un tick (ahora 2 comandos en vez de 3);
  - el retraso del dibujo en el navegador, que va un tick detrás de la última foto (ahora 2 pasos, unos 33 ms, en vez de 50);
  - el tope para ponerse al día tras una pausa (~200 ms);
  - las herramientas de medición.
- **`tools/lagBench.mjs` mide todos los comandos.** Antes medía solo el último de cada tick, que es el que menos espera, y por eso daba números más bajos (en la 0.14.6 decía 27 ms; con la medida justa eran 43).

### Eliminado
- `SIM_STEP_MS_SERVER` en `sim/world.ts`: nadie la usaba y decía 20 ticks.

### Medido (en la PC de desarrollo)
| | 20 ticks/s (0.14.8) | 30 ticks/s (0.15.0) |
|---|---|---|
| Retraso de entrada sin red | 43 ms | 34 ms |
| Retraso con red simulada (35 ± 15 ms por tramo) | 127 ms | 118 ms |
| Dibujo detrás de la última foto | 50 ms | 33 ms |
| Partidas de 2 que caben (tick p95 ≤ la mitad de su turno) | 25 | 25 |

- **Costo:** ~25 % más de CPU por segundo y un 50 % más de fotos (cada una de 2–4 KB). El tope de 20 partidas (`MAX_MATCHES`) se mantiene.

### Verificación
- 409 tests pasan, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- En el navegador, en solitario con `?debug=1`:
  - llegan 30 fotos por segundo, de 2 pasos cada una;
  - el campamento, el portal y la sala de inicio funcionan;
  - en una sala de combate se pelea, se limpia y las puertas se abren.
- `tools/classBot.mjs`: todas las habilidades del caballero y del pistolero llegan a la copia del navegador, con 0 errores (752 fotos en 25 s).

## [0.14.8] — alpha 0.14.8 — 2026-12-07

Escalabilidad, fase 8 (`mejoras/Plan_Escalabilidad_v0.14.md`, que la llama 0.14.7): **partir PlayScene y match.ts**. Los dos archivos más grandes del juego quedan divididos en partes con un solo trabajo cada una. Rama `escalabilidad-0.14`. No cambia el juego, el protocolo (sigue en 9) ni la red.

### Cambiado
- **`src/sim/match.ts` (579 líneas) quedó como índice** de 21 líneas. Sus partes están en `src/sim/match/`:
  - `types.ts`: `SimMatch` y sus opciones;
  - `create.ts`: crear la partida, una run nueva y empezar un piso;
  - `players.ts`: agregar, quitar y adoptar jugadores, `runOf`, `statsOf`, `classOf` y `kitOf`;
  - `rooms.ts`: entrar a una sala, sólidos, [E] y si hay combate (con `SIM_ROOMS`);
  - `commands.ts`: lo que hacen los botones de un comando y las acciones de menú;
  - `events.ts`: `applyMatchEvent` (golpes, caídos, XP, botín, secretos y el jefe);
  - `step.ts`: `stepMatch`.

  El código se movió sin cambios, y quien importaba de `sim/match` sigue igual.
- **`PlayScene.ts` bajó de 1975 a 875 líneas** (la meta era menos de 900). Ahora es un coordinador: maneja el ciclo de la escena, el flujo de la run (campamento, salas, run nueva, final) y conecta las partes, que viven en `src/scenes/play/`:
  - `RoomView.ts`: suelo, muros, puertas, rocas, pinchos, antorchas y el dibujo del campamento;
  - `InputController.ts`: teclado y mouse convertidos en comandos (con los botones guardados hasta que un paso los usa);
  - `CameraFx.ts`: la luz del jugador, la viñeta, las chispas, las sacudidas y seguir al jugador en las salas XL;
  - `SnapshotApplier.ts`: el juego por el servidor (fotos, eventos, reloj de dibujo, predicción y envío de comandos);
  - `SimEventView.ts`: los eventos de combate (golpes, caídos, compañeros, XP y efectos del jefe, de la sala y de las clases);
  - `PlayFeedback.ts`: la XP flotante, subir de nivel y sus paneles, el botín del cofre y la pista de la hoja que falta;
  - `PlayerLook.ts`: cómo se ve el jugador local (caído, parpadeo, animación, espada y escudo);
  - `hudSnapshot.ts`: lo que se manda al HUD y el título de la sala;
  - `debugKeys.ts`: las teclas de depuración [V] y [T].
- **`rules/telemetry.ts` pasó a `game/telemetry.ts`**: usa el reloj real y solo lo usa el navegador, así que no es una regla pura.
- Las puertas de una sala recién dibujada empiezan abiertas en el dibujo, y la partida las cierra en el mismo cuadro si corresponde. Antes el dibujo arrastraba el estado de la sala anterior. No se notaba, porque de una sala cerrada no se puede salir.

### Verificación
- 408 tests pasan, `tsc` no da errores y `npm run build` compila el cliente y el servidor.
- `tools/classBot.mjs` contra el servidor: todas las habilidades de las dos clases llegan a la copia del navegador, con 0 errores.
- En el navegador, en solitario con `?debug=1`:
  - el campamento, el portal y la sala de inicio se dibujan con sus puertas, vasijas y flechas;
  - en una sala de combate (rocas, pinchos y puertas con reja) las puertas se cierran, se pelea con ataque y Sierra, y al limpiar se abren y aparece el cofre;
  - el cofre da oro y la hoja, con su aviso;
  - morir te lleva a la sala de inicio;
  - F7 sube de nivel, y en el nivel 3 se abre el panel de habilidad;
  - el inventario y el mapa abren y cierran;
  - "siguiente piso" lleva al campamento del piso 2 con el aviso de las hojas nuevas;
  - al recargar la página en plena partida, se retoma donde estaba.
- En cooperativo, con un bot que se une por código:
  - se ve al compañero y su vida en el panel de grupo;
  - con el inventario abierto, el grupo se sigue dibujando;
  - cuando el bot se va, aparece "salió de la partida".

## [0.14.7] — alpha 0.14.7 — 2026-12-07

Escalabilidad, fase 7 (`mejoras/Plan_Escalabilidad_v0.14.md`; era la 0.14.6, que se usó para la latencia): **capacidad del servidor**. Ahora el servidor tiene topes, avisa cuando una partida se pone lenta y muestra sus cifras. Además, sabemos cuánto aguanta. Rama `escalabilidad-0.14`. No cambia nada del juego. El protocolo sigue en 9.

### Añadido
- **Topes de capacidad**, configurables con variables de entorno en Railway:
  - `MAX_PLAYERS_ONLINE`: jugadores conectados a la vez (por defecto **80**). Si se llega al tope, quien entra ve "El servidor está lleno: hay muchos jugadores conectados. Reintentando en unos segundos…" y entra solo cuando se libera un lugar. Quien ya estaba conectado siempre puede volver, por ejemplo al recargar la página o abrir otra pestaña. El código del error es `FULL`.
  - `MAX_MATCHES`: partidas a la vez (por defecto **20**). Si se llega al tope, "Empezar" responde "El servidor está lleno: hay muchas partidas en curso. Intenta en un rato." (`SERVER_FULL`). Las salas que siguen en el lobby no cuentan.
- **Aviso de tick lento.** Si un tick de una partida tarda más de 10 ms, queda en el registro esta línea: `[juego] partida XXXXX: tick lento N ms (presupuesto 10 ms, J jugadores)`. Sale como mucho una vez cada 10 s por partida.
- **`/api/status`** ahora da también `game`. Ahí aparecen los jugadores, las salas y las partidas. También el tick por partida, en promedio y el peor reciente. Además, los bytes de cada foto, los topes y el ping. Son solo números: no muestra ids ni códigos de sala.
- **Huella de los datos del juego** (`vite.dataHash.mjs`). Es un resumen de `src/data/`, donde están las salas, las habilidades, los objetos y el balance. Vite la pone en el navegador y en `dist-server`, y viaja en el `hello`. Si no coincide con la del servidor, el servidor responde `VERSION` ("recarga la página"), igual que con un protocolo viejo. Así un navegador con datos viejos no simula distinto que el servidor. En desarrollo y en los tests vale `'dev'` y no se compara.
- **`tools/loadTest.mjs`** (`npm run bench:load`). Es la prueba de carga:
  - levanta el servidor real en su propio proceso;
  - va sumando partidas de 2 bots (caballero y pistolero) en combate en el primer piso;
  - mide el tick con todas las partidas.

  Con `LOAD_PROF=carpeta` guarda también un perfil de CPU del servidor.
- Tests del servidor:
  - otra huella, o ninguna, da `VERSION`;
  - el tercer jugador recibe `FULL`, y el que ya estaba vuelve aunque esté lleno;
  - la segunda partida recibe `SERVER_FULL`;
  - se comprueban las cifras de `stats()` y que el aviso de tick lento sale una sola vez.

### Cambiado
- `lastTickMs` (el "tick" del ping y de la línea `[red]`) ahora es **por tick**. Antes, si el servidor se ponía al día con varios ticks en una vuelta, los sumaba.
- `coopBot`, `classBot` y `lagBench` mandan la huella en el `hello`.
- El `Dockerfile` copia `vite.dataHash.mjs` para compilar. Va junto a los `vite.config` y no en `tools/`, porque `tools/` no entra en la imagen de Railway.

### Corregido
- El navegador descartaba un error con un código que no conocía. Ahora acepta `FULL`, y por eso el aviso de "servidor lleno" se ve.

### Medición (`node tools/loadTest.mjs 40 8`, PC de desarrollo, 2 corridas)

| Partidas (jugadores) | Tick total p50 | Tick total p95 | Tick por partida | Memoria |
|---|---|---|---|---|
| 10 (20) | 6,7 ms | 10,5 ms | 0,7 ms | 120–130 MB |
| 20 (40) | 12,4 ms | 19–20 ms | 0,65 ms | 220 MB |
| 25 (50) | 15 ms | 21–25 ms | 0,6 ms | 225 MB |
| 30 (60) | 19 ms | **30–42 ms** | 0,65 ms | 235 MB |

- Un tick tiene 50 ms (20 por segundo). Tomamos como límite sano 25 ms, para dejar la mitad libre a la API y al envío. Con ese límite, **caben ~25 partidas de 2 (50 jugadores) en esta PC**. Los topes por defecto (20 partidas, 80 conectados) dejan margen.
- Railway puede ser más lento o más rápido que esta PC. Para ajustar `MAX_MATCHES` hay que mirar `/api/status` y la línea `[red] … tick` de los Logs.
- Según el perfil de CPU, lo que más cuesta es **armar la foto**: revisar en cada tick si la mazmorra cambió (`dungeonKey` y `toWire` en la réplica). Simular cuesta menos. Si hace falta más capacidad, ese es el primer arreglo, y no cambia el protocolo.

### Verificación
- Pasan 401 tests y `tsc` no da errores.
- En el navegador:
  - el `hello` lleva la huella y el servidor lo acepta;
  - una huella vieja recibe "recarga la página";
  - con un servidor de prueba con tope de 1 jugador ocupado por un bot, el lobby mostró "El servidor está lleno… Reintentando". Al sacar al bot, el navegador entró solo;
  - la partida corre normal y `/api/status` muestra su costo.

## [0.14.6] — alpha 0.14.6 — 2026-12-07

Latencia, fase L1 (`mejoras/Plan_Latencia.md`): **menos retraso entre apretar un botón y que el servidor lo aplique**. Rama `escalabilidad-0.14`. Sin cambios de juego. El protocolo sigue en 9: el ping acepta un campo opcional y un navegador viejo sigue funcionando. La fase de capacidad del servidor del plan de escalabilidad pasa a ser la 0.14.7.

### Cambiado
- **El navegador manda cada comando apenas se genera** (`queueNetCommands` en `PlayScene.ts`). Antes juntaba 3 (hasta 50 ms de espera). Ahora son ~60 mensajes chicos por segundo, dentro del límite del servidor (120).
- **El servidor mira el reloj cada 4 ms** (antes cada 25 ms). El tick sale casi justo a su hora (`gameServer.mjs`).
- **Fila de comandos en espera de 6 a 3** (`MAX_QUEUED_COMMANDS`, un tick). Tras un tirón de la red, el retraso vuelve antes a lo normal. Lo apretado en los descartados sigue pasando al siguiente.

### Añadido
- **El servidor sabe el ping de cada jugador.** El navegador manda en cada ping el último ida y vuelta que midió (`rtt`), y `stats().ping` da la mediana, el p95 y el máximo. Cada minuto, si hay jugadores, queda una línea en el registro (en Railway, la pestaña Logs):
  `[red] jugadores N · ping mediana X ms · p95 Y ms · máx Z ms · tick T ms`.
  Con esto se decide si hace falta cambiar de región o de proveedor (fase L3 del plan).
- `tools/lagBench.mjs`: levanta el servidor real en un puerto libre y mide el retraso de entrada (comando generado → aplicado y de vuelta en una foto), sin red y con red simulada.
- Test del servidor: el ping con `rtt` llega a las estadísticas, y uno imposible no cuenta.

### Medición (`node tools/lagBench.mjs 10`, retraso de entrada, promedio)

| Caso | Antes (0.14.5, de a 3) | Ahora (0.14.6, de a 1) |
|---|---|---|
| Sin red | 68 ms | **27 ms** (−41) |
| Red simulada 35±15 ms por tramo (~70 ms de ida y vuelta) | 173 ms | **111 ms** (−62) |

Con red, el juego agregaba ~100 ms sobre el ida y vuelta; ahora agrega ~40 ms. El movimiento propio ya se veía al instante (predicción): la mejora se nota en ataques, golpes y habilidades.

### Verificación
- 398 tests pasan y `tsc` no da errores.
- En el navegador:
  - sale 1 comando por mensaje, 60 por segundo, y el ping lleva su medida;
  - se camina, se entra al piso y se usan las habilidades (la Sierra se ve volando);
  - el registro del servidor muestra la línea `[red]`.

---

## [0.14.5] — alpha 0.14.5 — 2026-12-07

Escalabilidad, fase 6: **un módulo único por clase** (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego ni de protocolo: lo que viaja pesa lo mismo que en la 0.14.4.

### Añadido
- **Registro de clases de la simulación** `SIM_CLASSES` (`src/sim/classes/registry.ts`). Cada clase es un módulo con `createKit` (su kit) y `net` (qué viaja de su estado). `createPlayerKit` y la réplica pasan por aquí.
- **Registro de vistas** `CLASS_VIEWS` (`src/game/classes/registry.ts`). Lo usa `createClassKit`.
- **Qué viaja de cada kit, declarado**: `KNIGHT_NET` y `GUNSLINGER_NET` (`satisfies Record<SimFields<T>, NetRole>`). Un campo nuevo en `KnightSim` o `GunslingerSim` no compila hasta decidir si viaja. `SimFields<T>` (en `net/delta.ts`) son los campos de datos sin métodos ni `ctx`.
- `PlayerKitSim.sim`: el estado de la clase es parte del contrato del kit.
- `src/__tests__/classRegistry.test.ts` (3 tests): cada clase del catálogo tiene simulación, red y vista; la declaración cubre todo el estado; y con todas las habilidades en uso, el estado de cada kit llega igual al navegador.
- `tools/classBot.mjs`: dos bots (caballero anfitrión y pistolero) contra el servidor real. Suben de nivel con depuración, eligen y usan todas las habilidades, y arman su copia con las fotos como el navegador. El bundle del servidor exporta `applySnapshot` para esto.
- Guía `arquitectura-juego-modular.md`: lista "Crear una clase nueva" paso a paso.

### Cambiado
- **Una habilidad por archivo.**
  - Caballero (`src/sim/classes/knight/`): `index.ts` (estado, consultas, `tryCast`, `step`), `embiste.ts`, `sierra.ts`, `tajo.ts`, `juicio.ts`, `sword.ts` (combo de espada), `shield.ts` (escudo), `kit.ts`, `shared.ts` y `common.ts`.
  - Pistolero (`src/sim/classes/gunslinger/`): `index.ts`, `revolver.ts`, `qorilazo.ts`, `fullShot.ts`, `fanning.ts`, `coinShot.ts`, `deadEye.ts`, `kit.ts`, `shared.ts` y `common.ts`.
  - El código de cada habilidad es el mismo: pasó de métodos a funciones que reciben el estado.
- `sim/player/playerKit.ts` queda con lo común a todas las clases: `KitEnv`, `PlayerKitSim` y el contexto de las habilidades.

### Eliminado
- Los dos `KIT_FACTORIES` (simulación y navegador) y los `as unknown as { sim }` de `replica.ts`.
- `src/sim/classes/knight.ts` y `gunslinger.ts`. Las importaciones de `classes/knight` y `classes/gunslinger` siguen funcionando: ahora apuntan a la carpeta.

### Verificación
- 398 tests pasan y `tsc` no da errores. `npm run bench:net` da lo mismo que la 0.14.4 (combate con 4 jugadores: 3,8 KB; jefe con 4: 2,0 KB).
- Contra el servidor real con dos jugadores (`tools/classBot.mjs`): todas las habilidades de las dos clases llegaron a la copia del cliente sin errores. Caballero: embiste, sierra, carga del Tajo, ondas y Juicio. Pistolero: balas, qorilazo, carga de Full shot, abanico, monedas, Dead Eye y recarga.
- En el navegador solo se comprobó que el cliente compila y se conecta. El panel no dibujaba cuadros (estaba en segundo plano), así que no se vieron los efectos en pantalla.

### Sin hacer (a propósito)
- Ids numéricos en la red. El tamaño ya cumple la meta y queda para cuando haga falta.

---

## [0.14.4] — alpha 0.14.4 — 2026-12-07

Escalabilidad, fase 5: **réplica declarada** (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego. **Protocolo 9** (los navegadores abiertos deben recargar).

### Añadido
- `src/net/delta.ts`: cada tipo de entidad **declara qué campos viajan** (`PLAYER_NET`, `ENEMY_NET`, `BULLET_NET`, `BOSS_NET`, `PICKUP_NET`, `BOMB_NET`, `BUSH_NET`): `'net'` viaja y `'local'` lo calcula el navegador (dónde se dibujaba antes: `prevX/prevY`). Al ser `Record<keyof T, NetRole>`, un campo nuevo en un enemigo, una bala o el jugador no compila hasta decidir si viaja.
- **Solo viaja lo que cambió** de cada entidad, jefe y kit (`diffWire` / `applyDelta`): un objeto parcial con `$p`, y `$u` para lo que se borró. Las listas van como `{ ids, u }`: el orden de los ids y solo las entidades nuevas o con cambios. El navegador conserva sus objetos (las vistas guardan referencias).
- Los **arbustos de la sala viajan con las entidades** (`ent.bushes`), y el mapa ya no cuenta su reloj para decidir si cambió.

### Cambiado
- La foto completa también sale al cambiar de sala (antes solo al cambiar de piso, al conectarse, tras una acción de menú y cada 40 fotos).
- `PROTOCOL_VERSION` 8 → 9.
- `tools/netBench.mjs` cuenta enemigos y arbustos con el formato nuevo.
- El test del servidor arma los jugadores de cada cliente con cada foto que llega, como el navegador.

### Medición (`npm run bench:net`, 60 ticks de combate activo, por jugador que recibe)

| Caso | Jugadores | Antes (0.14.3) | Ahora | Cambio | KB/s con deflate antes → ahora |
|---|---|---|---|---|---|
| Combate | 1 | 25,1 KB | 2,1 KB | −92% | 109 → 18 |
| Combate | 4 | 30,3 KB | 3,8 KB | **−87%** (meta −80%) | 133 → 31 |
| Combate XL | 4 | 32,0 KB | 4,5 KB | −86% | 139 → 36 |
| Jefe | 1 | 3,6 KB | 1,1 KB | −68% | 33 → 13 |
| Jefe | 4 | 6,5 KB | 2,0 KB | **−69%** (meta −40%) | 46 → 21 |

Armar la foto sigue en 0,6–0,8 ms (meta: menos de 1 ms). La foto completa no cambió (33–46 KB): la mayor parte es el mapa del piso, que va una vez al entrar a cada sala.

### Sin hacer (a propósito)
- **Ids de red numéricos:** enemigos, balas, bombas y recolectables ya usan números del mundo; los jugadores y los arbustos siguen con su texto. Con las fotos parciales los ids viajan una vez por lista (`ids`), así que el ahorro sería pequeño.
- **`kit.net`:** los kits viajan con deltas pero sin declarar sus campos; se declaran en la fase 6 (0.14.5, un módulo por clase).

### Tests
- 4 tests nuevos en `netDelta.test.ts`:
  - 120 ticks de combate con arbustos y 120 con el jefe, con 2 jugadores: la copia del navegador queda igual que la del servidor en cada tick, y el mapa va en menos de 1 de cada 4 fotos parciales;
  - un campo no declarado en un enemigo no viaja (ni `prevX`);
  - en una foto parcial solo va lo que cambió;
  - `diffWire` / `applyDelta` con campos nuevos, cambiados, anidados y borrados, sin cambiar la identidad de los objetos.
- 376 tests en verde, `npm run build` correcto. Probado en el navegador en cooperativo (bot anfitrión pistolero + invitado caballero): campamento, portal, sala de combate con arbustos (cambian de estado), enemigos y balas que se mueven sin saltos, "¡Cuarto despejado!" y el cofre de recompensa (+17 de oro en la bolsa común). Sin errores en el servidor. La sala del jefe solo se probó con tests.

---

## [0.14.3] — alpha 0.14.3 — 2026-12-07

Escalabilidad, fase 4: **medir la red antes de cambiarla** (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego ni de protocolo.

### Añadido
- `tools/netBench.mjs` (`npm run bench:net`): juega partidas en Node con el mismo `MatchRunner` del servidor, sin navegador ni sockets. Prueba combate normal, combate XL y jefe, con 1, 2 y 4 jugadores (caballeros y pistoleros con bots que caminan y atacan, con vida infinita). Mide por tick:
  - bytes de la foto y de los eventos;
  - bytes con deflate (nivel 3, sin memoria entre mensajes: el peor caso de `permessage-deflate`);
  - ms de simulación y ms para armar la foto;
  - peso de cada sección (jugadores, enemigos, balas, jefe, kits, run, salas, geometría, acertijo).
- El conteo por sección vive en la herramienta, no en `SnapshotWriter`: así el juego no cambia nada.

### Línea base (60 ticks = 3 s de combate activo, por jugador que recibe)

| Caso | Jugadores | Foto parcial | Con deflate | Foto completa | KB/s | KB/s con deflate |
|---|---|---|---|---|---|---|
| Combate | 1 | 25,1 KB | 5,5 KB | 32,8 KB | 494 | 109 |
| Combate | 4 | 30,3 KB | 6,7 KB | 38,5 KB | 598 | 133 |
| Combate XL | 4 | 32,0 KB | 7,0 KB | 46,5 KB | 634 | 139 |
| Jefe | 1 | 3,6 KB | 1,6 KB | 34,1 KB | 81 | 33 |
| Jefe | 4 | 6,5 KB | 2,2 KB | 37,5 KB | 142 | 46 |

Simular un tick tarda 0,1–0,2 ms y armar la foto 0,4–0,7 ms: el servidor va sobrado; lo que pesa es la red.

### Hallazgos
- **El mapa del piso se reenvía en cada foto mientras haya arbustos activos**: unos 22 KB de los ~30 KB (73%). El tiempo de cada arbusto (`elapsedMs`) vive dentro de `dungeon.rooms`, así que la sección `dun` "cambia" en cada tick.
- Jugadores y kits pesan unos 470 B cada uno por jugador y foto, aunque casi todo es igual entre fotos.
- La foto completa (cada 40 fotos o al entrar a una sala) pesa 33–46 KB.

### Meta de la fase 5 (0.14.4, réplica declarada)
- **Combate activo con 4 jugadores: de 30 KB a 6 KB o menos por foto parcial (−80%).** La mayor parte sale de no mandar el mapa por los tiempos de los arbustos.
- **Jefe con 4 jugadores: de 6,5 KB a 4 KB o menos (−40%)**, mandando solo lo que cambió de cada jugador, kit y bala.
- Sin subir el tiempo de armar la foto por encima de 1 ms.

---

## [0.14.2] — alpha 0.14.2 — 2026-12-07

Escalabilidad, fase 3: **registro de salas en la simulación** (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego ni de protocolo.

### Añadido
- `src/sim/room/logic/`: un archivo por tipo de sala (`start`, `combat`, `chest` para tesoro y secreta, `sanctuary`, `puzzle`, `boss`) con lo que hace en la simulación: rocas y pinchos, qué pasa al entrar, cada paso, al limpiarse, sólidos, [E], golpe de espada y si hay combate.
- `SIM_ROOMS: Record<RoomKind, SimRoomLogic>`: si se agrega un tipo de sala y no tiene su lógica, TypeScript da error.
- `ROOM_KIND_STYLE` tiene `floor`: el suelo propio de cada tipo de sala.

### Cambiado
- `match.ts` ya no pregunta `room.kind === ...`: `roomLayout`, `enterMatchRoom`, `refreshPlayerSolids`, `matchInteract`, `matchInCombat`, `stepMatch` y el golpe al acertijo piden a `SIM_ROOMS[room.kind]`.
- `useRoom` ([E] en la sala) pasa de `roomUse.ts` a `room/logic/index.ts` y lo resuelve cada sala (antes era un `if` del acertijo y un `switch`). El [E] contra el jefe vivo también va por la sala del jefe.
- `nearestPlayer` pasa de `match.ts` a `player/playerSim.ts` (lo usa la sala del jefe).
- PlayScene elige el suelo con `ROOM_KIND_STYLE[kind].floor` en vez de una cadena de `if` (se ve igual que antes).
- Ahora agregar un tipo de sala = un archivo en `room/logic/` + su fila en `SIM_ROOMS`, `ROOM_HANDLERS` y `ROOM_KIND_STYLE` + su lugar en el generador.

### Tests
- 5 tests nuevos en `simRoomRegistry.test.ts`: cada tipo de sala tiene lógica, vista y estilo; "hay combate" igual que antes; rocas y pinchos igual que antes; entrar a cada sala del piso (puertas, jefe, enemigos, secreta visible); [E] en el cofre del tesoro.
- 371 tests en verde, `npm run build` correcto. Probado en el navegador en solitario: atril de inicio, acertijo (pedestales, suelo propio y nota del pilar), sala de combate y sala XL (enemigos, puertas cerradas, "¡Cuarto despejado!" al limpiarla). La sala del jefe solo se probó con tests.

---

## [0.14.1] — alpha 0.14.1 — 2026-12-07

Escalabilidad, fase 2: **la run de cada héroe es un `HeroRun`** con dos partes a la vista (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego ni de protocolo.

### Cambiado
- `RunState` se divide en `HeroState` (lo de cada héroe: clase, nivel, XP, vida, maná, equipo puesto, habilidades) y `PartyState` (lo del grupo: oro, mochila, hojas, consumibles, bendición, piso, contadores).
- La run de cada héroe en la partida es una clase `HeroRun` con `hero` y `party`. Cada campo va a su parte con un getter/setter escrito a mano, así se ve de dónde sale cada dato. Antes se usaba `Object.defineProperty` con campos ocultos.
- `HERO_KEYS` y `PARTY_KEYS` listan los campos de cada lado. Si se agrega un campo y no se pone en su lista, TypeScript da error.
- `JSON.stringify` de un héroe da solo lo suyo. La foto de red manda la bolsa una vez y lo de cada héroe aparte (`run.hero`), y al aplicarla se actualiza `run.hero` sin cambiar el objeto.
- `match.runs` está tipado como `Record<string, HeroRun>`.

### Eliminado
- `blankRun` y los tipos `PartyKey`/`Pick` del truco anterior.

### Tests
- 5 tests nuevos en `heroRun.test.ts`: la bolsa es común y lo del héroe es de cada uno; el equipo inicial va a la mochila común sin uids repetidos; copiar o pasar a JSON un héroe no arrastra la bolsa; mismas estadísticas que una run plana; la foto de red y su aplicación.
- 358 tests en verde, `npm run build` correcto. Probado en el navegador: cooperativo con el bot anfitrión (pistolero 85/85) y un invitado caballero (100/100), cada uno con su vida y clase, sin errores en el servidor.

---

## [0.14.0] — alpha 0.14.0 — 2026-12-07

Escalabilidad, fase 1: **la partida ya no tiene "primer jugador"** (`mejoras/Plan_Escalabilidad_v0.14.md`). Rama `escalabilidad-0.14`. Sin cambios de juego.

### Eliminado
- `match.run`, `match.stats`, `match.classId` y `matchStats()`: la run, las estadísticas y la clase "del primer jugador". Con 2 a 4 jugadores eran una fuente de errores difíciles de ver, como el del invitado que veía negro en la 0.13.3.

### Cambiado
- Todo se pide por jugador: `runOf`, `statsOf` y `classOf`.
- `runOf` con un jugador que no está en la partida **lanza un error** en vez de prestar la run de otro. `statsOf` calcula las estadísticas si aún no estaban.
- `heroRuns` devuelve una lista vacía si todavía no hay jugadores. Ya no inventa una run de reserva.
- La partida se crea **sin runs**: cada héroe recibe la suya al entrar (`addMatchPlayer`), con su clase y su equipo inicial en la mochila común. Se quita el caso especial "el primero con otra clase".
- Cuando alguien se va, los demás no cambian nada. Ya no se pasa la run "del primero" al siguiente.
- El piso y "jefe final vencido" se leen y escriben en la bolsa del grupo (`match.party.floor`, `match.party.finalBossDefeated`). Ya eran del grupo. El plan proponía un `MatchProgress` aparte, pero no hizo falta.
- `defeatRoomBoss` marca el jefe final en todos los héroes en vez de en `runs[0]`. Es el mismo dato del grupo, sin el índice del "primero".
- `createMatch({ classId })` ahora solo fija `match.defaultClassId`: la clase de quien entra sin elegir una.
- `tools/coopBot.mjs` acepta `GAME_PORT` para conectarse a un servidor en otro puerto (por defecto 3001).

### Corregido
- Si un jugador recoge oro o maná justo cuando se va, el recolectable ya no se le da al "primer jugador": se pierde.

### Tests
- 4 tests nuevos en `coopNoLeader.test.ts`:
  - si sale el primero a mitad del piso, los otros dos conservan su run, su clase, su vida y sus estadísticas, y la partida sigue sin errores;
  - pedir la run de un jugador que no está es un error;
  - el recolectable de quien se fue no se le da a nadie;
  - una partida sin jugadores no tiene runs.
- Los tests que usaban `match.run` ahora usan `runOf(m, m.players[0])`, y el test del servidor usa `match.party`. Ahora son 353.

### Probado
- `tsc`, 353 tests y build del cliente y del servidor en verde.
- **En el navegador, en solitario:** partida como pistolero (el primer jugador con otra clase que la predeterminada), combate, caída y renacer en la sala de inicio.
- **En cooperativo, con el bot de anfitrión:** el invitado juega como caballero con su propia vida. Cuando el anfitrión se desconecta y pasan los 30 s de espera, sale de la partida y el invitado sigue con su clase y su vida, y entra al piso solo. Sin errores en el servidor.

---

## [0.13.5] — alpha 0.13.5 — 2026-12-07

Cooperativo, fase 5: **salidas, reconexión y PvP apagado** (`mejoras/Plan_Coop_v0.13.md`).

### Añadido
- **Irse a mitad de partida.** Si un jugador sale de la sala, o no vuelve en los 30 s de espera, su héroe sale de la partida (`removeMatchPlayer`, `MatchRunner.removePlayer`).
  - Su run y su kit se borran; lo que llevaba puesto queda libre en la mochila común.
  - Si cargaba un pilar del acertijo, lo suelta.
  - Si era el primero, la run "del primer jugador" pasa al siguiente.
  - Los demás reciben el evento `playerLeft`: su sprite desaparece y sale el aviso "X salió de la partida".
- **El anfitrión pasa a otro** si el que se va era el anfitrión. La partida sigue con los demás y termina solo cuando no queda nadie.
- **Reconexión por jugador.** Mientras la partida espera a alguien que se desconectó, su héroe queda fuera del juego (`away`): nadie lo ataca, no recoge nada y no abre puertas.
  - Se ve translúcido, con 📡 y "(desconectado)" en su nombre, y "📡 fuera" en el panel del grupo.
  - Si vuelve a tiempo, sigue como estaba.
- **Interruptor PvP** (`match.pvp`): existe, está apagado y no tiene efecto. Los ataques de un jugador nunca alcanzan a otro.
- 7 tests nuevos (`coopLeave.test.ts`). El test del servidor "si uno se va" ahora revisa que su héroe salga y que llegue `playerLeft`. Ahora son 349.

### Cambiado
- **Si caen todos los que juegan, el grupo cayó**, aunque otro esté desconectado: run nueva desde 0.
- **Si el grupo se va y el que queda estaba caído**, renace como en solitario: en la sala de inicio con la vida llena.
- Protocolo v8: `away` en cada jugador y el evento `playerLeft`. Un navegador viejo debe recargar.

### Pendiente
- La prueba final de la etapa en Railway con 2 navegadores. Esta rama aún no está en `main` ni desplegada.

---

## [0.13.4] — alpha 0.13.4 — 2026-12-07

Cooperativo, fase 4: **escalado, acertijos y jefe** (`mejoras/Plan_Coop_v0.13.md`).

### Añadido
- **Más jugadores, más enemigos** (`sim/room/coopSpawns.ts`).
  - Los extra no tienen más vida: son los mismos tipos de la plantilla de la sala.
  - La tabla está en `balanceConfig.ts` (`BALANCE.coop.extraEnemies`): con 1 jugador +0, con 2 +50%, con 3 +100% y con 4 +150% de los enemigos de la sala (redondeado, al menos 1).
  - Aparecen en baldosas libres: sin rocas ni pinchos, a 200 px o más de las puertas y a 90 px o más de los otros enemigos.
  - La elección usa una semilla propia de la sala, así que siempre salen en el mismo lugar.
- **Acertijos con varios jugadores.**
  - Cualquiera pisa, empuja o carga.
  - En el acertijo de pares cada uno carga su propio pilar: el pilar sabe quién lo lleva (`carriedBy`) y nadie le quita el suyo a otro.
  - El pilar de un compañero se ve azulado; el tuyo, dorado y con su ayuda.
  - Si el que carga un pilar cae, lo suelta donde está.
- **El jefe ataca a todos.** Sus zonas, tajos y embestidas golpean a cada jugador que esté dentro, no solo al que persigue. El evento `bossStrike` lleva a quién (`playerId`). Los castigos de los minijuegos siguen yendo al más cercano.
- 6 tests nuevos (`coopScaling.test.ts`). Ahora son 342.

### Corregido
- La espera entre botones del acertijo secuencial corría una vez por jugador en cada paso. Ahora corre una vez por paso (`PuzzleSim.tick`).

### Cambiado
- `tools/coopBot.mjs` ya podía crear la sala desde la 0.13.3. Así se probó esta versión: el bot como anfitrión y el navegador como invitado.

---

## [0.13.3] — alpha 0.13.3 — 2026-12-07

Corrección del cooperativo: **el que se une a la partida veía la pantalla en negro**.

### Corregido
- **Pantalla negra para quien no es el anfitrión.**
  - El navegador tomaba la run del primer jugador (el anfitrión) como si fuera la suya.
  - Por eso armaba el kit de la clase equivocada y el HUD fallaba en el primer dibujo (`reloadMs` de un revólver que no existía).
  - Ahora `PlayScene` usa la run de su propio héroe: su clase, su vida, su maná y su nivel.

### Añadido
- `tools/coopBot.mjs host`: el bot de prueba también puede crear la sala, para probar el navegador como invitado.

---

## [0.13.2] — alpha 0.13.2 — 2026-12-07

Cooperativo, fase 3: **caer y revivir** (`mejoras/Plan_Coop_v0.13.md`).

### Añadido
- **Caído en cooperativo.** Con 0 de vida el jugador queda caído: un fantasma gris que mira a su grupo.
  - No se mueve, no lo persiguen ni lo golpean los enemigos, el jefe ni las balas.
  - No pisa pinchos ni acertijos, no recoge oro ni maná y no usa pociones ni bombas (motivo `DOWNED`).
  - Su nombre muestra 💀 y el panel del grupo dice "caído".
- **Revivir.** Cuando el grupo pasa a otra sala (puerta, trampilla o campamento), el caído revive con la mitad de la vida (`REVIVE_HP_FRACTION`). Sale el evento `playerRevived` con chispas doradas.
- **Si caen todos, run nueva desde 0.**
  - Otra semilla (`semilla·1`, `semilla·2`...), piso 1 y su campamento.
  - Vida, nivel, oro y equipo vuelven al inicio; cada uno sigue con su clase.
  - Sale el evento `partyWiped` y el navegador lo anuncia como run nueva.
- **Depuración:** botones "💔 1 de vida" y "💔 Todos a 1" (orden `lowHp`) para probar caer y revivir.
- 5 tests nuevos (`coopDowned.test.ts`). Ahora son 335.

### Cambiado
- **En solitario, caer sigue igual:** renaces en la sala de inicio con la vida llena.
- Los avisos de caída los da la escena con `playerDowned`. Solo: "Renaciendo en la Cámara de Inicio". En grupo: "revives al pasar a la siguiente sala", y el nombre del compañero que cayó.
- La predicción no mueve al jugador local mientras está caído.
- Protocolo v7: `downed` en cada jugador y los eventos `playerRevived` y `partyWiped`. Un navegador viejo debe recargar.

---

## [0.13.1] — alpha 0.13.1 — 2026-12-07

Cooperativo, fase 2: **todos juegan** (`mejoras/Plan_Coop_v0.13.md`). Desde 2 hasta 4 jugadores juegan la misma partida en el servidor, cada uno con su clase. Ya no hay modo "mirar".

### Añadido
- **Cada jugador de la sala juega** (`MatchRunner`).
  - Cada uno tiene su cola de comandos y su último comando.
  - La foto de la red trae el `ack` de cada jugador (`acks`) para su predicción.
  - El anfitrión va primero, en el mismo orden en el servidor y en el navegador.
- **Los compañeros en pantalla** (`game/allyView.ts`):
  - El sprite de su clase con su equipo.
  - Lo que hace su kit: tajos, escudo, habilidades, revólver y qorilazo.
  - Su nombre y una barra de vida sobre la cabeza.
  - Van interpolados entre fotos. Sus efectos no sacuden tu cámara ni muestran sus avisos.
- **Panel del grupo** bajo el ping (`ui/partyPanel.ts`): cada compañero con su clase, su nombre y su vida.
- **Mochila común en el inventario:**
  - Se llama "Mochila (del grupo)".
  - Lo que lleva puesto un compañero aparece como "Lo lleva …", sin botones.
- `tools/coopBot.mjs`: un segundo jugador de prueba para el cooperativo en local. Se une con el código, elige pistolero, camina en círculos y dispara.
- Tests:
  - Colas, clases y acks por jugador.
  - El menú no pausa en grupo.
  - Si se corta un jugador, su héroe se queda quieto y la partida sigue.
  - En el servidor, 2 clientes juegan a la vez.

### Cambiado
- **Los menús solo pausan jugando solo.** En grupo la partida sigue: tu héroe se queda quieto y el resto se sigue viendo.
- **Desconexión en grupo:** la partida no se pausa y el héroe del que se fue se queda quieto. Si vuelve dentro de 30 s, sigue jugando. Si el que se va es el anfitrión, el anfitrión pasa a otro y la partida continúa. Antes terminaba.
- **Cada navegador reacciona solo a lo suyo:**
  - La tienda y la forja se abren a quien las usó.
  - El panel del cofre, la nota del acertijo y el Códice del atril se abren a quien usó [E]. Los demás ven un aviso.
  - Los golpes, las pociones y los recolectables muestran sus efectos a cada uno.
- La depuración la puede usar cualquier jugador de la partida.
- Las hojas de los personajes se cargan para todas las clases de la partida (`BootScene`), y las animaciones se arman por clase.
- **Protocolo v6:** la foto trae `acks` por jugador y la bolsa del grupo. Un navegador viejo debe recargar.

### Eliminado
- El modo espectador (`NetPlay.spectator`) y sus avisos.

---

## [0.13.0] — alpha 0.13.0 — 2026-12-07

Cooperativo, fase 1: **varios héroes en la simulación** (`mejoras/Plan_Coop_v0.13.md`). La partida ya sabe jugar con 2 a 4 jugadores, cada uno con su clase. El navegador y el servidor todavía juegan con uno: todos juegan en la 0.13.1.

### Añadido
- **Bolsa del grupo y run de cada héroe** (`rules/runState.ts`: `createParty`, `createHeroRun`).
  - Son del grupo: el oro, las pociones y bombas, la mochila (objetos y recursos de forja), las hojas, la bendición del santuario y los contadores.
  - Son de cada héroe: la vida, el maná, el nivel, la XP, la clase, las habilidades y lo que lleva puesto.
  - La run de un héroe sigue siendo una run completa para las reglas de siempre. Sus campos del grupo leen y escriben en la bolsa común.
- `sim/match.ts`:
  - `match.party` y `match.runs`, con `runOf`, `statsOf` y `classOf` por jugador.
  - `addMatchPlayer` recibe la clase. Cada kit usa la run, las estadísticas y la clase de su jugador.
  - El equipo inicial de cada héroe va a la mochila común, puesto en él.
- **No se puede equipar ni descartar lo que lleva puesto un compañero** (motivo `ALLY_ITEM`).
- Tests del cooperativo (`coop.test.ts`, 8 tests):
  - Bolsa compartida, vida y nivel propios, equipo de un compañero, XP para todos.
  - El oro va a la bolsa y el maná a quien lo recoge.
  - Los enemigos van al más cercano.
  - Dos bots limpian juntos una sala, y es determinista.
  - 4 jugadores en el mismo paso.
  - La foto de la red con la bolsa y los héroes.

### Cambiado
- **El paso de la partida recibe un comando por jugador** (`stepMatch` y `stepMatchFlow`).
  - Sin comando, ese jugador se queda quieto.
  - Cualquiera usa el portal o llega a una puerta, y el grupo pasa junto.
  - La trampilla cura a todos.
- **Enemigos:**
  - Cada enemigo persigue al jugador más cercano y su golpe le llega a ese.
  - Las balas enemigas alcanzan a cualquiera y dicen a quién (`bulletHitPlayer.playerId`).
  - Pinchos y acertijo valen para cada jugador.
  - El jefe sigue al más cercano. Que sus ataques alcancen a todos llega en la 0.13.3.
- **Recompensas:** una baja o el jefe cuentan una sola vez y tiran botín una sola vez, pero **su XP completa va a cada héroe**.
  - `xpGained` lleva `playerId` (uno por héroe) y `bossCleared` lleva `grants` por jugador.
  - El navegador muestra solo los de su jugador.
- **La foto de la red** manda en la sección `run` la bolsa una vez y la run propia de cada héroe.
- Las hojas de la Crónica de cada piso van a la bolsa del grupo.
- Caer, por ahora, sigue como en solitario: renaces en la sala de inicio y el grupo vuelve contigo. Caer y revivir del cooperativo llega en la 0.13.2.

---

## [0.12.8] — alpha 0.12.8 — 2026-12-07

Red y lobby, fase 8: **predicción y reconexión** (`mejoras/Plan_Red_v0.12.md`). El jugador local se mueve al instante aunque la partida corra en el servidor, se ve el ping, y al recargar la página se vuelve a la partida. Falta la prueba en Railway: hay que desplegar esta rama.

### Añadido
- `src/net/prediction.ts`: **predicción del movimiento local**.
  - El navegador mueve a su jugador con el mismo paso que el servidor (`stepPlayer`: caminar, dash, muros).
  - Con cada foto, reconcilia: parte de la posición del servidor y repite los comandos que el servidor aún no aplicó.
  - Si la predicción se equivocó (un empujón, una habilidad), el error se corrige de a poco (unos 50 ms). Un salto, como una puerta o renacer, se corrige de golpe.
  - Solo se predice el movimiento: golpes, daño, enemigos y salas siguen llegando del servidor.
- **Volver a la partida al recargar**:
  - Si el jugador se desconecta en plena partida, el servidor lo espera 30 s con la partida en pausa.
  - Al volver, la pantalla de la sala lo lleva directo a la partida, que se retoma con su run (no se registra otra en la API).
  - Si la red se corta sin recargar, el cliente reconecta solo y recibe una foto completa.
- **Ping y carga del servidor**:
  - Indicador bajo la insignia del jugador: 📶 ping (verde, ámbar o rojo).
  - En depuración también muestra los ms por tick del servidor y de su partida, que llegan con el `pong`.
- Protocolo v5: carga en el `pong`.
- Tests:
  - `prediction.test.ts` (3): con 150 ms de red lo predicho coincide con el servidor; el error se corrige de a poco; con la pausa no se predice movimiento.
  - Servidor: recargar en plena partida (pausa, foto completa y carga en el pong).
  - Cola: los clics de comandos descartados no se pierden.

### Cambiado
- La cola de comandos del servidor guarda como mucho 6 (~100 ms; antes 12).
  - Al descartar los más viejos, sus clics y teclas apretadas pasan al siguiente comando.
  - El servidor responde en 70–100 ms en local (antes ~300 ms).

## [0.12.7] — alpha 0.12.7 — 2026-12-07

Corrección de la 0.12.6. La predicción del movimiento y la prueba en Railway pasan a la **0.12.8**.

### Corregido
- Al vencer al jefe con **"matar a todos"** del panel de depuración no aparecía la trampilla.
  - El jefe desaparecía, pero la sala no quedaba limpia: sin XP, con las puertas cerradas y sin trampilla para bajar.
  - Causa: los eventos de las órdenes de depuración (`jefe vencido`, bajas) llegaban al navegador sin pasar por la partida.
  - Ahora `applyDebugOp` los aplica como en un paso normal. "Matar a todos" en una sala de combate también da la XP de cada baja.
- Test: vencer al jefe solo con la depuración limpia la sala, da la XP y abre las puertas.

## [0.12.6] — alpha 0.12.6 — 2026-12-07

Red y lobby, fase 7: **el navegador deja de simular** (`mejoras/Plan_Red_v0.12.md`). La partida corre solo en el servidor, también la de un jugador. `PlayScene` manda los comandos y dibuja lo que le llega: las fotos del estado (snapshots, 20 por segundo) y los eventos de cada tick. En la 0.12.7 llegan la predicción del movimiento y la prueba en Railway.

### Añadido
- `src/net/replica.ts`: la **réplica de la partida**.
  - El servidor manda la partida por secciones:
    - en cada tick: jugadores, enemigos, balas, jefe, recolectables, bombas y el estado de los kits;
    - solo si cambian: la run, las salas del piso, la geometría de la sala, el acertijo y los trucos;
    - una foto completa cada 2 s, al cambiar de piso, tras una acción de menú y al reconectarse.
  - El navegador las aplica sobre su copia de la `SimMatch` sin cambiar la identidad de los objetos, así las vistas de siempre siguen funcionando.
  - Al cambiar de piso, el navegador genera el mapa con la misma semilla y luego lo pone al día con la foto.
  - El JSON lleva marcas para lo que JSON no tiene: estados alterados (`StatusSet`), `Map`, `Set` y números no finitos.
- Interpolación con un **reloj de dibujo**: avanza parejo un tick detrás del servidor aunque las fotos lleguen a destiempo. Cada foto parte de donde se estaba dibujando, así no hay saltos.
- `src/sim/run/debug.ts`: el **panel de depuración** como órdenes a la partida (matar a todos, abrir puertas, piso siguiente, +150 XP, trucos, run nueva).
  - El servidor las acepta en desarrollo o con `GAME_DEBUG=1`.
  - Sin servidor (debug), la partida local usa las mismas órdenes.
- **Pausa con un menú abierto** (tienda, inventario, Códice, mapa, nota del acertijo): el botón `pause` del comando hace que el servidor no avance la partida, como cuando corría en el navegador.
- **Las hojas de la Crónica las da la partida**: al llegar a cada campamento, el evento `cronicaPages` trae los temas.
  - El servidor lee los temas de la clase del alumno y cuántas veces vio cada uno (`studentCronica` en `server/api.mjs`).
  - El invitado recibe todos los temas.
- Protocolo v4:
  - mensaje `debug`;
  - fotos por secciones;
  - `welcome.debug`.
- El WebSocket comprime los mensajes (`perMessageDeflate`).
- Tests:
  - `replica.test.ts` (8): la copia queda igual que el servidor paso a paso (caballero y pistolero, sala de combate, cambio de piso, run nueva), la Crónica, el tamaño de las fotos y la pausa.
  - Servidor: la Crónica del alumno y la depuración por la red.

### Cambiado
- `PlayScene` en red:
  - manda un comando por paso de 60 Hz (en mensajes de ~3);
  - aplica cada foto y después los eventos de su tick;
  - si llega a mitad de la partida (al recargar), arma la vista desde la foto.
- Telemetría y reportes salen de los eventos del servidor.
- El jugador de la copia lleva el id que tiene en el servidor.
- Los menús responden al instante con la copia local; el servidor aplica la acción de verdad, y si no coincidiera, su foto completa corrige la copia.
- Quien se une a la sala de otro **mira** la partida del anfitrión (con la clase del anfitrión) hasta el cooperativo de la 0.13.
- `xpGained.kind` puede ser `null` (XP de depuración: no cuenta como baja).
- Al ganar la run en red, el panel de victoria vuelve al lobby (recarga la página).

### Eliminado
- `EnemySystem.debugKillAll`, `BossSystem.debugForceNextLock`, `PlayScene.giveXp` y el reparto de hojas en el navegador: ahora lo hace la partida.
- La foto vieja del servidor (`Snapshot` con posiciones redondeadas): la reemplaza la réplica.

## [0.12.5] — alpha 0.12.5 — 2026-12-07

Red y lobby, fase 6: **un solo paso de partida** (`mejoras/Plan_Red_v0.12.md`). El navegador sigue jugando en local, pero ahora con **exactamente el mismo paso que el servidor** (`stepMatchFlow`): `PlayScene` manda un comando por paso y solo dibuja lo que pasó. Lo último que todavía decidía el navegador pasó a `src/sim/`. **No cambia cómo se juega.** En la 0.12.6 el navegador dejará de simular y dibujará las fotos del servidor.

### Añadido
- `src/sim/player/playerKit.ts`: el **kit de clase en la simulación**, uno por jugador (`match.kits`).
  - Caballero (`KnightKitSim`): combo de espada (y la onda del atributo ONDA_FINAL), escudo con su bloqueo perfecto, y Embiste · Sierra · Tajo · Juicio.
  - Pistolero (`GunslingerKitSim`): revólver, qorilazo, y Full shot · Fanning · Coin shot · Dead Eye.
  - El jefe y los acertijos se ven desde la partida (antes pasaban por los sistemas de Phaser).
- Eventos nuevos para que el navegador dibuje sin decidir:
  - `playerHit`: golpe recibido, ya resuelto con escudo, defensa e inmunidades.
  - `xpGained`: XP de una baja.
  - `bossCleared`: la sala del jefe quedó limpia.
  - `consumableUsed`: poción o bomba, y si no se pudo, por qué.
  - `campUsed`: [E] en la tienda, la forja o el portal.
  - Efecto `swordArc`: el arco del tajo.
- `match.cheats`: los trucos del panel de depuración (vida y maná infinitos) los aplica la partida.
- Tests (`matchStep.test.ts`):
  - escudo que bloquea por delante;
  - sin tajo con el escudo arriba;
  - habilidades y revólver con los botones del comando;
  - inmunidad por depuración;
  - poción con la vida llena;
  - tienda del campamento;
  - XP de una baja;
  - **los mismos comandos dan el mismo estado en el navegador y en el `MatchRunner` del servidor**.

### Cambiado
- `stepMatch` es el paso completo, en el orden de siempre:
  1. Botones nuevos del comando (ataque, secundaria, [E] con el aviso del muro agrietado, poción, bomba, habilidades) y lo que sigue apretado.
  2. Kit, jugador, recolectables, pinchos, acertijo, jefe, bombas, maná y tiempo.
  3. Arbustos, enemigos y sala limpia.
  4. Golpes al jugador con escudo e inmunidades, incluido el aturdimiento de la Guardia de Descarga.
- `PlayScene` ya no simula:
  - Junta los botones de cada cuadro y los manda en el primer comando que llegue a un paso.
  - Llama a `stepMatchFlow` en cada paso fijo y reacciona a los eventos: dibuja la sala o el campamento al entrar, los golpes, la XP, los cofres, la sala limpia, el jefe vencido y la victoria.
  - Las puertas se dibujan según `terrain.doorsLocked`.
- Las salas del navegador (`scenes/rooms/`) solo dibujan: `onInteract` pasó a `onUsed` (con lo que resolvió la partida), y se suman `onCleared` y `showBossCleared`.
- `EnemySystem`, `BossSystem`, `Pickups`, `PlayerConsumables`, `PlayerShield`, `PlayerDamage`, `SkillSystem`, `KnightKit` y `GunslingerKit` son **solo vistas**: ya no dan pasos ni cambian la partida. `PlayerCombat` quedó con los efectos del dash.

### Corregido
- La misma [E] que usa el portal del campamento ya no usa además el atril de la sala de inicio (abría el Códice al llegar). Pasaba también en el servidor.

---

## [0.12.4] — alpha 0.12.4 — 2026-12-07

Red y lobby, fase 5: bucle del servidor (`mejoras/Plan_Red_v0.12.md`). Al empezar una partida del lobby, **el servidor la corre**:
- recibe los comandos del jugador;
- manda los eventos de juego y una foto del estado 20 veces por segundo;
- al terminar la run pasa la sala a resultados.

El navegador todavía juega su propia copia: dibujar la partida del servidor llega en la 0.12.5. **No cambia cómo se juega.**

### Añadido
- `src/sim/run/matchFlow.ts`: el **flujo de la run** en la simulación, lo que antes solo hacía `PlayScene`:
  - el campamento con tienda, forja y portal ([E] en el portal entra al piso);
  - las puertas entre salas (apareces junto a la puerta por la que llegaste);
  - la trampilla al piso siguiente (+25 de vida);
  - caer en combate: renaces en la sala de inicio con la vida llena;
  - la victoria sobre el jefe final, que termina la run.
  - Eventos nuevos: `roomEntered`, `campEntered`, `playerDowned` y `runOver`.
- `src/net/matchRunner.ts`: **una partida en el servidor**.
  - Cada tick de 20 Hz da 3 pasos de 60 Hz, el mismo paso del navegador, para que la predicción de la 0.12.6 coincida.
  - Pone en cola los comandos del jugador, con tope para que no se acumule retraso. Sin comandos nuevos repite el último sin volver a apretar botones.
  - Arma la **foto del estado**: run, jugador, enemigos, jefe, balas, recolectables y bombas. Incluye el último comando ya simulado (`ack`).
  - Valida lo que manda el cliente: los comandos se acotan y las acciones se revisan campo por campo.
- Protocolo v3:
  - el cliente manda comandos (`input`), acciones de menú con respuesta (`action` / `actionResult`) y vuelta a la sala (`backToLobby`, solo el anfitrión);
  - el servidor manda `snapshot` y `events`.
- Servidor de partidas:
  - un bucle para todas las partidas, que cuenta los ticks por tiempo real (el temporizador de Windows se atrasa) con tope para ponerse al día;
  - mide cuánto tarda cada tick;
  - si el jugador se va, la partida termina y la sala pasa a resultados;
  - si una partida falla, se cierra sin tumbar el servidor.
- **Juega el anfitrión de la sala**; los demás reciben las mismas fotos y miran. El cooperativo llega en la 0.13.
- Panel de debug: muestra el tick de la partida en el servidor.
- Tests:
  - el flujo de la run en Node: portal, puertas, caída, trampilla y victoria;
  - el runner: cola, `ack`, foto y acciones;
  - un bot que limpia una sala de combate con la partida del servidor;
  - dos clientes por la red: juega el anfitrión y el otro mira; comprar, caminar al portal con comandos y entrar al piso; fin de la run → resultados → sala; la partida termina si el que juega se va.

### Cambiado
- Los lugares del campamento (tienda, forja, portal) los define la simulación; `PlayScene` usa los mismos.

## [0.12.3] — alpha 0.12.3 — 2026-12-07

Red y lobby, fase 4: lobby con código de sala (`mejoras/Plan_Red_v0.12.md`). Después de la pantalla de entrada viene el **lobby en el servidor**: crear una partida o unirse con un código, elegir clase, marcar listo y empezar. El servidor elige la semilla. La run todavía corre en el navegador con esa semilla (pasa al servidor en la 0.12.4–0.12.5).

### Añadido
- `src/net/lobby.ts`: las **salas** del lobby (lógica pura, la usa el servidor).
  - Código corto de 5 letras, sin las que se confunden (0/O, 1/I/L). Al unirse da igual escribirlo en minúsculas o con espacios.
  - Máximo 4 jugadores y **una clase por sala**: no puede haber dos iguales. Al entrar te toca la primera clase libre.
  - Solo el anfitrión empieza, cuando todos tienen clase y los demás están listos. Un jugador solo empieza sin esperar.
  - Si el anfitrión se va, pasa al siguiente; una sala vacía desaparece.
  - Estados: sala → jugando → resultados → sala. El paso a resultados lo dará el servidor cuando corra la run (0.12.4).
- Mensajes del lobby en el protocolo: crear, unirse, salir, elegir clase, listo, empezar; la sala y los avisos del lobby. `PROTOCOL_VERSION` sube a 2.
- `src/ui/lobbyScreen.ts`: la **pantalla del lobby**. Muestra:
  - el código grande con botón para copiarlo;
  - los jugadores con su clase, quién es el anfitrión (★) y quién está listo;
  - las tarjetas de las clases, con las ocupadas marcadas con el nombre de quien la tiene;
  - los botones Empezar o Estoy listo, y Salir.
  - Sin conexión dice que está reintentando. Con `?debug=1` se puede jugar sin servidor.
- El servidor muestra el nombre del alumno en el lobby (de su sesión) y «Invitado XXXX» para los invitados.
- Tests: la lógica del lobby y el servidor real con dos clientes (crear, unirse con el código, clase ocupada, listo, empezar con la misma semilla para los dos, salida al desconectarse).

### Cambiado
- La pantalla de **elegir personaje** pasa a estar dentro del lobby (las mismas tarjetas, con las clases ocupadas).
- La primera run usa la **semilla del servidor** en vez de la fija `ISAAC-0001`.
- La conexión con el servidor empieza al terminar la pantalla de entrada (ya con la sesión del alumno).

## [0.12.2] — alpha 0.12.2 — 2026-12-07

Red y lobby, fase 3: protocolo y servidor de partidas (`mejoras/Plan_Red_v0.12.md`). El navegador ya se conecta por WebSocket al mismo servidor y puerto del juego. Se presenta y mide la latencia. **La partida todavía corre en el navegador** (pasa al servidor en la 0.12.4), así que no cambia cómo se juega.

### Añadido
- `src/net/protocol.ts`: el **protocolo** que comparten navegador y servidor. Incluye:
  - versión del protocolo y ruta `/ws`;
  - tipos de mensaje: `hello`, `welcome`, `error`, `ping` y `pong`;
  - codificación JSON y lectura validada (un mensaje mal formado se descarta).
  - Sigue las reglas de pureza de `src/sim/`, que ahora también vigila el test de pureza.
- `server/game/gameServer.mjs`: el **servidor de partidas** con `ws`, montado sobre el mismo `http.Server` (sin microservicios).
  - Solo acepta conexiones de la propia página (en desarrollo, también localhost).
  - Identifica al jugador: el alumno por su sesión y el invitado por una cookie firmada nueva (`gdc_g`, sin base de datos). Así se le reconoce al recargar o reconectar.
  - Pide el `hello` en 5 s. Con otra versión del protocolo responde `VERSION` (recargar la página).
  - Corta a quien manda demasiados mensajes o mensajes inválidos.
  - Una conexión por jugador: otra pestaña reemplaza a la anterior.
  - Latido cada 15 s y aviso `SHUTDOWN` al apagarse (redespliegue).
- `src/game/netClient.ts`: el **cliente de red** del navegador. Se conecta al empezar el juego, mide la latencia y reconecta solo con espera creciente.
  - Con `?debug=1`, el panel de debug muestra el estado de la red, la latencia y el id del jugador.
- Compilación de la simulación y el protocolo para Node: `vite.server.config.ts` → `dist-server/game.mjs`. Lo hace `npm run build` (y `npm run build:server`; `npm run api` lo compila antes de arrancar).
- Tests del servidor real (http + ws en un puerto libre): saludo, versión distinta, mensajes inválidos, exceso de mensajes, 401/403 y reemplazo de conexión.

### Cambiado
- `server.mjs` carga `dist-server/game.mjs` y monta el servidor de partidas. Si falta, avisa y el resto (juego y API) funciona igual.
- Dependencia nueva de producción: `ws`.
- Vite (desarrollo) reenvía `/ws` al servidor en el puerto 3001.
- Dockerfile: compila y copia `dist-server/` a la imagen final.

## [0.12.1] — alpha 0.12.1 — 2026-12-07

Red y lobby, fase 2: acciones de menú (`mejoras/Plan_Red_v0.12.md`). Los paneles y las teclas [1] y [2] ya no cambian la run. Piden una **acción** y la partida la valida con las reglas de siempre. En la red, esa acción es lo que el cliente manda al servidor. **No cambia cómo se juega.**

### Añadido
- `src/sim/run/actions.ts`: las acciones (`RunAction`) y su validación (`applyRunAction`). Cubre:
  - elegir habilidad;
  - equipar, quitar y descartar;
  - comprar y forjar, solo en el campamento;
  - poción y bomba (la bomba no se usa en el campamento).
  - Si la acción no se puede, devuelve el motivo: falta oro, ya llevas el máximo, la vida está llena, no quedan, no está en el campamento, la espada no se quita…
- `src/sim/bombs.ts`: las **bombas** en la simulación. Tienen mecha y explotan dañando a enemigos y jefe; también borran balas enemigas y derriban muros agrietados.
  - Nuevos eventos: `bombDropped`, `bombExploded` y `secretRevealed`.
  - Antes las bombas eran objetos de Phaser con su temporizador.
- `sim/match.ts`:
  - `applyMatchAction`: la acción de un jugador; la bomba queda en el suelo, a sus pies.
  - `matchInCombat` e `inCamp`.
  - `stepMatch` procesa los botones de poción y bomba, da los pasos de las bombas y regenera el maná.
- Tests (256 en total) en `simActions.test.ts`:
  - tienda (solo en el campamento, con oro y hasta el máximo);
  - forja;
  - equipo;
  - elección de habilidad;
  - poción con el botón;
  - bomba contra enemigos;
  - bomba que derriba el muro de una sala secreta;
  - maná fuera de combate.

### Cambiado
- La tienda, la forja, el inventario y la elección de habilidad reciben `act` y piden acciones. Los mensajes son los mismos.
- `PlayerConsumables` solo dibuja: las bombas (aparecen al verlas en el mundo), la explosión y los avisos. Al explotar, los muros agrietados se abren con el evento `secretRevealed`.
- La regeneración de maná fuera de combate pasa a los pasos de la simulación (antes iba por cuadro, en la escena).
- `PlayerHost` cambia `blastSecretWalls` por `act`.

### Pendiente para el servidor
- Las hojas de la Crónica al entrar a cada piso siguen en el navegador. Dependen del banco de preguntas del alumno, y se moverán cuando exista la conexión con el servidor.

---

## [0.12.0] — alpha 0.12.0 — 2026-12-07

Red y lobby, fase 1: lo que faltaba de las salas pasa a la simulación (`mejoras/Plan_Red_v0.12.md`). Abrir cofres, el santuario, el atril, el cofre del acertijo, la trampilla y la caída del jefe ya los decide la partida. El navegador solo dibuja y avisa. Así, en la 0.12.4 el servidor podrá decidirlo todo. **No cambia cómo se juega.**

### Añadido
- `src/sim/room/roomUse.ts`: lo que pasa al usar [E] en una sala, resuelto en la simulación y emitido como evento `roomUsed`.
  - Cofre de tesoro, secreto y de combate: oro, equipo y hoja, con la misma semilla de siempre.
  - Cofre del acertijo: recurso de forja según la calidad, y oro.
  - Santuario: +4 de espada, cura de 45 y su hoja clave.
  - Atril: entrega las hojas de respaldo.
  - Enunciado del acertijo y trampilla.
  - `defeatRoomBoss`: al caer el jefe, la sala queda limpia, se abren las puertas, da XP y, si era el final, termina la run.
- La partida (`sim/match.ts`) también:
  - guarda el acertijo de la sala (`match.puzzle`);
  - arma las salas de acertijo al entrar;
  - calcula qué frena al jugador (`refreshPlayerSolids`);
  - resuelve el [E] (`matchInteract`, que incluye las piedras del Amaru).
- `stepMatch` también usa [E], da los pasos del acertijo y aplica la caída del jefe.
- Tests (246 en total):
  - Nuevo `simRoomUse.test.ts`: cofre (una sola vez y con el mismo botín para la misma semilla), santuario, atril y acertijo.
  - **Un piso entero en Node:** el bot limpia cada sala de combate, abre los cofres, vence al jefe y baja por la trampilla.
  - El bot de prueba pasa a `__tests__/helpers/matchBot.ts` y ahora también ataca al jefe.

### Cambiado
- **El navegador entra a las salas con la partida** (`enterMatchRoom`). La partida arma el terreno, los arbustos, los enemigos, el jefe, el acertijo y las puertas, y la escena dibuja lo que quedó. Ya no hay dos caminos para armar una sala.
- `CombatRoom`, `BossRoom`, `EnemySystem.setupBushes` y `PuzzleRoomSystem` solo dibujan. El jefe se engancha con `BossSystem.attachBoss`.
- Los `RoomHandler` piden el [E] a la partida (`ctx.interact`) y dibujan el resultado. Los avisos y los eventos de juego son los mismos de antes.
- El test del registro de salas usa la regla real de la simulación.

### Eliminado
- Las **salas de preguntas** (`QuizRoomSystem` y `ui/quizPanel.ts`). No se generaban desde la 0.8.1, y se decidió sacar las preguntas. Las reglas `rules/quizRules.ts` se quedan con sus tests.
- `openNormalChest` y el armado del terreno de las salas dentro de `PlayScene`.

---

## [0.11.6] — alpha 0.11.6 — 2026-12-07

Simulación sin Phaser, fase 7 y última de la etapa: partida completa en Node (`mejoras/Plan_Simulacion_v0.11.md`). El estado de la run deja de ser global: es parte de la **partida**. Un test juega una sala de combate entera en Node, sin Phaser ni navegador. **No cambia cómo se juega.**

### Añadido
- `src/sim/match.ts`: la **partida** (`SimMatch`). Junta la run, el mapa del piso, el mundo de la simulación y los jugadores.
  - `createMatch` y `newRun` crean la partida y la run.
  - `startFloor` arma un piso nuevo: su mundo y su mapa.
  - `enterMatchRoom` arma una sala: terreno, arbustos, enemigos, jefe y puertas cerradas.
  - `stepMatch` da un paso de juego completo con el comando del jugador.
- `src/sim/run/runRules.ts`: lo que le hacen a la run un golpe recibido, una baja y un recolectable.
  - Golpe recibido: vida y maná de la armadura épica; si el jugador cae, se cuenta la muerte y vuelve con la vida llena.
  - Baja: se cuenta, da XP y suelta botín del azar "botín".
  - Recolectable: oro o maná.
  - El navegador y la partida en Node usan las mismas funciones.
- `src/sim/player/swordSwing.ts`: el tajo básico de espada. Combo, impulso, alcance, daño (+25% en el golpe final) y maná por acierto.
- Tests (240 en total) en `simMatch.test.ts`:
  - Un bot limpia una sala de combate en Node: bajas, XP, botín recogido y puertas que se abren.
  - Determinismo: la misma semilla da la misma partida.
  - El daño baja la vida de la run, y al caer el jugador vuelve con la vida llena.
  - Cada piso trae un mundo y un mapa nuevos, y la run sigue.

### Cambiado
- `PlayScene` es dueña de la partida. `run`, el mundo y `dungeon` se leen de ella, y la partida arma la run y cada piso.
- La run llega por parámetro a la tienda, la forja, el inventario, la elección de habilidad, la definitiva y la victoria (antes la leían del global). El Códice lee la run de la partida en curso (`bindCodexRun`).
- `PlayerDamage`, `Pickups`, `PlayerCombat` y la baja de enemigos usan las reglas compartidas (`runRules`, `swordSwing`).
- Los recolectables los crea la simulación, y su dibujo aparece al verlos.
- `runContext.ts` solo guarda la clase elegida (`chooseClass` / `chosenClass`) y anuncia la run nueva.

### Eliminado
- El global `runCtx` (y `window.runCtx`).

---

## [0.11.5] — alpha 0.11.5 — 2026-12-07

Simulación sin Phaser, fase 6: jefes (`mejoras/Plan_Simulacion_v0.11.md`). Los jefes, sus minijuegos y la arena del Amaru corren en `src/sim/boss/`; Phaser dibuja el sprite del jefe, el anillo del escudo, lo telegrafiado, las zonas, los orbes, los tótems y la barra de vida. **No cambia cómo se juega.**

### Añadido
- `src/sim/boss/bossSim.ts`: el jefe en pasos fijos.
  - Patrones de ataque de los jefes normales y del Amaru, zonas de peligro (marcas, barridos y estelas), escudo de bloqueo, fase vulnerable y el deslizamiento al centro al empezar un minijuego (antes un tween de Phaser).
  - Golpes del jugador: tajo, balas, bombas y habilidades, con un golpe por tajo como antes.
  - Eventos nuevos: `bossFx` (sonidos, avisos, sacudidas, número de daño, tajo y explosiones), `bossStrike` (el jefe golpea al jugador) y `bossDefeated`.
- `src/sim/boss/minigames.ts`: el registro de minijuegos (4 Orbes, zonas seguras en 3 pasos y la presión de los 5 sellos del Amaru). Antes en `game/bossMinigames/`.
- `src/sim/boss/finalArena.ts`: los 5 minijuegos del Amaru (tótems, cuadrantes, reliquias a pilares, polaridad y piedra Chavín). Antes en `game/FinalBossArena.ts`.
- Tests (233 en total): el jefe persigue y dispara, se escuda al 75%, el orbe correcto lo deja vulnerable, un golpe por tajo, la derrota, el tajo del jefe, el arranque de la arena del Amaru y un test de determinismo con la misma semilla.

### Cambiado
- Las balas del jefe son **balas enemigas de la simulación** (con el color del jefe y radio 8). Chocan con muros y rocas y golpean al jugador allí. Las dibuja `EnemySystem`. El tope de balas enemigas sube de 80 a 160.
- `BossSystem` y `FinalBossArena` pasan a ser **vistas**: dibujan leyendo la simulación (el jefe interpolado entre pasos).
- El azar del jefe (puntos de las marcas, estelas, Orbe de Ruptura, orbes de polaridad y la semilla del Amaru) sale del flujo de combate de la partida (antes `Math.random`, `Phaser.Math` y `Date.now`).
- `BossRoom` ya no conecta el jefe con los muros de Phaser: el jefe se queda dentro de la sala en la simulación.

### Eliminado
- `game/bossMinigames/` (su lógica pasó a `sim/boss/minigames.ts` y su dibujo a `BossSystem`).

---

## [0.11.4] — alpha 0.11.4 — 2026-12-07

Simulación sin Phaser, fase 5: salas (`mejoras/Plan_Simulacion_v0.11.md`). El terreno, la lógica de cada sala y la de los acertijos corren en `src/sim/`; Phaser dibuja pisos, muros, puertas, antorchas, decoración e iconos. **No cambia cómo se juega.**

### Añadido
- `src/sim/room/layout.ts`: las medidas de la sala (cuadrícula, caja interior, centro, posición de las bases I–IV). `game/roomGeometry.ts` las reexporta.
- `src/sim/room/terrain.ts`: muros, rocas, pinchos y puertas calculados desde la sala, con las mismas medidas que tenían los cuerpos de Phaser (también en las salas XL).
  - Cerrar y abrir puertas, derribar el muro agrietado, llegar a una puerta y ver un muro agrietado con [E].
  - Los pinchos emiten el evento nuevo `hazardTouched` (no dañan durante el dash).
- `src/sim/room/bushes.ts`: los arbustos sueltan criaturillas en la simulación (evento `bushSpawned`). El desvío de la criaturilla sale del azar de combate.
- `src/sim/room/rooms.ts`: cuándo se limpia una sala de combate (evento `roomCleared`) y qué objeto alcanza [E] en cada tipo de sala (cofres, atril, santuario, trampilla).
- `src/sim/room/puzzle.ts` (`PuzzleSim`): el pilar del problema y los pedestales frenan al jugador; botones, antorchas, validación, pedestales que se agarran, se llevan, se encajan o se sueltan en un sitio libre. Los sonidos, avisos y sacudidas viajan como el evento nuevo `roomFx`.
- Tests (221 en total): terreno, puertas, pinchos, limpieza de sala, interacciones y los tres tipos de acertijo, en Node.

### Cambiado
- La física de la sala usa el terreno de la simulación (antes copiaba los rectángulos de los cuerpos de Phaser). Se comprobó en el navegador que son iguales en todas las salas de un piso.
- Pasar por una puerta, el daño de los pinchos y el [E] junto al muro agrietado se deciden en la simulación.
- `CombatRoom`, `ChestRoom`, `StartRoom`, `SanctuaryRoom` y `BossRoom` usan la lógica de `sim/room/rooms.ts`. `RoomCtx` da acceso al mundo de la simulación.
- `PuzzleRoomSystem` pasa a ser una **vista**: dibuja leyendo `PuzzleSim` y repinta cuando cambia el estado. Pisar los botones y llevar el pedestal van en los pasos fijos.

---

## [0.11.3] — alpha 0.11.3 — 2026-12-07

Simulación sin Phaser, fase 4: habilidades y clases (`mejoras/Plan_Simulacion_v0.11.md`). La lógica del caballero y del pistolero corre en `src/sim/`; Phaser solo dibuja y hace sonar los efectos. **No cambia cómo se juega.**

### Añadido
- `src/sim/classes/knight.ts` (`KnightSim`): las 4 habilidades del caballero (Embiste con las estocadas del Tier III, Sierra, Tajo cargado y su onda, Juicio). Antes vivían en `game/SkillSystem.ts`.
- `src/sim/classes/gunslinger.ts` (`GunslingerSim`): el revólver, el qorilazo, Full shot, Fanning, Coin shot y Dead Eye. Antes vivían en `game/classes/GunslingerKit.ts`.
  - Lo que antes era un `delayedCall` de Phaser es una **acción pendiente** con su hora en el reloj de la simulación: el aturdimiento de la punta del lazo, la segunda explosión, los tiros del abanico y los del Dead Eye. Al limpiar la sala se descartan.
  - El ángulo de las mitades de moneda sin objetivo sale del flujo de azar de combate (antes `Math.random`).
- `src/sim/classes/types.ts`:
  - `ClassCtx`: lo que la lógica de una clase necesita del exterior.
  - `BossPort`: el jefe sigue en Phaser hasta la fase 6 y se ve a través de este puerto. Los mecanismos de acertijo se ven con `puzzleHit`.
  - `ClassFx`: los efectos cosméticos de un instante (chispas, sonidos, anillos, trazadoras, sacudidas, destellos, textos flotantes y el aviso `skill-cast`). Viajan como el evento nuevo `classFx`.
- `game/classes/classFxView.ts`: convierte cada `classFx` en partículas, sonido y tweens. El azar de ahí (estela del embiste, ángulo de las estocadas y de los cortes del Juicio) es solo visual.
- Tests (205 en total): las habilidades de las dos clases corren en Node, sin Phaser, más un test de determinismo con la misma semilla.

### Cambiado
- `SkillSystem` y `GunslingerKit` pasan a ser **vistas**: dibujan la sierra, las ondas, la carga del Tajo, el área del Juicio, las balas, las monedas, la cuerda, el revólver y las marcas del Dead Eye leyendo el estado de la simulación.
- Las habilidades dan sus **pasos fijos** junto al jugador (`ClassKit.step`). En cada paso la clase decide cómo se mueve el jugador (libre, bloqueado o forzado por el embiste). El dibujo va aparte (`ClassKit.render`).
- La ventana del bloqueo perfecto del escudo se mide con el reloj de la simulación.
- Las balas y las monedas del pistolero chocan con los sólidos de la sala de la simulación (muros, rocas y puertas cerradas).

---

## [0.11.2] — alpha 0.11.2 — 2026-12-07

Simulación sin Phaser, fase 3: el jugador (`mejoras/Plan_Simulacion_v0.11.md`). El jugador se mueve en `src/sim/` a partir de **comandos de entrada**, el germen del protocolo de la 0.12. **No cambia cómo se juega.**

### Añadido
- `src/sim/commands.ts`: el comando de entrada (`PlayerCommand`).
  - Lleva un número (`seq`), la dirección, el ángulo de apuntado y los botones como bits: mantenidos, apretados y soltados.
  - Es lo único que el jugador le da a la simulación. En la 0.12 el cliente se lo enviará al servidor.
- `src/sim/player/`: el jugador en la simulación.
  - `playerSim.ts`: cuerpo, movimiento con choques contra muros, rocas, puertas cerradas y pilares, y el dash. Los botones apretados se aplican una sola vez por comando, aunque el cuadro tenga varios pasos.
  - `state.ts` (antes `game/player/PlayerState.ts`): temporizadores del combo, del dash y de los estados.
  - `swing.ts`: a qué enemigos alcanza un tajo de espada.
  - `hit.ts`: el daño recibido (inmune → escudo → defensa) y la invulnerabilidad tras un golpe o un bloqueo perfecto.
- `src/sim/pickups.ts`: oro y orbes de maná. Se dispersan, vuelan hacia el jugador cercano y se recogen con un evento.
- Eventos nuevos: `playerDashed` y `pickupCollected`.
- Tests (187 en total):
  - Caminar (también en diagonal), choques con rocas y pilares, y dash una sola vez por comando.
  - Modos bloqueado y forzado, y teletransporte.
  - Golpes recibidos (invulnerabilidad, dash, bloqueo perfecto), tajo de espada y recolectables.

### Cambiado
- `PlayScene` traduce teclado y mouse a un comando por cuadro, y desde ese comando despacha el ataque, la acción secundaria, las habilidades, los objetos y la interacción. El clic del mouse también entra al comando.
- **Un solo reloj de pasos fijos** (60 por segundo) en la escena: el jugador, los recolectables y los enemigos dan los mismos pasos (`SimFrame`). El sprite del jugador se dibuja interpolado.
- El cuerpo de Phaser del jugador ya no se mueve ni choca: solo sigue al sprite para lo que aún es de Phaser (pinchos y balas del jefe, fases 5 y 6).
- Los pilares y pedestales de los acertijos, y el pilar de las preguntas, frenan al jugador en la simulación.
- Entrar a una sala, ir al campamento o apartarse de un pilar mueven al jugador con `teleportPlayer`. Las habilidades lo frenan con `stopPlayer`.
- El botín de los enemigos (si cae oro o maná, y cuánto oro) sale del flujo de azar "botín" con semilla, ya no de `Math.random`.

---

## [0.11.1] — alpha 0.11.1 — 2026-12-06

Simulación sin Phaser, fase 2: los enemigos (`mejoras/Plan_Simulacion_v0.11.md`). Su estado, su IA y sus balas ahora corren en `src/sim/`, y Phaser solo los dibuja. **No cambia cómo se juega.**

### Añadido
- `src/sim/enemySim.ts`: los enemigos en la simulación.
  - Aparición, IA, movimiento con la física propia, daño, empuje, aturdido, muerte y balas enemigas.
  - Todo vive en el `SimWorld` de la partida (`world.enemies` y `world.enemyBullets`).
- `src/sim/enemies/`: el comportamiento de cada tipo (melee, ranged, lobo y cuervo). Cada uno deja una `pose` (cargando, apuntando, telegrafiando, embistiendo, recuperándose, descansando) que la vista usa para elegir textura y tinte.
- `src/sim/events.ts`: eventos de juego (aparición, golpe, muerte, golpe al jugador, bala que alcanza al jugador, aullido, graznido, lobo estrellado). El cliente los convierte en sonido, destellos y sacudidas de cámara.
- Tests (167 en total):
  - Enemigos en Node, sin Phaser: persiguen y golpean, disparan, las balas mueren contra las rocas y atraviesan al jugador en dash.
  - No atraviesan rocas, no se enciman, reciben daño, empuje y muerte, y se quedan quietos aturdidos.
  - Con la misma semilla, la misma pelea da el mismo resultado.

### Cambiado
- `EnemySystem` ahora es la vista.
  - Avanza la simulación en pasos fijos de 1000/60 ms e interpola el dibujo entre pasos.
  - Dibuja sprites, barras de vida, tintes, el destello del golpe y las balas.
  - Ya no hay cuerpos de Phaser para enemigos ni balas enemigas, ni sus colisiones en `PlayScene`.
- `PlayScene` le pasa a la simulación la caja de la sala y los sólidos activos: muros, rocas y puertas cerradas. Lo hace al armar la sala y cada vez que cambia una puerta o el terreno.
- Cada piso tiene su propio `SimWorld`. El azar de los enemigos (enfriamientos y aparición junto a los arbustos) sale del flujo de combate con semilla, ya no de `Math.random`.
- `src/game/enemies/` quedó solo con la vista de cada tipo (texturas, tintes y color al morir).
- El pipeline de daño (`applyHit`) pasó a `src/rules/applyHit.ts` para que lo use la simulación. `game/combat/applyHit.ts` lo re-exporta.
- Habilidades, espada, bombas, escudo y pistolero leen la posición y el radio del enemigo desde la simulación (`e.body`).

### Corregido
- En las salas XL, las balas enemigas ya no desaparecen al pasar x = 1120 o y = 700: ahora mueren al salir de la sala.
- El destello blanco del golpe ahora se ve también en el lobo mientras acecha.

---

## [0.11.0] — alpha 0.11.0 — 2026-12-06

Simulación sin Phaser, fase 1: el núcleo (`mejoras/Plan_Simulacion_v0.11.md`). Es la base donde se moverá la lógica del juego en las próximas fases. **No cambia cómo se juega:** el juego todavía no usa este núcleo.

### Añadido
- `src/sim/physics.ts`: física propia y simple.
  - Círculos con velocidad (`SimBody`) contra rectángulos (muros y rocas) y contra los bordes de la sala.
  - Al chocar, el cuerpo se desliza por la pared.
  - Sub-pasos para que algo muy rápido no atraviese una pared.
  - Separación entre círculos; un cuerpo inmóvil (como un jefe) no se mueve.
- `src/sim/world.ts`: `SimWorld`, el estado de cada partida.
  - Tick y tiempo propios, ids numéricos y la geometría de la sala (ya no es global).
  - Flujos de azar con semilla separados para el combate y el botín.
  - El paso es de 1000/60 ms en el navegador y será de 1000/20 ms en el servidor.
- `src/sim/clock.ts`: `FixedStepClock`. Dice cuántos pasos fijos tocan en cada cuadro, con un tope para que un tirón no congele el juego, y da el `alpha` para interpolar el dibujo.
- Tests (146 en total):
  - Física, reloj y determinismo: con la misma semilla, la misma simulación da el mismo resultado.
  - Pureza: `src/sim/` no puede importar Phaser, el DOM, `node:*` ni la vista, ni usar `Math.random`, `Date.now` o `performance.now`.

---

## [0.10.0] — alpha 0.10.0 — 2026-12-06

Tier III del caballero (`mejoras/Responder_Preguntas.md` §4). Reemplaza el Tier III que tenían Embiste, Sierra y Tajo, con los mismos nombres. Juicio no cambia.

### Cambiado
- **Embiste (Q), Tier III:**
  - El embiste va 15% más lento y recorre la misma distancia, para tener más margen.
  - Si pulsas [Q] otra vez mientras dura (o hasta 0,12 s después), haces una **ráfaga de estocadas**: 10 estocadas rápidas al frente en 0,7 s.
  - Cada estocada hace el 30% del daño del embiste y casi no empuja, así el enemigo se queda delante. Esta segunda Q no cuesta maná.
  - Antes: "si mata, se reinicia gratis una vez".
- **Sierra (R):**
  - **Forma normal:** mientras gira, atrae como una aspiradora a los enemigos que estén a menos de 150 px. Antes solo los ralentizaba.
  - **Tier III:** vuelve lenta buscándote (300 en vez de 820), sigue atrayendo y daña cada 0,25 s en el camino de regreso. Antes: un solo golpe al volver.
- **Tajo (F), Tier III:**
  - La onda se reemplaza por una lenta (260 en vez de 760) y más grande.
  - Arrastra a los enemigos pegados a su frente y los daña cada 0,25 s, con el 22% del daño del tajo por golpe.
  - Antes destruía los proyectiles enemigos.
- Textos de Tier III actualizados en el catálogo (se ven en la elección de habilidades y en el inventario).

### Añadido
- Constantes `EMBISTE_TIER3`, `SIERRA_PULL`, `SIERRA_TIER3` y `TAJO_TIER3` en `skillCatalog.ts`.
- Funciones puras `embisteDurationMs` y `embisteStabsTotalDamage` (`rules/skills.ts`).
- Prueba `knightTier3.test.ts`. En total, 127 pruebas.

## [0.9.0] — alpha 0.9.0 — 2026-12-06

Sistema de clases por datos y nueva clase jugable: el **pistolero morochuco** (`mejoras/Responder_Preguntas.md` §3). El caballero se juega igual que antes.

### Añadido
- **Elección de personaje** después de la pantalla de entrada. Muestra retrato, estadísticas y habilidades de cada clase. La clase vale para toda la partida, también al empezar una run nueva con [N].
- **`data/classCatalog.ts`**: cada clase define sus estadísticas base, su hoja LPC, sus 4 habilidades (Q R F X), su definitiva, si usa escudo y su línea de ayuda.
  - Caballero: 100 de vida, 24 de daño base, velocidad 245, 100 de maná.
  - Pistolero: 85 de vida, 20 de daño base (24 con el arma inicial), velocidad 260, 120 de maná.
- **`game/classes/`**: kit de clase (`ClassKit`). PlayScene solo reenvía la entrada (clic, clic derecho, Q R F X) al kit de la clase.
  - `KnightKit` envuelve la espada, el escudo y las habilidades de siempre.
  - `GunslingerKit` es el pistolero.
- **Pistolero morochuco:**
  - **Revólver** (clic/J): 6 balas. Cadencia 25% más lenta que la espada (269 ms). Al vaciarse recarga solo en 1,11 s (50% más que el combo del caballero), sin frenar al jugador. Las balas chocan con rocas y muros, golpean enemigos, al jefe, sus orbes, tótems y sellos, y los mecanismos de los acertijos. Cada acierto da maná.
  - **Qorilazo** (clic derecho): latigazo sin daño. Empuja según la vida máxima del enemigo: los pequeños salen volando, los grandes apenas se mueven y el jefe no se mueve. La punta además aturde 0,4 s. Deshace las balas enemigas que toca.
  - **Full shot** (Q, mantener): bala cargada que explota. Con la carga 1 hace 1 explosión y con la carga 2, dos. Gasta 1 bala y el maná completo; si se suelta antes de la carga 1, no dispara ni gasta nada.
  - **Fanning** (R, mantener para ver el cono): vacía el tambor en abanico. Cada bala cuesta 1/6 del maná máximo. Después recarga.
  - **Coin shot** (F): lanza un real español; hay hasta 4, cada uno con su propia recarga. Si una bala le da, se parte y las 2 mitades buscan a los enemigos más cercanos. El daño se multiplica según el tiempo en el aire: sube hasta ×1,5, brilla 0,5 s con ×2,25 y luego baja.
  - **Dead Eye** (X, definitiva al nivel 10):
    - Al canalizar marca hasta 3 objetivos (los de más vida) y el daño asegurado sube hasta la vida del más fuerte.
    - Pulsar [X] otra vez (o esperar 2 s) dispara de 1 a 3 tiros de 2 balas; cada tiro va al objetivo con más vida y cuesta 1/3 del maná máximo. Los tiros que sobran no se gastan.
    - El tope por tiro es 150. Contra un jefe, el tope es el 20% de su vida máxima, menos que una fase.
- **Sprite LPC del pistolero** (`tools/lpc/compose-gunslinger.mjs` → `public/lpc/gunslinger.png` y `gunslinger.json`): vaquero con sombrero de ala ancha, bigote, chaleco de cuero y pañuelo rojo. El revólver y el qorilazo se dibujan en el juego. Solo se carga la hoja de la clase elegida.
- **Créditos:** se agregan los del pistolero (`CREDITS.txt` y panel de créditos).
- **HUD:**
  - Balas del revólver y barra de recarga.
  - Barra de carga bajo la ranura que se carga (Tajo, Full shot, Dead Eye).
  - Monedas listas en la ranura del Coin shot.
  - Línea de ayuda de la clase.
- **`rules/gunslinger.ts`**: reglas puras del revólver, el empuje del qorilazo, las cargas del Full shot, el multiplicador de las monedas, los ángulos del Fanning y el reparto del Dead Eye.
- `BALANCE.gunslinger` con todas las cifras del pistolero.
- Pruebas `gunslinger.test.ts` y `classes.test.ts`. En total, 123 pruebas.

### Cambiado
- **`RunState.classId`:** las estadísticas base, la vida inicial y el maná máximo salen de la clase.
  - `maxManaOf(run)` reemplaza a `BALANCE.mana.max`.
  - Una clase sin escudo empieza sin escudo, y uno equipado no le da bloqueo.
- **Progresión:** en los niveles 3, 5 y 8 solo se eligen habilidades de la propia clase, y al nivel 10 llega la definitiva de la clase. El panel de la definitiva y el índice del Códice muestran las habilidades de la clase.
- `handlePlayerSwordArc` (jefe) y `handleSwordHit` (acertijos) devuelven si golpearon algo, para que la bala se detenga. Nuevo `BossSystem.handlePlayerProjectile` y `destroyBulletsInCircle`.
- `playerSprite`: las animaciones se crean según la hoja de la clase (`setPlayerClass`, `playerSheetKey`).

## [0.8.10] — alpha 0.8.10 — 2026-12-06

Modularidad, fase 9: los minijuegos del jefe pasan a un registro. No cambia cómo se juega.

### Añadido
- **`game/bossMinigames/`**: un archivo por minijuego, con `build` (crea orbes y etiquetas), `update` (lógica de cada frame) y `pressure` (el "bajo fuego" del Amaru).
  - `orbs4.ts`: los 4 Orbes.
  - `safeZones.ts`: las zonas seguras en 3 pasos y el Orbe de Ruptura.
  - `finalMinigames.ts`: la presión de los 5 sellos del Amaru (Tótems, Cuadrantes, Orbes-pilares, Polaridad y Piedra). Su lógica sigue en `FinalBossArena`.
  - `index.ts`: el registro `BOSS_MINIGAMES`. Si falta un minijuego, TypeScript avisa.
  - `types.ts`: `MinigameHost`, lo que el jefe les presta (escena, estado, orbes, balas, marcas de impacto).
- Prueba `bossMinigames.test.ts`: la presión de cada sello del Amaru (balas, marcas y tiempos de siempre). En total, 106 pruebas.

### Cambiado
- `BossSystem` ya no tiene ramas `mg.kind === …`: crear objetos, el paso de cada frame, la presión y "¿es del jefe final?" se le preguntan al registro.
  - El cuadro de cada frame se reutiliza, así que no reserva memoria nueva.
  - Bajó de 1123 a 1003 líneas.
- Un minijuego nuevo = un archivo en `game/bossMinigames/`, su `kind` en las reglas y una línea en el registro.

---

## [0.8.9] — alpha 0.8.9 — 2026-12-06

Modularidad, fase 8: estados con etiquetas. No cambia cómo se juega: duraciones y efectos son los mismos.

### Añadido
- **`rules/status.ts`** (puro, sin Phaser): `StatusSet`, un contenedor de estados con duración.
  - `add`, `tick`, `has(etiqueta)`, `remove(etiqueta o id)`.
  - Cada estado elige qué pasa si se aplica de nuevo:
    - **refrescar:** queda la duración mayor.
    - **acumular:** se suman.
    - **ignorar:** no cambia.
  - Reutiliza sus arreglos, así que no reserva memoria por frame.
  - Etiquetas que entiende el juego (`STATUS_TAG`): `control.aturdido`, `control.empuje` e `inmune.dano`.
  - `statusDamageModifiers`: los estados con `inmune.dano` llegan al pipeline de daño como modificador "inmune".
- **`data/statusCatalog.ts`**: `aturdido`, `empujado` e `invulnerable`, con las duraciones de siempre. Un estado nuevo que use etiquetas existentes (por ejemplo, "congelado" con `control.aturdido`) se agrega solo aquí.
- Prueba `status.test.ts`: duración, refrescar, acumular, ignorar, etiquetas, varios estados que terminan juntos e inmunidad en el pipeline. En total, 102 pruebas.

### Cambiado
- **Enemigos:** `stunMs` y `knockbackMs` pasan a `status`. `EnemySystem` pregunta por etiqueta (`has(control.aturdido)`), y el tinte azul de aturdido sale del estado. `EnemyDef.onStunned` se mantiene.
- **Jugador:** `invulnMs` pasa a `PlayerState.status` (estado `invulnerable`); el parpadeo sale de la etiqueta `inmune.dano`.
  - En el pipeline de daño, la invulnerabilidad del jugador ahora llega como modificador.
  - El dash, las habilidades y el truco de vida infinita también son modificadores "inmune".
- El Escudo de Bloqueo del jefe sigue siendo una fase de su máquina de estados (`SHIELDED_MINIGAME`), porque va unido a los minijuegos. Para el daño ya es un modificador desde la 0.8.8.

---

## [0.8.8] — alpha 0.8.8 — 2026-12-06

Modularidad, fase 7: un solo camino para el daño. No cambia el balance: todos los números son los mismos.

### Añadido
- **`rules/damage.ts`** (puro, sin Phaser): el pipeline único de daño.
  - Un golpe es un `HitIntent` (cantidad, equipo que ataca, etiquetas como `espada`, origen, empuje).
  - Primero se mira la relación entre equipos (`TEAM_RELATION`): jugador, hostil y neutral. Nadie daña a su propio equipo, y las trampas (neutral) dañan a todos.
  - Después se aplican los modificadores del objetivo, siempre en el mismo orden sin importar cómo vengan: inmune → escudado → bloqueo → multiplicador → defensa.
  - `resolveHit` devuelve si el golpe hizo daño, fue bloqueado o se ignoró, cuánto daño quedó y si fue bloqueo perfecto.
  - Dentro no hay "si es el jefe" ni "si es el jugador": las diferencias son modificadores.
- **`game/combat/applyHit.ts`**: `Damageable` (enemigos, jefe y jugador) y `applyHit`, que junta los modificadores, resuelve el golpe y lo aplica. Reutiliza una sola lista, así no reserva memoria nueva por golpe.
- Prueba `damage.test.ts` con los números de siempre:
  - espada contra enemigos y cuervo en descanso (×1.5);
  - defensa con mínimo, escudo normal y perfecto;
  - invulnerabilidad;
  - jefe escudado y vulnerable (×2.25), comparado contra el cálculo anterior;
  - equipos y orden de los modificadores.
  En total, 95 pruebas.

### Cambiado
- `EnemySystem.damageEnemy`, `BossSystem.damageBossDirect` y `PlayerDamage.take` ahora solo arman el objetivo y llaman al pipeline. Conservan sus parámetros, así que la espada, las habilidades, las bombas, las balas y los peligros del jefe no cambiaron.
- Cuervo en descanso: en vez de `EnemyDef.damageTakenMultiplier` usa `EnemyDef.damageModifiers` (un modificador ×1.5).
- Jefe: el Escudo de Bloqueo y la fase vulnerable son modificadores. La nueva `applyBossHpLoss` resta la vida respetando los umbrales, y `applyDamageToBoss` la sigue usando.
- `computeDamageTaken` usa el pipeline con los modificadores del jugador (`playerDamageModifiers`): escudo y defensa.
- Los eventos `enemy-killed`, `player-damaged` y `boss-defeated` se siguen emitiendo desde el mismo lugar que en la 0.8.7.

---

## [0.8.7] — alpha 0.8.7 — 2026-12-06

Modularidad, fase 6: eventos del juego. No cambia cómo se juega.

### Añadido
- **`game/gameEvents.ts`**: emisor de eventos tipado (`gameEvents.emit` / `gameEvents.on`).
  - Entrega en orden de suscripción; `on` devuelve la función para desuscribirse.
  - Si un oyente falla, los demás siguen y el juego no se rompe.
  - Corta las cadenas de eventos que se llaman entre sí a partir de 8 niveles.
  - 22 eventos (enemigo derrotado, subida de nivel, cofre abierto, jefe derrotado, etc.). Los que causa un jugador llevan `by` (su id), pensando en el cooperativo.
  - Cada evento está marcado como **de juego** o **cosmético** (leer el Códice y su %); en el cooperativo, el servidor replicará solo los de juego.
  - Regla: quien es dueño del estado lo cambia y luego avisa; los oyentes solo producen efectos (sonido, telemetría, reportes).
- **`game/listeners/`**, oyentes que se instalan una vez al arrancar (`main.ts`):
  - Telemetría: guarda los mismos nombres y datos que antes, así los análisis de balance no cambian.
  - Sonidos: subir de nivel, lanzar habilidad, recibir daño, bloqueos del escudo, poción, cofre, acertijo resuelto y cuarto despejado.
  - Servidor: inicio de la partida, progreso de piso, hojas de la Crónica, respuestas y victoria final.
- Prueba `gameEvents.test.ts`: orden de entrega, desuscripción (también durante un emit), corte por profundidad, errores aislados y que la telemetría queda igual. En total, 88 pruebas.

### Cambiado
- PlayScene, las salas (jefe, acertijo, santuario, inicio, combate), los módulos del jugador, las habilidades y las pantallas del Códice, tienda, forja e inventario ya no llaman directamente a la telemetría, al servidor ni a esos sonidos: emiten un evento.
- `PlayerHost` lleva el `playerId` del jugador.

---

## [0.8.6] — alpha 0.8.6 — 2026-12-06

Modularidad, fase 5: el jugador sale de PlayScene. No cambia cómo se juega.

### Añadido
- **`game/player/`**, con todo lo del jugador que antes vivía en PlayScene:
  - `PlayerState.ts`: el estado de combate de **un** jugador (combo, esperas, dash, invulnerabilidad, escudo) en un solo objeto y sin Phaser. En el cooperativo habrá uno por jugador. También tiene los temporizadores, el inicio del golpe del combo y el del dash, con los mismos números de siempre (`PLAYER_TIMING`).
  - `PlayerCombat.ts`: combo de espada de 3 golpes y dash.
  - `PlayerShield.ts`: levantar, bajar y dibujar el escudo, y cuánto bloquea según de dónde viene el golpe.
  - `PlayerConsumables.ts`: poción, bomba y explosión (también derriba muros agrietados).
  - `Pickups.ts`: oro y orbes de maná que sueltan los enemigos.
  - `PlayerDamage.ts`: daño al jugador (inmunidades → escudo → defensa) y caída.
  - `types.ts`: `PlayerHost`, lo que PlayScene les presta (sala actual, sistemas, avisos).
- **Pruebas** (`playerState.test.ts`): combo de 3 con remate, reinicio del combo, dash con y sin dirección, fin de la invulnerabilidad y estado separado por jugador.

### Cambiado
- **PlayScene** solo crea los módulos del jugador y les pasa las teclas: baja de 1953 a 1600 líneas. La meta del plan (menos de 800) depende de las fases siguientes, porque lo que queda es sobre todo dibujo de salas, campamento y HUD.

---

## [0.8.5] — alpha 0.8.5 — 2026-12-06

Salas XL, como las de Isaac (pedido de mejoras3). Las fases de modularidad que seguían se corren una versión (jugador fuera de PlayScene pasa a la 0.8.6).

### Añadido
- **Salas XL** de 3 formas: **2×1** (horizontal o vertical), **L de 3 celdas** y **2×2**. Salen en cerca de 1 de cada 20 salas (`BALANCE.dungeon.xlRoomChance = 0.15` por sala candidata).
  - Solo salas de combate que no son callejón; jefe, tesoro, acertijo y santuario no cambian.
  - Las celdas extra ocupan huecos vacíos del mapa. Pueden tocar otras salas, pero ahí solo hay pared. Todas las puertas siguen en la celda original, así que el recorrido del mapa es el mismo que sin XL.
  - Usan su propio generador aleatorio: cada semilla conserva sus salas, sus tipos y sus puertas.
  - Cada celda trae su propio molde de combate. Las celdas extra traen la mitad de criaturillas y no tienen arbustos, para que la experiencia total del piso casi no cambie (la curva de niveles sigue igual).
  - El cofre de recompensa aparece en la celda de las puertas.
- **Cámara** que sigue al jugador en las salas XL. En las salas normales sigue quieta.
- **Minimapa y mapa completo [M]:** las salas XL se dibujan como una sola pieza con su forma.
- **`rules/roomShape.ts`:** formas, celdas y medidas de las salas XL.
- **`ROOM_BOUNDS`** (`game/roomGeometry.ts`): medidas de la sala actual. Enemigos y habilidades (sierra, onda del tajo) las usan para chocar con las paredes.
- **Pruebas** (`xlRooms.test.ts`): solo salas de combate con 2+ puertas, las celdas no se pisan, las XL no cambian las puertas del mapa, el interior cae dentro de la sala, misma semilla = mismas XL, frecuencia ~1/20 y salen las 3 formas.
- **README:** sección de salas XL con la semilla de ejemplo `ISAAC1861` (las 3 formas al lado del inicio).

### Cambiado
- **Muros, sombras y antorchas** (`drawRoomFloorAndWalls`) se dibujan celda por celda. Entre celdas de la misma sala no hay muro. El hueco de las salas en L se ve oscuro.
- La **viñeta** de los bordes queda fija a la pantalla.
- El **apuntado** con el mouse se calcula con la posición actual de la cámara.

---

## [0.8.4] — alpha 0.8.4 — 2026-12-06

Modularidad, fase 4: el aspecto de cada tipo de sala vive en una sola tabla. No cambia cómo se ve ni cómo se juega.

### Añadido
- **`data/roomKindStyle.ts`:** `ROOM_KIND_STYLE` guarda, por cada tipo de sala, su ícono del minimapa, el color de su borde en el minimapa y su puerta especial (colores, adorno, si tiene versión cerrada y prioridad). TypeScript avisa si un tipo de sala nuevo no tiene su fila.
- **`doorTextureKey`:** elige la puerta entre dos salas vecinas. Gana la de mayor prioridad (jefe > secreta > tesoro > acertijo > santuario).
- **Pruebas** (`roomKindStyle.test.ts`): todos los tipos tienen estilo; la puerta elegida es igual a la de antes en las 98 combinaciones posibles; íconos y colores del minimapa sin cambios.

### Cambiado
- **Puertas** (`game/textures.ts`): se generan recorriendo la tabla. Los adornos (cráneo del jefe, corona del tesoro, gemas del acertijo, hoja del santuario, boquete secreto) quedan como funciones aparte.
- **`PlayScene.resolveDoorTexture`**, **`iconForRoomKind`** y el **color del minimapa** en `HudScene` leen la tabla en vez de cadenas de `if`/`switch`.
- Agregar un tipo de sala nuevo (por ejemplo las salas XL) ahora es añadir una fila a la tabla y un handler en `scenes/rooms/`.

---

## [0.8.3] — alpha 0.8.3 — 2026-12-06

Modularidad, fase 3: salas complejas. No cambia cómo se juega (salvo un detalle del oro, abajo).

### Añadido
- **`rooms/CombatRoom.ts`:** terreno, arbustos y enemigos; "cuarto despejado"; cofre de recompensa (dónde aparece y cómo se abre).
- **`rooms/PuzzleRoom.ts`:** acertijos de pilares/placas/antorchas, la recompensa del cofre y el aviso de hoja que falta en el Pilar. El código de las salas de preguntas (sin uso desde la 0.8.1) también vive aquí.
- **`rooms/BossRoom.ts`:** arena, jefe, trampilla al siguiente piso y `defeatBoss` (fin de la run con el jefe final).
- **`RoomHandler`** suma `update` (cada frame), `isCombat` (sin regeneración de maná) y `hasPendingReward` (si la sala aún guarda su hoja clave).
- **`RoomCtx`** suma lo que necesitan estas salas: sus sistemas (enemigos, acertijos, preguntas, jefe), dañar al jugador, dar XP, crear terreno, colisión con paredes, aviso de hoja que falta, esperar un tiempo, bajar de piso y reiniciar la run.
- **Tests:** qué salas cuentan como combate y cuáles guardan recompensa (68 tests).

### Cambiado
- **`PlayScene.ts`** pasa de 2196 a 1861 líneas. `update` ya no pregunta el tipo de sala: llama a `handler.update` y `handler.isCombat`. El aviso de hoja que falta usa `hasPendingReward` de cada sala en vez de una cadena de `kind === ...`.
- `onBossDefeated` de PlayScene solo llama a `defeatBoss` (lo siguen usando la espada, las bombas y las habilidades).
- **Oro del cofre de acertijo:** sale de una semilla por sala (como el de los demás cofres) en vez de al azar. El rango no cambia.

### Eliminado
- `rooms/LegacyRoom.ts` (el manejador temporal de la fase 2).

---

## [0.8.2] — alpha 0.8.2 — 2026-12-06

Modularidad, fase 2: interfaz de salas y salas simples. No cambia cómo se juega.

### Añadido
- **Carpeta `src/scenes/rooms/`:** cada tipo de sala es un `RoomHandler` con `setup` (armar la sala), `onInteract` (tecla E) y `header` (título del HUD).
  - `StartRoom.ts`: alfombra, atril del Códice y flechas del piso 1.
  - `ChestRoom.ts`: Cámara del Tesoro y Sala Secreta (el mismo código, con `isSecret`).
  - `SanctuaryRoom.ts`: bendición del santuario.
  - `LegacyRoom.ts` (temporal): COMBAT, PUZZLE y BOSS siguen armándose en PlayScene hasta la fase 3.
- **Registro `ROOM_HANDLERS`** (`rooms/index.ts`), con los pasos para agregar un tipo de sala. Si falta registrar uno, TypeScript da error.
- **`RoomCtx`:** lo único que las salas pueden pedirle a PlayScene (mostrar avisos, abrir puertas, curar, abrir cofres…). Las salas ya no tocan los campos privados de la escena.
- **`PlayerId`:** `onInteract` recibe qué jugador pulsó E (hoy siempre `local`), preparado para el cooperativo.
- **Test `roomRegistry.test.ts`:** todos los tipos registrados, títulos de las salas reales, cofres que se abren una sola vez y solo de cerca, y santuario que bendice una sola vez. Corre sin Phaser.

### Cambiado
- **`PlayScene.ts`** pasa de 2456 a 2196 líneas: `enterRoom`, la tecla E y el título del HUD llaman al registro en vez de preguntar `room.kind === '...'`.
- Las salas nuevas calculan distancias sin Phaser (`rooms/geom.ts`), para poder moverlas a la simulación de la v0.9.

---

## [0.8.1] — alpha 0.8.1 — 2026-12-06

Correcciones de mejoras3 y mejoras4. La modularidad sigue en la 0.8.2 (las fases de `Plan_Modularidad_v0.8.md` corren un número).

### Añadido
- **Panel `⚙ DEBUG`** (solo con `?debug=1`, arriba a la izquierda, plegado al inicio): interruptores de **vida infinita** y **maná infinito**, y botones **matar enemigos** (dan XP como siempre; en el jefe fuerza el siguiente sello), **abrir puertas** y **siguiente piso** (en el campamento entra al piso). Archivo `src/ui/debugPanel.ts`; para agregar otro se suma un campo o una acción ahí.

### Cambiado
- **Rocas del tamaño de la casilla:** el dibujo pasó de ~40×22 px a 60×52 px y la colisión ahora mide lo mismo que el dibujo (antes era 48×44 y no coincidía). Ya no parece que se atraviesan, y las balas dejan de chocar contra una parte invisible de la roca.
- **Salas de acertijo:** las 3 salas de cada piso vuelven a ser de pilares, placas y antorchas. Ya no se generan salas de preguntas de historia (verdadero/falso ni de 4 opciones). El código de las preguntas queda sin uso.
- Se quitaron los textos que decían que el Pilar de la Crónica haría preguntas (aviso del campamento y Códice).

### Corregido
- **Pilar (PARES):** al soltarlo queda **delante del personaje, hacia donde mira**. Si ahí no cabe (alfombra, cofre, puerta u otro pilar), se aleja en esa misma dirección y solo después prueba direcciones cercanas. Antes caía debajo del personaje.

---

## [0.8.0] — alpha 0.8 — 2026-12-06

Modularidad, fase 1: registro de enemigos. No cambia cómo se juega.

### Añadido
- **Carpeta `src/game/enemies/`:** cada enemigo (criaturilla cuerpo a cuerpo, criaturilla a distancia, lobo y cuervo) tiene su propio archivo con sus texturas, color al morir, radio de colisión e IA.
- **Registro `ENEMY_DEFS`** (`enemies/index.ts`), con los pasos para agregar un enemigo nuevo. Si falta registrarlo o ponerle vida o XP, TypeScript da error.
- **Test `enemyRegistry.test.ts`:** revisa que todos los enemigos estén completos y que el radio y el cerebro sigan iguales a la v0.7.4.

### Cambiado
- **`EnemySystem.ts`** pasa de 666 a 413 líneas y ya no tiene ningún `kind === '...'`. Las reglas especiales del lobo y del cuervo (no frenarse al embestir, aturdirse al chocar, recibir más daño al descansar) ahora son funciones dentro de su propio archivo.
- `ActiveEnemy` guarda la IA propia en un solo campo `brain` en vez de `wolf` y `crow`.
- `BALANCE.xp.enemy` y `xpForEnemyKind` usan el tipo `EnemyKind` en vez de `string`.

---

## [0.7.4] — alpha 0.7.4 — 2026-12-05

Optimización, fase 6 de 6: imagen Docker y arranque/apagado del servidor.

### Cambiado
- **Imagen ~146 MB más pequeña:** `phaser` pasó a `devDependencies` (solo se usa al compilar el juego), así que la imagen final solo instala `pg`. También se limpia la caché de npm.
- **Contenedor sin root** (`USER node`) y con `HEALTHCHECK` contra `/health`.
- `.dockerignore` excluye `.omc`, `tools`, `CHANGELOG.md` y `coverage`.

### Corregido
- **Apagado ordenado:** con `SIGTERM` (Railway al redesplegar) o `SIGINT`, el servidor deja de aceptar conexiones, termina las peticiones en curso y cierra el pool de Postgres (máximo 10 s).
- **Base de datos no lista al arrancar:** si la migración falla, se reintenta en segundo plano (hasta 6 veces, con espera creciente) en vez de quedarse sin tablas hasta el siguiente reinicio. El error se muestra aunque venga sin mensaje (p. ej. `ECONNREFUSED`).

---

## [0.7.3] — alpha 0.7.3 — 2026-12-05

Optimización, fase 5 de 6: base de datos y reportes del profesor.

### Añadido
- **Índices nuevos** (se crean solos al arrancar el servidor): `classes(teacher_id)`, `runs(student_id)`, `answers(run_id)`, `answers(student_id, created_at DESC)` y `custom_questions(class_id)`.
- `transaction()` en `server/db.mjs` para agrupar varias escrituras.

### Cambiado
- **Reporte de clase más ligero:**
  - los totales de cada alumno solo cuentan las respuestas y partidas de esa clase (antes recorrían las de toda la base en cada reporte);
  - las estadísticas por tema, por pregunta y por alumno salen de una sola consulta (`GROUPING SETS`) en vez de tres;
  - pasa de 6 consultas simultáneas a 2, así varios profesores a la vez ya no acaparan el pool de conexiones;
  - los resultados son los mismos (comprobado contra las consultas anteriores).

### Corregido
- Crear una pregunta que reemplaza a otra, y borrar una pregunta propia, ahora se hacen en una transacción: o se guardan todos los cambios o ninguno.

---

## [0.7.2] — alpha 0.7.2 — 2026-12-05

Optimización, fase 4 de 6: estabilidad y seguridad del servidor.

### Corregido
- **Los inicios de sesión congelaban el servidor:** contraseñas y PIN usan `scrypt` asíncrono; antes cada login bloqueaba ~50-100 ms todas las peticiones, incluidos los archivos del juego.
- **Caída por la base de datos:** el pool de Postgres tiene listener de errores (una conexión inactiva cortada ya no tumba el proceso) y un tiempo máximo de 10 s para conectar.
- **Límite de intentos fácil de saltar:**
  - la IP se toma de la última entrada de `X-Forwarded-For` (la que añade Railway), no de la primera, que la inventa el cliente;
  - nuevo límite por cuenta (30 intentos cada 15 min) que no depende de la IP, para que el PIN de 4 números no se pueda adivinar;
  - el contador ya no se vacía entero al llegar a 5000 claves; solo se borran las caducadas o las más antiguas;
  - un inicio de sesión correcto limpia los intentos de esa cuenta.
- **Primer inicio de sesión simultáneo** del mismo alumno: daba error 500; ahora usa `ON CONFLICT`.
- **Cuerpos de petición raros:** `null`, números o listas responden 400 (antes 500), y el 413 de una petición demasiado grande ahora le llega al cliente.
- **Correo de profesor inexistente:** tarda lo mismo que uno existente, para no revelar qué correos tienen cuenta.

---

## [0.7.1] — alpha 0.7.1 — 2026-12-05

Optimización, fase 3 de 6: entrega de archivos y red del cliente.

### Cambiado
- **Archivos comprimidos:** el servidor envía JS, CSS, HTML y JSON con brotli (o gzip si el navegador no lo soporta). Phaser pasa de 1,48 MB a ~297 KB. La compresión se hace una sola vez por archivo y no bloquea el servidor.
- **Archivos en memoria con ETag:** `dist/` se guarda en memoria (con un `stat()` por petición para detectar un build nuevo). `index.html`, `profesor.html` y los sprites responden **304** si el navegador ya los tiene.
- **Respuestas en lote:** las respuestas del Pilar se juntan y se envían juntas (antes, un POST por pregunta). Lo pendiente se envía al ocultar la pestaña, y al cerrarla con `sendBeacon`.
- **Reintentos:** si falla la red o el servidor (5xx), las llamadas se reintentan hasta 3 veces con espera creciente.

### Corregido
- **Progreso perdido al empezar una partida:** el piso y las respuestas enviados antes de que el servidor devolviera el id de la partida salían con `runId: null` y no se guardaban. Ahora esperan a ese id.
- **Caída del servidor con URLs mal formadas** (`/%E0%A4%A`, bytes nulos): ahora responde 400.
- Cabecera `X-Content-Type-Options: nosniff` en los archivos estáticos y tipo correcto para `.txt`.

---

## [0.7.0] — alpha 0.7 — 2026-12-05

Optimización, fase 2 de 6: carga y memoria.

### Cambiado
- **Sprites LPC bajo demanda:** al arrancar solo se cargan el caballero y la espada de bronce inicial. Las demás espadas y escudos se descargan la primera vez que se equipan. Cada hoja ocupa ~7,7 MB de memoria de vídeo: se pasa de 13 hojas (~100 MB) a las que de verdad se usan.
- **Pantalla de entrada más rápida:** Phaser y las escenas se movieron a `src/startGame.ts`, que se carga con `import()` dinámico. El archivo inicial bajó de 1,74 MB a 43 KB; el motor se descarga en paralelo mientras se muestra el login.
- **Phaser en su propio archivo** (`phaser-*.js`, `manualChunks` en `vite.config.ts`): el navegador lo reutiliza de caché aunque cambie el código del juego.
- **Texturas procedurales:** cada textura se pinta con un solo `putImageData` en vez de un `fillRect` por píxel (arranque más rápido, mismo resultado).

---

## [0.6.0] — alpha 0.6 — 2026-12-05

Optimización, fase 1 de 6: fluidez durante la partida. El juego se ve y se juega igual; solo hace menos trabajo por frame.

### Cambiado
- **HUD:** desde el bucle del juego se actualiza a ~20 veces por segundo en vez de en cada frame. Los eventos (golpes, compras, abrir el mapa…) lo siguen actualizando al instante.
- **Minimapa y mapa completo:** solo se redibujan cuando cambia algo del mapa (sala actual, salas descubiertas o despejadas, cofres, pista ★…). Antes destruían y volvían a crear sus textos (★ ? ✦) en cada frame.
- **Chispas:** todas salen de un único emisor de partículas reutilizable, en vez de crear una imagen y una animación por chispa en cada golpe.
- **Barras de vida de los enemigos:** se redibujan solo cuando cambia la vida; el resto del tiempo solo se mueven con el enemigo.
- **Bucles de enemigos, ondas, bombas y peligros del jefe:** ya no copian listas ni buscan con `includes()` en cada frame (era O(n²) con muchos enemigos).
- **Suelo de las salas:** se dibuja en una sola textura por sala en vez de ~91 imágenes sueltas.
- **Antorchas y capas de espada/escudo:** solo cambian de imagen cuando cambia el frame.

### Corregido
- El HUD reinicia sus listas de etiquetas al recrearse la escena, para no quedarse con textos ya destruidos.

---

## [0.5.0] — alpha 0.5 — 2026-12-05

Cambios grandes de `mejoras/mejoras2.md` (tercera y última entrega): preguntas de historia, base de datos y panel del profesor.

### Añadido
- **Banco de historia:** los 78 temas del temario del curso (`cursos/temario_…md`) en `src/data/history/`, cada uno con resumen, fechas clave y 2 preguntas.
- **Generador de variantes:** además del banco, crea preguntas de «¿en qué año…?» (con años distractores cercanos) y de ordenar hechos en el tiempo, distintas en cada partida. No repite preguntas ya respondidas en la partida mientras haya otras.
- **Salas de preguntas:** las salas ❓ alternan entre acertijo lógico y preguntas de historia, y el patrón se invierte en cada piso (Piso I: 1 de preguntas, Piso II: 2…). El **Pilar de la Crónica** hace 3 preguntas (opción múltiple, verdadero/falso u ordenar) con corrección y repaso del tema. Cada error baja la calidad del cofre, igual que en los acertijos. En el mapa salen en ámbar.
- **Crónica del Perú:** al llegar a cada piso se ganan 2 hojas con temas del curso (primero los que el alumno ha visto menos). Nueva sección en el Códice; las preguntas salen de las hojas más recientes.
- **Base de datos PostgreSQL (Railway):** el servidor crea las tablas al arrancar y guarda alumnos, partidas, respuestas y preguntas propias de cada clase.
- **Entrada del alumno:** pantalla inicial con código de clase + nombre + PIN de 4 números (lo elige la primera vez), o **jugar como invitado** (todos los temas, sin guardar). Etiqueta arriba a la derecha con el alumno y botón para salir.
- **Panel del profesor** en `/profesor`: cuenta con correo y contraseña, clases con código generado (`HIST-XXXX`), temas avanzados por clase, resultados por alumno, reiniciar PIN, borrar alumnos, estadísticas por tema, preguntas más falladas, exportar a Excel (CSV) y editor de preguntas (añadir, editar y desactivar).
- **API** en `server/` (`/api/student/*`, `/api/teacher/*`): contraseñas y PIN con scrypt, sesiones en cookies firmadas y límite de intentos de inicio de sesión.
- Script `npm run api` para el servidor en local (lee `.env`); Vite reenvía `/api` al puerto 3001.

### Cambiado
- El juego se crea después de la pantalla de entrada.
- El aviso al llegar a un piso anuncia las hojas nuevas de la Crónica; la semilla solo se muestra en modo depuración.
- El Dockerfile copia el servidor y `profesor.html`, e instala solo las dependencias de producción (`pg`) en la imagen final.
- Tests del generador actualizados a la alternancia de salas; 7 tests nuevos (banco, generador y sala de preguntas).

---

## [0.4.1] — alpha 0.4.1 — 2026-12-05

### Eliminado
- **Tecla `K` de créditos:** ya no abre el panel de créditos y se quitó de la barra de ayuda y del README. Los créditos del arte LPC siguen en el botón **Créditos** de la pantalla de victoria y en `public/lpc/CREDITS.txt`, porque la licencia OGA-BY pide dar crédito a sus autores.

---

## [0.4.0] — alpha 0.4 — 2026-12-05

Cambios medianos de `mejoras/mejoras2.md` (segunda de tres entregas).

### Añadido
- **Espada LPC en la mano:** la espada ya no flota. Es la espada armada (*arming sword*) del generador LPC, que sigue la mano en cada frame y dirección, y en el tajo hace su propio arco. Su metal depende de la rareza: **bronce** (Común), **acero** (Rara) y **oro** (Épica).
- **Escudo visible:** el escudo equipado se ve en el brazo del caballero y desaparece al quitarlo. Es un escudo *heater* de madera con ribete de **hierro** (Común), o con ribete de **acero** (Raro) u **oro** (Épico) y pintura roja.
- **Tutorial del Piso I:** en la primera sala del Piso I aparecen flechas en el suelo que llevan a la puerta del camino más corto hacia el Guardián, con un cartel explicativo. Solo salen la primera vez y desaparecen al salir de la sala.
- **Modo depuración (`?debug=1`):** nuevo `src/game/debugMode.ts`.

### Cambiado
- **Teclas solo para pruebas:** `V` (niebla), `G` y el botón **Semilla [G]** (generador), `N` (nueva run), `T` (tipo de acertijo), `F7` (+XP) y `F8` (forzar sello) solo funcionan con `?debug=1`. Para los alumnos desaparecen de la barra de ayuda, de la leyenda del mapa y de los carteles de las salas.
- **Sprites del jugador a 128×128:** todas las hojas LPC (caballero, 3 espadas y 3 escudos, cada una con capa trasera y delantera) usan frames de 128×128 con las mismas filas. Así se apilan copiando el frame del caballero. `tools/lpc/compose-knight.mjs` ahora genera las 13 hojas y sus créditos.
- Créditos (`K`) y `CREDITS.txt` incluyen la espada y el escudo (OGA-BY 3.0).
- README: nueva sección de modo depuración y de las hojas LPC.

### Eliminado
- La espada pixel que flotaba junto al caballero (`heldSwordSprite`).

---

## [0.3.1] — alpha 0.3.1 — 2026-12-05

Correcciones pequeñas de `mejoras/mejoras2.md` (primera de tres entregas).

### Corregido
- **Cofre de recompensa sobre pinchos:** el cofre de las salas de combate aparecía siempre en el centro, aunque ahí hubiera pinchos, una roca o un arbusto. Ahora busca la celda libre más cercana: primero a la derecha, luego a la izquierda, y si toda la fila está ocupada, en la de arriba o abajo. Nunca usa el borde de la sala. Abrirlo con `E` funciona en su nueva posición.
- **Tajo de Onda:** ya no se detiene en el primer enemigo. Siempre los atraviesa a todos, recorre todo su alcance y al final se desvanece.

### Cambiado
- **Muro agrietado de la Sala Secreta:** solo se derriba con una **bomba** (`2`). La espada y la tecla `E` ya no lo abren; con `E` aparece un aviso de que una bomba podría derribarlo.
- **Tajo de Onda Tier III:** como la onda ya atraviesa siempre, el Tier III queda solo en destruir los proyectiles enemigos de su recorrido. Se actualizaron los textos de la habilidad.
- README: controles y Sala Secreta explican que el muro se abre con bomba.

### Añadido
- `src/rules/chestPlacement.ts` (`findChestTile`) y su prueba `chestPlacement.test.ts` (47 pruebas en total).
- Las reglas de versión del CHANGELOG: error pequeño → 0.X.Y+1; cambio mediano o grande → 0.X+1.0.

---

## [0.3.0] — alpha 0.3 — 2026-12-04

El jugador pasa a usar un sprite del Liberated Pixel Cup (LPC), generado con capas del Universal LPC Spritesheet Character Generator.

### Añadido
- **Caballero LPC en 4 direcciones:** armadura de placas, casco armet y capa roja.
  - Animaciones: quieto, caminar (9 frames) y tajo de espada (6 frames).
  - Mira hacia el cursor (o hacia donde camina, si no hay ratón).
- **Pantalla de créditos (`K`):** lista autores, licencias y enlaces del arte LPC. También hay un botón en la pantalla de victoria.
- `public/lpc/`: sheet (`knight.png`), metadatos y créditos (`knight.json`) y créditos en texto (`CREDITS.txt`).
- `tools/lpc/compose-knight.mjs`: script que compone el sheet desde el repo LPC, recolorea la capa y extrae los créditos. Se ejecuta con `pngjs` (nueva dependencia de desarrollo).
- Prueba `lpcDirection.test.ts` para elegir la dirección del sprite según el ángulo.

### Cambiado
- El jugador ya no usa la textura generada `player_knight` ni el volteo horizontal: cada dirección tiene su fila en el sheet.
- Las estelas del dash y del Embiste copian el frame actual del caballero.
- Al apuntar hacia arriba, la espada se dibuja detrás del caballero.
- La barra de ayuda y el README incluyen la tecla `K`.

### Licencias
- El arte LPC se usa bajo **OGA-BY 3.0**. Cada pieza también admite CC-BY-SA 3.0 y GPL 3.0. Hay que mantener los créditos visibles al distribuir el juego.

### Corregido (despliegue)
- En Railway la página quedaba en negro: el `Dockerfile` no copiaba `public/` y `knight.png` daba 404. Ahora se copia antes del build.
- Los archivos LPC pasan de `public/assets/lpc/` a `public/lpc/`. El servidor marca `/assets/` como caché permanente (`immutable`), algo pensado solo para los archivos con hash de Vite.

---

## [0.2.0] — alpha 0.2 — 2026-12-04

Mejoras v0.6: el prototipo pasa a ser un ARPG con progresión. Las fuentes de diseño son `mejoras/mejoras.md`, `mejoras/Plan_de_Implementacion_v0.6.md` y `mejoras/habilidades.md`.

### Añadido

**Estructura de la run**
- **Campamento entre pisos:** aparece al iniciar la run y después de cada jefe. Tiene tienda, forja, fogata y portal al siguiente piso.
- **Piso IV — Templo del Amaru**, con el jefe final **Amaru, Devorador de Eras**:
  - Tiene 5 sellos (≈83/66/50/33/16% de vida), y cada sello tiene su propio patrón de ataque.
  - Patrones: marcas de impacto, barrido de cuadrantes, embestidas con estela, espiral y frenesí.
  - Cada sello abre un minijuego: tótems booleanos, secuencia en cuadrantes, orbes y pilares, polaridad binaria, y piedra sagrada (agarrar con E y lanzar).
  - Mientras dura un minijuego hay zonas de peligro en el suelo que siguen presionando al jugador.
  - Al vencerlo aparece una **pantalla de victoria** con las estadísticas de la run.
- El generador de mapas (G) permite elegir el Piso IV.

**Progresión**
- **Niveles y XP:**
  - Hay barra de XP en el HUD.
  - La curva está calibrada para llegar al nivel 9 al final del Piso III y al nivel 10 a mitad del Piso IV.
  - Los niveles sin habilidad dan +3% a los stats base.
- **Maná (máximo 100):**
  - +4 por golpe de espada (escala con el % del Códice).
  - +2 por segundo fuera de combate.
  - Orbes de maná que sueltan los enemigos.

**Habilidades**
- **4 habilidades con teclas fijas:**

  | Tecla | Habilidad | Costo | Qué hace |
  | :--- | :--- | :--- | :--- |
  | `Q` | Embiste Lineal | 20 de maná | Avance recto con estocada y empuje |
  | `R` | Sierra Remota | 25 de maná | El arma gira en el punto de impacto y vuelve; mientras tanto no hay ataque básico |
  | `F` | Tajo de Onda Cargada | 30+ de maná | Mantén la tecla para cargar; suelta una onda que viaja lejos |
  | `X` | Juicio | Barra llena | Atrae enemigos, aplica cortes y detona con bonus de ejecución; eres inmune mientras dura |

- **Pantalla de elección de habilidades:** en el nivel 3 eliges 1 de 3, en el nivel 5 eliges 1 de 2, en el nivel 8 recibes la última y en el nivel 10 recibes Juicio.
- **Afinidad con el Códice:**
  - Cada habilidad está ligada a una sección: Chavín, Paracas, Mochica o Inca.
  - Cada hoja de esa sección da +3% de daño.
  - Con 2 hojas se llega a Tier II y con 4 hojas a Tier III.

**Códice**
- **Códice coleccionable:**
  - Empieza vacío y cada cofre da una hoja.
  - Las hojas que faltan se ven como huecos en el libro.
  - Hay seguimiento de lectura de cada hoja.
- **Hojas clave (Guía del Guardián):**
  - Se garantizan en un cofre alcanzable antes de su acertijo.
  - Si falta una, el Pilar avisa y marca con ★ en el minimapa la sala donde está.

**Equipo y economía**
- **Equipo:**
  - Espadas, armaduras y escudos en rareza Común o Rara (con regla tipo Ornn).
  - Una pieza maestra por tipo, que solo se obtiene en la forja.
  - Inventario con la tecla `I`.
- **Escudo con clic derecho (mantener):**
  - Bloquea en un arco de unos 100° hacia el cursor y mueve al jugador a ×0.55.
  - El bloqueo perfecto aturde (pieza maestra *Guardia de Descarga*).
- **Economía:**
  - El juego tiene oro.
  - **Tienda:** poción (cura 40, tecla `1`) y bomba (daño en área que rompe muros agrietados, tecla `2`).
  - **Forja:** un recurso de acertijo más oro dan una pieza maestra.
- **Cofres de recompensa:** algunas salas de combate dan un cofre al limpiarlas.

**Enemigos**
- **Lobo:** va en manada de 3, con un solo lobo embistiendo a la vez. Ciclo: acecha, avisa con un telegrafiado, embiste y se recupera.
- **Cuervo:** se mantiene lejos, dispara una ráfaga de 3 proyectiles y luego descansa, momento en que es vulnerable.

**HUD, contenido y herramientas**
- **HUD ampliado:**
  - Barras de maná y XP.
  - Casillas Q/R/F/X con enfriamiento y tier.
  - Oro y consumibles.
  - Marcas de umbral del jefe.
- **Texturas y sonidos procedurales nuevos:** lobo, cuervo, Amaru, campamento, cofres, orbes, habilidades y escudo.
- **Telemetría en memoria:** se consulta desde la consola con `window.telemetry`.
- **Atajos de depuración:** `F7` da +150 de XP y `F8` fuerza el siguiente sello del jefe.
- **Pruebas nuevas** en `progression.test.ts` y `enemiesAndBoss.test.ts`. Ahora pasan 40 de 40.

### Cambiado
- Todos los stats del jugador salen de un **pipeline único**, `computePlayerStats(run)`: base → nivel → equipo → afinidad.
- Todos los números de balance están en `src/data/balanceConfig.ts`.
- **Reglas del jefe:**
  - `bossRules` ahora admite cualquier número de umbrales.
  - Los 3 jefes anteriores siguen igual.
- **Recompensa de los acertijos:**
  - Antes daban una mejora plana.
  - Ahora dan un recurso de forja con calidad según los errores: 0 → Épico, 1 → Raro, 2+ → Común.
- El Códice (`codexModal.ts`) se reescribió como un libro dinámico de hojas, con índice y progreso por sección.
- Al bajar de piso por la trampilla se pasa por el campamento y se recuperan 25 de vida.
- Los arbustos solo generan *criaturillas* (melee y ranged).
- La versión del proyecto pasa de `0.1.0` a `0.2.0`.

### Corregido
- Un panel recién cerrado ya no se vuelve a abrir solo (antes quedaban pulsaciones de teclas pendientes).

---

## [0.1.0] — README — 2026-12-03

### Cambiado
- El proyecto se renombra a **Guardianes Del Conocimiento II** en el README.
- Se simplificó la lista de controles del README. Se quitaron `V`, `G`, `N` y `T` de la lista, aunque esas teclas siguen funcionando en el juego.

---

## [0.1.0] — Despliegue en Railway — 2026-12-03

### Añadido
- `Dockerfile` de dos etapas (build con Vite y runtime con Node 22 alpine).
- Servidor estático `server.mjs` para servir `dist/`.

### Cambiado
- Se sacaron `node_modules` del control de versiones y se ajustó `vite.config.ts` para el despliegue.

---

## [0.1.0] — alpha 0.1 — 2026-12-03

Primera versión jugable del prototipo.

### Añadido

**Mazmorras**
- **Generador procedural de mazmorras al estilo *Binding of Isaac*:**
  - Construye un árbol con expansión BFS y regla anti-bloques 2x2.
  - Es determinista por semilla.
  - Tiene 3 tamaños de mapa.
- **Salas especiales:**
  - Jefe en el callejón sin salida más lejano.
  - Cámaras del tesoro.
  - 3 salas de acertijo (SECUENCIAL, BOOLEANO, PARES).
  - Santuario.
  - Sala secreta tras un muro agrietado.
- **10 moldes de combate** con simetría procedural, arbustos que generan enemigos (máximo 3 por arbusto) y refuerzos que escalan.

**Combate y jefes**
- **Combate al estilo *Hades*:** combo de espada de 3 golpes con avance y empuje, más dash con invulnerabilidad.
- **Enemigos:** cuerpo a cuerpo (melee) y a distancia (ranged).
- **3 pisos con su jefe:** Guardián del Cráneo, Arconte del Eclipse y Emperador de Obsidiana.
  - Cada jefe tiene 3 bloqueos de escudo, en 75%, 50% y 25% de vida.
  - Cada bloqueo abre un minijuego de zonas y orbes.

**Códice e interfaz**
- **El Gran Códice:** libro de 14 páginas sobre las culturas andinas y los sellos arcanos.
- **Interfaz:**
  - Minimapa con niebla de guerra y mapa completo (`M`).
  - Modo inspector (`V`).
  - Panel del generador (`G`).
  - Nueva run al instante (`N`).

**Técnico**
- Arte pixel y sonido generados por código, sin assets externos.
- Pruebas con Vitest: topología del mapa en 25 semillas, determinismo, arbustos, acertijos y reglas del jefe.
