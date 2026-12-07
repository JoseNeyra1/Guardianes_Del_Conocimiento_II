# Guardianes Del Conocimiento II

## Cómo jugar / ejecutar

```bash
cd prototipo-isaac-hades-procedural
npm install
npm run dev
```

Abre la URL local de Vite (por defecto `http://localhost:5176`).

### Con base de datos (alumnos y panel del profesor)

Para entrar con clase y usar el panel del profesor en local hace falta el archivo `.env` (no se sube a Git) con:

```
DATABASE_URL=postgresql://...      # la URL pública de Postgres en Railway (DATABASE_PUBLIC_URL)
SESSION_SECRET=...                 # texto largo al azar
```

Luego, en dos terminales:

```bash
npm run api   # servidor + API en http://localhost:3001 (crea las tablas al arrancar)
npm run dev   # juego en http://localhost:5176 (Vite reenvía /api al 3001)
```

El panel del profesor está en `http://localhost:5176/profesor.html` (en Railway: `/profesor`). Sin `npm run api` el juego funciona igual, pero solo como invitado.

En Railway, el servicio del juego necesita las variables `DATABASE_URL` (referencia a `${{Postgres.DATABASE_URL}}`) y `SESSION_SECRET`.

## Modo clase (v0.5.0)

- **Alumnos**: al abrir el juego escriben el **código de clase** (por ejemplo `HIST-4K7P`), su **nombre** y un **PIN de 4 números** que eligen la primera vez. También pueden **jugar como invitado** (todos los temas, sin guardar resultados).
- **Crónica del Perú**: al llegar a cada piso se ganan 2 hojas con temas del curso (los 78 temas del temario, en `src/data/history/`). Se leen en el Códice (`TAB`), sección «Crónica del Perú».
- **Salas de preguntas**: desde la v0.8.1 ya no aparecen; las 3 salas de acertijo de cada piso vuelven a ser de pilares, placas y antorchas. El código de las preguntas (`QuizRoomSystem`, `quizPanel`) sigue en el proyecto, sin usarse.
- **Generador de variantes**: además de las preguntas del banco, crea preguntas de «¿en qué año…?» y de ordenar hechos con las fechas de cada tema, distintas en cada partida.
- **Panel del profesor** (`/profesor`): cuenta con correo y contraseña; crear clases (genera el código); marcar los temas ya avanzados; resultados por alumno (aciertos, partidas, piso máximo, última conexión), reiniciar PIN, estadísticas por tema, preguntas más falladas, exportar a Excel (CSV) y editar, añadir o desactivar preguntas.

## Controles

- **`W A S D` / Flechas**: Movimiento cenital en 8 direcciones (estilo *Binding of Isaac*).
- **Clic Izquierdo / `J`**: Combo de **Espada** en arco con avance y empuje (estilo *Hades*).
- **`ESPACIO` / `SHIFT`**: **Dash** con *i-frames* (atraviesa proyectiles y trampas sin daño).
- **`E`**: Interactuar (abrir cofres, consultar Códice, acertijos, Santuario, muro secreto y **Trampilla al siguiente piso**).
- **`TAB` / `C`**: Abrir / cerrar **El Gran Códice**.
- **`M`**: Abrir / cerrar **Mapa Completo del Piso** con leyenda y distancia al Jefe.

### Modo depuración (`?debug=1`)

Abre el juego con `?debug=1` al final de la URL (por ejemplo `http://localhost:5176/?debug=1`) para activar las herramientas de prueba. Los alumnos no las ven:

