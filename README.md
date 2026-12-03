# Prototipo Cenital — Generador Procedural Estilo Isaac + Combate Hades + Códice

Copia independiente de `prototipo-isaac-hades` ampliada con un **Generador Procedural de Mazmorras, Salas Especiales y Jefes estilo *The Binding of Isaac***.

## Cómo jugar / ejecutar

```bash
cd prototipo-isaac-hades-procedural
npm install
npm run dev
```

Abre la URL local de Vite (por defecto `http://localhost:5176`).

## Controles

- **`W A S D` / Flechas**: Movimiento cenital en 8 direcciones (estilo *Binding of Isaac*).
- **Clic Izquierdo / `J`**: Combo de **Espada** en arco con avance y empuje (estilo *Hades*) — también derriba **muros agrietados** hacia la Sala Secreta.
- **`ESPACIO` / `SHIFT`**: **Dash** con *i-frames* (atraviesa proyectiles y trampas sin daño).
- **`E`**: Interactuar (abrir cofres, consultar Códice, acertijos, Santuario, muro secreto y **Trampilla al siguiente piso**).
- **`TAB` / `C`**: Abrir / cerrar **El Gran Códice**.
- **`M`**: Abrir / cerrar **Mapa Completo del Piso** con leyenda y distancia al Jefe.
- **`V`**: Alternar **Modo Inspector** (revelar/ocultar niebla de guerra y Sala Secreta en el minimapa).
- **`G`**: Abrir **Panel del Generador Isaac** (elegir Semilla tipo `ABCD-1234`, Piso I/II/III y Tamaño Compacto/Estándar/XL).
- **`N`**: Generar nueva run con semilla aleatoria al instante.
- **`T`** *(dentro de sala de acertijo)*: Alternar variante (`SECUENCIAL`, `BOOLEANO`, `PARES`).

## Qué genera el algoritmo estilo *Binding of Isaac*

1. **Árbol BFS con Regla Anti-Bloques `2x2`**:
   - Expansión desde la sala central (`🏠`) rechazando celdas con 2 o más vecinos ocupados, creando pasillos ramificados y callejones sin salida (*End Rooms*).
2. **Especialización de Callejones sin Salida (*End Rooms*)**:
   - **Jefe (`💀`)**: siempre en el callejón sin salida **más lejano** al Inicio (`distancia >= 3`, estrictamente **1 sola puerta** con dintel de calavera).
   - **Cámaras del Tesoro (`🎁`)**: callejones con puertas doradas e interiores procedurales.
   - **Salas de Acertijo (`?`)**: 3 salas cubriendo `SECUENCIAL`, `BOOLEANO` y `PARES` con puertas arcanas azules.
   - **Santuario de Restauración (`✦`)**: cámara de descanso para curar vida y templar la espada antes del Jefe.
   - **Sala Secreta (`🕯️`)**: oculta en un hueco cóncavo rodeado por 2 a 4 salas (nunca pegada al Jefe), accesible golpeando el **muro agrietado** con la espada o `[E]`.
3. **Progresión Multi-Piso + 3 Jefes + Arenas Procedurales**:
   - **Piso I (Catacumbas de Chavín)**: *Guardián del Cráneo*.
   - **Piso II (Cripta Lunar Mochica)**: *Arconte del Eclipse* (ráfagas en espiral).
   - **Piso III+ (Santuario de Obsidiana)**: *Emperador de Obsidiana* (doble dash + anillos densos).
   - **4 Arenas Procedurales de Jefe** (pilares que bloquean balas, brasas y antorchas sin obstruir las zonas `I..IV` de los minijuegos) + **Trampilla** para descender al siguiente piso conservando tus mejoras.
4. **10 Moldes de Combate con Simetría Procedural y Escalado**:
   - Reflexiones horizontales/verticales por semilla, despeje garantizado frente a las 4 puertas, arbustos spawners (límite 3 enemigos) y refuerzos según piso y distancia al Inicio.
