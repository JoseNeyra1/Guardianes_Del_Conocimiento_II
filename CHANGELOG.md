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