- **`V`**: Alternar **Modo Inspector** (revelar/ocultar niebla de guerra y Sala Secreta en el minimapa).
- **`G`** y botón **Semilla [G]**: **Panel del Generador** (semilla `ABCD-1234`, piso y tamaño).
- **`N`**: Nueva run con semilla aleatoria.
- **`T`** *(en sala de acertijo)*: cambiar el tipo de acertijo (`SECUENCIAL`, `BOOLEANO`, `PARES`).
- **`F7`**: +150 de XP. **`F8`**: en la sala del jefe, fuerza el siguiente sello o resuelve el minijuego activo.
- **Panel `⚙ DEBUG`** (arriba a la izquierda, clic para abrirlo): interruptores de **vida infinita** y **maná infinito**, y botones para **matar enemigos** (en el jefe fuerza el siguiente sello), **abrir puertas** y **siguiente piso**.

## Sprites del jugador (LPC)

El caballero, la espada y el escudo usan arte del [Liberated Pixel Cup](https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator) bajo OGA-BY 3.0. Hay que dar crédito a sus autores: los créditos están en `public/lpc/CREDITS.txt` y en el botón **Créditos** de la pantalla de victoria.

Todas las hojas tienen frames de 128×128 y las mismas filas, así que en el juego se apilan copiando el frame del caballero:

- `knight.png`: el caballero.
- `sword_<bronze|steel|gold>_<bg|fg>.png`: espada común, rara o épica, detrás (`bg`) o delante (`fg`) del cuerpo.
- `shield_<comun|raro|epico>_<bg|fg>.png`: escudo de madera con ribete de hierro, acero u oro (los raros y épicos con pintura roja).

