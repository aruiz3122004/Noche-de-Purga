# Noche de Purga — Supervivencia 2D

> **Juego web multijugador cooperativo (2–4 jugadores) y solitario de supervivencia y terror 2D**, con servidor autoritativo en **Bun (`Bun.serve` WebSockets)**, clientes ligeros (*Thin Clients*), físicas realistas, sigilo, barricadas sincronizadas, cámaras CCTV, 3 mapas jugables, jefes especiales, banda sonora procedural tenebrosa y soporte multiplataforma (**PC, Gamepad y Móvil en modo horizontal multitouch**), construido con **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS 4**, **Canvas 2D** y **Web Audio API**.

---

## Índice

- [1. Objetivo del proyecto](#1-objetivo-del-proyecto)
- [2. ¿En qué consiste?](#2-en-qué-consiste)
- [3. Buscador rápido (Palabras clave)](#3-buscador-rápido-palabras-clave)
- [4. Stack tecnológico](#4-stack-tecnológico)
- [5. Mapa de arquitectura](#5-mapa-de-arquitectura)
- [6. Mapa de carpetas](#6-mapa-de-carpetas)
- [7. Cómo arrancar](#7-cómo-arrancar)
- [8. Referencia rápida (Acordeones)](#8-referencia-rápida-acordeones)
- [9. Deuda técnica y mejoras](#9-deuda-técnica-y-mejoras)

---

## 1. Objetivo del proyecto

Construir una experiencia completa de **supervivencia y terror 2D en navegador** —tanto en solitario como en salas cooperativas online de 2 a 4 jugadores— con máximo rendimiento y una única base de código TypeScript:

1. **Arquitectura 100% TypeScript con Servidor Autoritativo (`Bun`):** una sola simulación oficial en [`server-ts/`](server-ts/index.ts) que reutiliza exactamente los mismos módulos de mapas, físicas, IA y jefes del cliente, evitando duplicación en dos lenguajes y eliminando desincronizaciones.
2. **Cliente ligero (*Thin Client*) y gráficos nítidos en móvil:** en modo online, los navegadores (PC y celular) no ejecutan IA, pathfinding A* ni súper jefes localmente; solo envían su estado e inputs y renderizan el snapshot autoritativo a 60 FPS con interpolación, liberando CPU para subir la nitidez móvil (`dpr` hasta `1.25×`).
3. **Experiencia multiplataforma fluida:** soporte completo para **teclado/ratón**, **controles/gamepad** (Xbox, PlayStation, Switch Pro) y **móviles en modo horizontal obligatorio** con joystick DOM sin re-renders de React y botones multitouch simultáneos.

---

## 2. ¿En qué consiste?

El juego combina exploración, sigilo, gestión de recursos y combate en mapas amplios (`10000 × 7500 px`) bajo un ciclo progresivo de **atardecer → noche → madrugada → amanecer**:

- **Multijugador Cooperativo Online (2 a 4 jugadores):**
  - Salas por código de 4 caracteres con mínimo de 2 jugadores para iniciar (`Se necesitan mínimo 2 jugadores para empezar la partida`), migración automática de anfitrión y notificación en texto blanco sin fondo (`"{NOMBRE} ha abandonado la sala"`).
  - **Estado del mundo 100% sincronizado en el servidor:** barricadas en puertas (`door_barricade`), interruptores eléctricos (`breaker_toggle`), loot compartido sin duplicados (`pickup_taken`), puzzles, hechizos y muerte de enemigos.
  - **IA y Súper Jefes multi-objetivo:** el servidor agrupa a los asesinos y orienta a **El Chamán, El Gigante y La Camioneta** hacia el jugador vivo más cercano entre todos los integrantes de la sala, aplicando daño y maldiciones autoritativamente (`player_damaged`).
  - **Escalado de dificultad cooperativo (`coopBalance.ts`):** aumenta vida, velocidad y presión de jefes/apagones según sean 2 (`+25%`), 3 (`+50%`) o 4 (`+75%`) jugadores.
- **3 Mapas jugables con identidad propia:**
  - **Vecindario:** barrio oscuro con casas de 2 pisos, refugios, cortes de energía por sector (`NW/NE/SW/SE`), cámaras CCTV, **El Gigante** (visión ampliada a `480 px`, audición de disparos y persecución predictiva) y escape reparando el **Auto de Escape**.
  - **La Selva:** entorno boscoso con cabañas, río oriental animado, sectarios, animales salvajes, **El Chamán** (maldiciones y subida a `P2`) y escape en el **Bote del Río**.
  - **La Factoría:** complejo industrial con planta eléctrica, estacionamiento con **autos conducibles** (`520 px/s`), ductos de ventilación, **El Loco de la Camioneta** y escape por la **Puerta de Entrada**.
- **Físicas y combate realista:**
  - Armas cuerpo a cuerpo (**Bate, Hacha, Machete**) con verificación física de paredes y barricadas (`hasUnobstructedMeleePath`) para impedir golpes a través de muros.
  - Aislamiento estricto en **ductos de ventilación** (no se puede atacar estando dentro del ducto) y tope realista de velocidad a pie de enemigos (`265 px/s`) frente a vehículos (`520 px/s`).
- **Audio procedural sin copyright (`Web Audio API`):**
  - Banda sonora tenebrosa original generada en tiempo real (*Re frigio / menor armónica*, notas desafinadas con eco cavernoso, swells disonantes y golpes graves) adaptada a la cercanía de los enemigos.

---

## 3. Buscador rápido (Palabras clave)

> Usa `Ctrl + F` en GitHub o tu editor con cualquiera de los términos clave de la tabla para saltar directamente al componente correspondiente:

| Palabra clave | Qué resuelve / dónde está | Sección / Archivo |
| :--- | :--- | :--- |
| `Bun.serve` / `/ws` | Servidor WebSocket nativo en Bun y punto de entrada HTTP | [`server-ts/index.ts`](server-ts/index.ts) |
| `AuthoritativeRoom` / `tick` | Simulación autoritativa 20 Hz, IA multi-jugador, barricadas y loot | [`server-ts/room.ts`](server-ts/room.ts) |
| `GameHub` | Registro de salas (códigos de 4 letras, máx. 4 jugadores) | [`server-ts/hub.ts`](server-ts/hub.ts) |
| `MultiplayerClient` | Cliente WebSocket (`ws`/`wss` vía proxy `/ws`) y eventos de mundo | [`src/multiplayer/client.ts`](src/multiplayer/client.ts) |
| `getCoopBalance` | Escalado de dificultad cooperativo para 1–4 jugadores | [`src/multiplayer/coopBalance.ts`](src/multiplayer/coopBalance.ts) |
| `MultiplayerLobbyModal` | Lobby de salas, código compartible, mínimo 2 jugadores y estado Listo | [`src/components/MultiplayerLobbyModal.tsx`](src/components/MultiplayerLobbyModal.tsx) |
| `PurgeGameEngine` / `applyServerWorldSnapshot` | Motor Canvas 2D, modo *Thin Client* coop, render de avatares y DPR móvil | [`src/game/engine.ts`](src/game/engine.ts) |
| `resolveEntityAgainstWorld` / `hasUnobstructedMeleePath` | Colisiones por piso, raycasting de luz y bloqueo de golpes en paredes | [`src/game/physics.ts`](src/game/physics.ts) |
| `updateSuperBoss` / `GIGANTE_VISION_RANGE` | Súper jefes (El Gigante mejorado, El Chamán, Camioneta) y sistemas | [`src/game/systems.ts`](src/game/systems.ts) |
| `updateKillers` / `effectiveChaseSpeed` | IA de asesinos, patrullaje A*, visión, audición y tope de velocidad | [`src/game/ai.ts`](src/game/ai.ts) |
| `HorrorAudio` / `tickSoundtrack` | Banda sonora tenebrosa procedural y SFX vía Web Audio API | [`src/game/audio.ts`](src/game/audio.ts) |
| `GameHud` / `bindMultiTouch` | HUD principal, joystick DOM sin re-renders, botones multitouch y CCTV | [`src/components/GameHud.tsx`](src/components/GameHud.tsx) |
| `LandscapeGuard` | Modo horizontal obligatorio en móviles + pantalla completa y auto-pausa | [`src/components/LandscapeGuard.tsx`](src/components/LandscapeGuard.tsx) |
| `logic.test.ts` | Suite de 38 pruebas unitarias de físicas, IA, jefes, mapas y reglas | [`src/game/logic.test.ts`](src/game/logic.test.ts) |

---

## 4. Stack tecnológico

<details open>
<summary><strong>Ver detalle completo del stack (Servidor Autoritativo, Frontend, Motor 2D, Audio y Testing)</strong></summary>

| Capa | Tecnología / Paquete | Versión / Uso |
| :--- | :--- | :--- |
| **Servidor y Runtime Único** | **Bun** (`Bun.serve` + WebSockets + gestor de paquetes) | `1.4.5` — Sirve `dist/` + `/ws` en un solo puerto (`:3000` prod) + simulación 20 Hz |
| **UI & Estado** | React, React DOM | `19.0.1` — Menús, Lobby coop, HUD táctil/PC, modales, inventario y minimapa |
| **Lenguaje** | TypeScript | `7.0.2` — Código compartido 100% entre servidor autoritativo y cliente |
| **Motor Gráfico** | HTML5 Canvas 2D (`desynchronized`) | Renderizado en capas, raycasting de luz y nitidez móvil (`dpr` hasta `1.25×`) |
| **Motor de Audio** | Web Audio API (`HorrorAudio`) | Banda sonora dark-ambient sin copyright + SFX procedurales (`playback` latency) |
| **Estilos & Íconos** | Tailwind CSS, `@tailwindcss/vite`, `lucide-react`, `motion` | `4.3.3` / `0.546.0` / `12.23.24` — HUD responsive y animaciones ligeras |
| **Empaquetado** | Vite, `@vitejs/plugin-react`, `esbuild` | `8.4+` / `6.1.1` / `0.28.0` — Compilación `dist/` (`bun run build`) y HMR en dev |
| **Tests & E2E** | `bun test` / `bun:test` / `node:test`, `playwright` | `1.4.5` — 38 pruebas unitarias + verificación E2E multijugador en 2 navegadores |
| **Acceso Remoto** | `cloudflared` (Cloudflare Quick Tunnel) + Web App Manifest | URL HTTPS pública con soporte WebSocket (`wss://`) para jugar desde celular |

</details>

---

## 5. Mapa de arquitectura

```mermaid
flowchart TB
    P1["Jugador 1 (PC / Móvil Horizontal)"]
    P2["Jugadores 2..4 (PC / Móvil vía Tunnel)"]

    subgraph BunSingle["Proceso Único Bun en Producción (:3000 — server-ts/)"]
        Static["Estáticos compilados (dist/index.html + assets/)"]
        WS["WebSocket Autoritativo (/ws)"]
        Hub["hub.ts (Salas 2–4P · Códigos 4 letras)"]
        Room["room.ts (Tick 20 Hz · Fuente única de verdad)"]
        SharedSim["Módulos compartidos (mapGen · physics · ai · systems · cycle · coopBalance)"]
    end

    subgraph Client["Navegador (Thin Client 60 FPS)"]
        ReactUI["React UI (TitleOverlay · MultiplayerLobbyModal · GameHud · LandscapeGuard)"]
        Engine["PurgeGameEngine (Canvas 2D · Audio · Interpolación)"]
        WSClient["MultiplayerClient (/ws)"]
    end

    Tunnel["Cloudflare Quick Tunnel (HTTPS + WSS → :3000)"]

    P1 --> Static
    P2 -->|HTTPS / WSS| Tunnel --> Static & WS
    Static --> Client
    ReactUI <--> Engine
    Engine <--> WSClient
    WSClient <-->|player_state, world_event ↔ world_snapshot, player_damaged| WS
    WS --> Hub --> Room --> SharedSim
```

---

## 6. Mapa de carpetas

```text
Noche-de-Purga/
├── Dockerfile                          # Imagen ligera oven/bun:1-alpine para producción
├── .dockerignore                       # Exclusiones para builds Docker limpios y rápidos
├── index.html                          # Punto de entrada HTML, fuentes y metadatos móviles
├── package.json                        # Scripts 100% Bun (prod, start, build, dev, server, test, lint, tunnel)
├── bun.lock                            # Lockfile único gestionado por Bun
├── vite.config.ts                      # Build de producción (dist/) y proxy /ws en desarrollo
├── tsconfig.json                       # Configuración estricta de TypeScript
├── public/
│   └── manifest.json                   # Web App Manifest (fullscreen + orientation: landscape)
├── server-ts/
│   ├── index.ts                        # Servidor único Bun.serve (:3000 prod dist/ + /ws, o :8080 dev)
│   ├── hub.ts                          # Creación/unión a salas por código (máx. 4 jugadores)
│   ├── room.ts                         # Simulación autoritativa 20 Hz, barricadas, loot y daño
│   └── bun.d.ts                        # Declaraciones de tipos ligeras para Bun.serve y Bun.file
└── src/
    ├── main.tsx                        # Montaje de React
    ├── App.tsx                         # Orquestación entre motor, Lobby coop y notificaciones
    ├── index.css                       # Tailwind CSS 4 y tipografías HUD
    ├── assets/images/                  # Mapas tácticos satelitales de los 3 escenarios
    ├── multiplayer/
    │   ├── client.ts                   # Cliente WebSocket tipado (autodetección ws/wss)
    │   ├── protocol.ts                 # Tipos de snapshots, eventos, daño y avatares remotos
    │   └── coopBalance.ts              # Escalado automático de dificultad para 2–4 jugadores
    ├── components/
    │   ├── MultiplayerLobbyModal.tsx   # Lobby coop (crear/unirse, mínimo 2 jugadores)
    │   ├── TitleOverlay.tsx            # Pantalla de título y configuración de partida
    │   ├── MapIntroCinematic.tsx       # Cinemática introductoria por mapa
    │   ├── GameHud.tsx                 # HUD principal, joystick DOM multitouch y panel CCTV
    │   ├── LandscapeGuard.tsx          # Guardia de modo horizontal obligatorio en móviles
    │   ├── InteractiveMinimap.tsx      # Mapa táctico interactivo con rutas y objetivos
    │   ├── InventoryWheel.tsx          # Rueda de inventario rápido
    │   ├── PuzzleModal.tsx             # Interfaz de los 5 puzzles interactivos
    │   ├── StatusModal.tsx             # Menú de pausa (con slider de sensibilidad) y fin de partida
    │   ├── GlobalConfigModal.tsx       # Remapeo de teclas, skins y editor de botín
    │   ├── WikiModal.tsx               # Instructivo / Wiki dentro del juego
    │   └── Keycap.tsx                  # Insignias visuales de teclas y botones de ratón
    └── game/
        ├── engine.ts                   # Motor Canvas 2D, modo Thin Client coop e iluminación
        ├── physics.ts                  # Colisiones, raycasting, props y verificación melee/muros
        ├── ai.ts                       # IA de asesinos, navegación A* y percepción
        ├── systems.ts                  # Conducción, ductos, súper jefes, compañeros y eventos
        ├── mapGen.ts                   # Generación determinista de los 3 mapas (10000×7500 px)
        ├── audio.ts                    # Sintetizador Web Audio (banda sonora tenebrosa + SFX)
        ├── config.ts                   # Configuración persistente, skins, sensibilidad y keybinds
        ├── cycle.ts                    # Ciclo atardecer/noche/madrugada/amanecer
        ├── puzzles.ts                  # Lógica de circuitos, keypad, cables, fusibles y frecuencia
        ├── gamepad.ts                  # Lectura de controles con deadzones y edge-triggers
        ├── lore.ts                     # Textos narrativos de introducción por mapa
        ├── types.ts                    # Tipos compartidos del motor y snapshots HUD
        └── logic.test.ts               # 38 pruebas unitarias del motor y reglas de juego
```

---

## 7. Cómo arrancar

### Requisitos previos

- **Bun** `1.4+` (único gestor de paquetes, compilador y runtime del juego + servidor).

### Modo Producción Unificado (Recomendado — 1 solo proceso en `:3000`)

Compila el juego y sirve tanto el frontend minificado (`dist/`) como el servidor autoritativo WebSocket (`/ws`) desde un único proceso Bun:

```powershell
# 1. Instalar dependencias (solo la primera vez)
bun install

# 2. Compilar y arrancar todo en el puerto 3000
bun run prod
```

Abre `http://localhost:3000` en tu navegador. Si ya compilaste antes, puedes iniciar directamente con `bun run start`.

### Jugar online desde celular u otros equipos (Cloudflare Tunnel)

Con `bun run start` (o `bun run prod`) corriendo en `:3000`, abre una segunda terminal y ejecuta:

```powershell
bun run tunnel
```

Comparte la URL `https://<subdominio>.trycloudflare.com` generada. El juego compilado y los WebSockets (`/ws`) viajan por el mismo túnel sin proxy adicional.

### Despliegue en Producción (Docker + Google Cloud VM + Subdominio Cloudflare)

El proyecto incluye [`Dockerfile`](Dockerfile) y [`.dockerignore`](.dockerignore) basados en `oven/bun:1-alpine` para desplegar frontend (`dist/`) + WebSockets (`/ws`) en un solo contenedor:

```bash
# Construir imagen y arrancar en el puerto 80 (ideal detrás de Cloudflare Proxy HTTPS)
docker build -t noche-de-purga .
docker run -d --name noche-de-purga --restart unless-stopped -p 80:3000 noche-de-purga
```

1. **Google Cloud (`e2-micro` Always Free):** crea una VM Ubuntu/Debian en `us-east1`, `us-central1` o `us-west1` (30 GB `pd-standard`), habilita tráfico HTTP (`80`) / HTTPS (`443`) y levanta el contenedor anterior.
2. **Subdominio en Cloudflare:** en **DNS** de tu dominio, agrega un registro `A` (`purga` → IP pública de la VM) con el proxy de Cloudflare activado (nube naranja) para obtener HTTPS y `wss://` automáticos en tu subdominio.

### Modo Desarrollo con HMR (Opcional)

<details>
<summary><strong>Ver arranque en desarrollo (Vite HMR en :3000 + Bun WS en :8080)</strong></summary>

```powershell
# Terminal 1 — Servidor WebSocket Bun en :8080
bun run server

# Terminal 2 — Vite Dev Server con recarga en caliente en :3000
bun run dev
```

</details>

### Comandos de verificación

<details>
<summary><strong>Ver comandos de tipos, tests unitarios y compilación</strong></summary>

```powershell
# Verificación estricta de tipos TypeScript (cliente + server-ts)
bun run lint

# Ejecutar las 38 pruebas unitarias de físicas, IA, mapas y combate
bun run test

# Verificar salud del servidor autoritativo Bun
Invoke-WebRequest http://127.0.0.1:3000/health

# Generar build de producción en dist/
bun run build
```

</details>

---

## 8. Referencia rápida (Acordeones)

<details>
<summary><strong>Controles (PC, Móvil Horizontal y Gamepad)</strong></summary>

| Acción | PC (Teclado / Ratón) | Móvil (Horizontal Multitouch) |
| :--- | :--- | :--- |
| **Moverse** | `W` `A` `S` `D` o Flechas | Joystick virtual izquierdo |
| **Correr** | `Shift` | Botón circular **Correr** (mantener simultáneo con joystick) |
| **Atacar / Disparar** | `Clic Izq` | Botón principal **Atacar** (multitouch en `pointerdown`) |
| **Acción / Barricar / Interactuar** | `Espacio` | Botón circular **Acción** |
| **Linterna** | `Clic Der` | Botón circular **Linterna** |
| **Cambiar arma / Recargar** | `Rueda` / `1`–`8` / `R` | Botones **Cambiar arma** y **Recargar** |
| **Inventario / Cámaras / Mapa** | `I` / `Q` / `M` | Botones dedicados en HUD táctil |
| **Pausa y Sensibilidad** | `Esc` | Botón superior derecho **Pausa** (incluye slider de sensibilidad) |

</details>

<details>
<summary><strong>Mapas, Súper Jefes y Rutas de Escape</strong></summary>

| Mapa | Objetivo Principal | Súper Jefe | Mecánicas Destacadas |
| :--- | :--- | :--- | :--- |
| **Vecindario** | Reunir 5 piezas y escapar en el **Auto de Escape** | **El Gigante** (rompe paredes, PB) | Casas de 2 pisos, barricadas sincronizadas, cortes eléctricos y 12 cámaras CCTV |
| **La Selva** | Reunir 5 piezas y escapar en el **Bote del Río** | **El Chamán** (maldiciones, sube a `P2`) | Sectarios, animales salvajes, río oriental y señal CCTV inestable |
| **La Factoría** | Reunir botín y abrir la **Puerta de Entrada** | **El Loco de la Camioneta** | Autos conducibles (`520 px/s`), ductos de ventilación, planta eléctrica y casilleros |

*Además, resolver los **5 puzzles opcionales** desbloquea el **Final Secreto** en cualquier mapa.*

</details>

<details>
<summary><strong>Arsenal y Puzzles</strong></summary>

- **Cuerpo a cuerpo (bloqueados por paredes y barricadas):** Bate (22 usos), Hacha (18 usos), Machete (28 usos).
- **A distancia y utilidad:** Pistola 9mm (10/cargador), Escopeta (6), Rifle (20), Ballesta silenciosa (5) y **Destello** (ciega enemigos y jefes 10 s).
- **Puzzles interactivos:** Circuitos, Keypad (con pista de PIN en el mapa), Cables de radio, Secuencia de fusibles y Sintonizador de frecuencia.

</details>

---

## 9. Deuda técnica y mejoras

<details>
<summary><strong>Ver listado de deuda técnica identificada</strong></summary>

1. **Predicción y autoridad total de movimiento/vehículos en servidor:** actualmente `server-ts/room.ts` gobierna IA, súper jefes, hechizos, barricadas, breakers, loot y daño, mientras que cada cliente reporta su posición de jugador (`player_state`). Mover la validación de colisión/vehículos del jugador al tick del servidor cerraría posibles trampas de posición y sincronizaría autos conducibles entre los 4 jugadores.
2. **Monolito en `engine.ts`:** [`src/game/engine.ts`](src/game/engine.ts) sigue concentrando el bucle principal, el renderizado completo de los 3 mapas, entradas y combate (~9,000 líneas). Separarlo en `renderer.ts`, `combat.ts` e `input.ts` facilitaría el mantenimiento.
3. **Cierre de brechas de pared en `world_snapshot`:** cuando El Gigante o La Camioneta destruyen una pared en `server-ts/room.ts`, la brecha ya queda tallada en el servidor, pero falta replicar el evento visual `wall_breach` para que los clientes tallen el mismo hueco visualmente en ese instante.

</details>