Para regenerarlas cambia las capas en `tools/lpc/compose-knight.mjs` y ejecuta:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator.git ../lpc
git -C ../lpc sparse-checkout set --no-cone sheet_definitions palette_definitions spritesheets/body/bodies/male spritesheets/head/heads/human/male spritesheets/torso/armour/plate/male spritesheets/arms/armour/plate/male spritesheets/legs/armour/plate/male spritesheets/feet/armour/plate/male spritesheets/hat/helmet/armet/adult spritesheets/cape/solid spritesheets/weapon/sword/arming spritesheets/shield/heater/original/wood spritesheets/shield/heater/original/trim spritesheets/shield/heater/original/paint
node tools/lpc/compose-knight.mjs ../lpc
```

## Qué genera el algoritmo estilo *Binding of Isaac*

1. **Árbol BFS con Regla Anti-Bloques `2x2`**:
   - Expansión desde la sala central (`🏠`) rechazando celdas con 2 o más vecinos ocupados, creando pasillos ramificados y callejones sin salida (*End Rooms*).
2. **Especialización de Callejones sin Salida (*End Rooms*)**:
   - **Jefe (`💀`)**: siempre en el callejón sin salida **más lejano** al Inicio (`distancia >= 3`, estrictamente **1 sola puerta** con dintel de calavera).
   - **Cámaras del Tesoro (`🎁`)**: callejones con puertas doradas e interiores procedurales.
   - **Salas de Acertijo (`?`)**: 3 salas cubriendo `SECUENCIAL`, `BOOLEANO` y `PARES` con puertas arcanas azules.
   - **Santuario de Restauración (`✦`)**: cámara de descanso para curar vida y templar la espada antes del Jefe.
   - **Sala Secreta (`🕯️`)**: oculta en un hueco cóncavo rodeado por 2 a 4 salas (nunca pegada al Jefe), accesible solo derribando el **muro agrietado** con una **bomba** (`2`).
3. **Progresión Multi-Piso + 3 Jefes + Arenas Procedurales**:
   - **Piso I (Catacumbas de Chavín)**: *Guardián del Cráneo*.
   - **Piso II (Cripta Lunar Mochica)**: *Arconte del Eclipse* (ráfagas en espiral).
   - **Piso III+ (Santuario de Obsidiana)**: *Emperador de Obsidiana* (doble dash + anillos densos).
   - **4 Arenas Procedurales de Jefe** (pilares que bloquean balas, brasas y antorchas sin obstruir las zonas `I..IV` de los minijuegos) + **Trampilla** para descender al siguiente piso conservando tus mejoras.
4. **10 Moldes de Combate con Simetría Procedural y Escalado**:
   - Reflexiones horizontales/verticales por semilla, despeje garantizado frente a las 4 puertas, arbustos spawners (límite 3 enemigos) y refuerzos según piso y distancia al Inicio.
5. **Salas XL (v0.8.5)**:
   - Cerca de 1 de cada 20 salas es grande: **2×1** (horizontal o vertical), **L de 3** o **2×2**. Solo salas de combate que no sean callejón.
   - Cada celda trae su propio molde; la cámara sigue al jugador y el minimapa dibuja la sala completa. Las puertas están en la celda original de la sala.
   - Semilla de ejemplo con las 3 formas cerca del inicio: `ISAAC1861` (Piso 1).

## Novedades v0.6 — ARPG con progresión

La run completa es: **Campamento → Piso I → Campamento → Piso II → Campamento → Piso III → Campamento → Piso IV (jefe final)**. El progreso dura solo la run: se reinicia al recargar la página (o con `N` en modo depuración).

### Controles nuevos

- **`Q` / `R` / `F` / `X`**: estas habilidades cuestan maná (máximo 100):
  - **`Q` Embiste Lineal** (20 de maná).
  - **`R` Sierra Remota** (25 de maná).
  - **`F` Tajo de Onda Cargada**: mantén la tecla para cargar (30 de maná o más).
  - **`X` Juicio**: necesita la barra de maná llena.
- **Clic derecho (mantener)**: escudo. Bloquea en un arco hacia el cursor y te mueve más lento. Si bloqueas justo a tiempo, es un bloqueo perfecto.
- **`1`**: poción. **`2`**: bomba (daño en área; también rompe muros agrietados).
- **`I`**: inventario y equipo.
- Las teclas de depuración (`F7`, `F8` y otras) solo funcionan con `?debug=1` (ver arriba).

### Sistemas

- **Niveles y XP**:
  - En el nivel 3 eliges 1 de 3 habilidades. En el nivel 5 eliges 1 de 2. En el nivel 8 recibes la última. En el nivel 10 recibes **Juicio**.
  - Los demás niveles dan +3% a los stats base.
  - La curva está pensada para llegar al nivel 9 al terminar el Piso III.
- **Maná**:
  - +4 por cada golpe de espada (escala con el % del Códice).
  - +2 por segundo fuera de combate.
  - Orbes que sueltan los enemigos.
- **Códice coleccionable**:
  - Empieza vacío. Los cofres dan hojas.
  - Las *hojas clave* (Guía del Guardián) están garantizadas antes de cada acertijo. Si te falta una, el Pilar te avisa y marca con ★ en el minimapa la sala donde está.
  - Las hojas culturales dan **afinidad**: +3% de daño por hoja, Tier II con 2 hojas y Tier III con 4.
- **Equipo**:
  - Espadas, armaduras y escudos en rareza Común o Rara.
  - Una pieza maestra por tipo, que solo se obtiene en la forja.
- **Campamento**:
  - Tienda (pociones y bombas).
  - Forja (recurso de acertijo + oro → pieza maestra; la calidad depende de tus errores).
  - Portal al siguiente piso.
- **Enemigos nuevos**:
  - **Lobo**: va en manada de 3; acecha, avisa con un telegrafiado, embiste y luego se recupera.
  - **Cuervo**: dispara una ráfaga de 3 proyectiles y después descansa, momento en que es vulnerable.
- **Jefe final — Amaru, Devorador de Eras (Piso IV)**: tiene 5 sellos, cada uno con su patrón de ataque y su minijuego:
  1. Tótems booleanos.
  2. Secuencia en cuadrantes.
  3. Orbes y pilares.
  4. Polaridad binaria.
  5. Piedra sagrada.
- **Telemetría**: está en memoria. Usa `window.telemetry` en la consola para ver los eventos de la run.

### Pruebas

```bash
npm test        # vitest: reglas, progresión, enemigos y jefes
npm run build   # tsc + vite build
```
