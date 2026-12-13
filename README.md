# Noche de Purga — Supervivencia 2D

> **Juego web de supervivencia y terror 2D con vista cenital**, físicas realistas, sigilo, barricadas, cámaras CCTV, 3 mapas jugables, jefes especiales, banda sonora procedural tenebrosa y soporte multiplataforma (**PC, Gamepad y Móvil en modo horizontal multitouch**), construido con **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS 4**, **Canvas 2D** y **Web Audio API**.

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

Construir una experiencia completa de **supervivencia 2D de terror en navegador** sin motores pesados externos ni dependencias de backend:

1. **Motor 2D propio a 60 FPS:** bucle de juego aislado de React sobre **HTML5 Canvas 2D**, con iluminación dinámica por raycasting (linterna, farolas, apagones), físicas de colisión por pisos (`PB` / `P2`), barricadas destructibles y objetos empujables.
2. **IA táctica y rejugabilidad:** asesinos con visión, audición, memoria, patrullaje A* (`navGrid`), sabotaje eléctrico, compañeros con posibilidad de traición, eventos dinámicos (*Match Twists* y *Chaos Director*) y 3 mapas con rutas de escape y súper jefes propios.
3. **Experiencia multiplataforma fluida:** soporte completo para **teclado/ratón**, **controles/gamepad** (Xbox, PlayStation, Switch Pro) y **dispositivos móviles** con modo horizontal obligatorio, controles multitouch simultáneos y optimización de renderizado/audio.

---

## 2. ¿En qué consiste?

El juego combina exploración, sigilo, gestión de recursos y combate en mapas amplios (`10000 × 7500 px`) bajo un ciclo progresivo de **atardecer → noche → madrugada → amanecer**:

- **3 Mapas jugables con identidad propia:**
  - **Vecindario:** barrio oscuro con casas de 2 pisos, refugios, cortes de energía por sector (`NW/NE/SW/SE`), cámaras CCTV, **El Gigante** y escape reparando el **Auto de Escape** (5 piezas).
  - **La Selva:** entorno boscoso con cabañas, río oriental animado, sectarios, animales salvajes, **El Chamán** (maldiciones y subida a `P2`) y escape en el **Bote del Río**.
  - **La Factoría:** complejo industrial con planta eléctrica, estacionamiento con **autos conducibles** (`520 px/s`), ductos de ventilación, **El Loco de la Camioneta** y escape por la **Puerta de Entrada** tras reunir el botín.
- **Físicas y combate realista:**
  - Armas cuerpo a cuerpo (**Bate, Hacha, Machete**) con durabilidad y verificación física de paredes/barricadas (`hasUnobstructedMeleePath`) para impedir golpes a través de muros.
  - Armas a distancia (**Pistola 9mm, Escopeta, Rifle, Ballesta**) con cargadores, recarga manual y **Destello** (bengala cegadora de 10 s contra todos los enemigos y jefes).
  - Aislamiento estricto en **ductos de ventilación** (no se puede atacar ni infligir daño estando dentro del ducto) y tope realista de velocidad a pie de enemigos (`265 px/s`) frente a vehículos (`520 px/s`).
- **Audio procedural sin copyright (`Web Audio API`):**
  - Banda sonora tenebrosa original generada en tiempo real (cama oscura en *Re frigio / menor armónica*, notas desafinadas con eco cavernoso, swells disonantes y golpes graves) que reacciona a la cercanía de los enemigos, además de latidos, pasos, disparos y truenos.
- **Soporte móvil en horizontal y personalización:**
  - Bloqueo y aviso automático de orientación horizontal (`LandscapeGuard` + `manifest.json`), joystick táctil sin re-renders de React, botones multitouch simultáneos (mover + correr + atacar/linterna) y configuración persistente en `localStorage` (teclas, sensibilidad, skins, editor de botín y cinemática).

---

## 3. Buscador rápido (Palabras clave)

> Usa `Ctrl + F` en GitHub o tu editor con cualquiera de los términos clave de la tabla para saltar directamente al componente correspondiente:

| Palabra clave | Qué resuelve / dónde está | Sección / Archivo |
| :--- | :--- | :--- |
| `PurgeGameEngine` / `startLoop` | Bucle 60 FPS, renderizado Canvas 2D, iluminación y controles | [`src/game/engine.ts`](src/game/engine.ts) |
| `resolveEntityAgainstWorld` / `hasUnobstructedMeleePath` | Colisiones por piso, raycasting de luz y bloqueo de golpes en paredes | [`src/game/physics.ts`](src/game/physics.ts) |
| `stepPlayerDriving` / `canPlayerDamageKiller` | Conducción de carros, aislamiento en ductos, jefes, compañeros y eventos | [`src/game/systems.ts`](src/game/systems.ts) |
| `updateKillers` / `effectiveChaseSpeed` | IA de asesinos, patrullaje A*, visión, audición y tope de velocidad | [`src/game/ai.ts`](src/game/ai.ts) |
| `generateMap` | Generación procedural determinista de Vecindario, La Selva y La Factoría | [`src/game/mapGen.ts`](src/game/mapGen.ts) |
| `HorrorAudio` / `tickSoundtrack` | Banda sonora tenebrosa procedural y efectos SFX vía Web Audio API | [`src/game/audio.ts`](src/game/audio.ts) |
| `GlobalGameConfig` / `sensitivity` | Teclas reasignables, sensibilidad, skins y editor de botín (`localStorage`) | [`src/game/config.ts`](src/game/config.ts) |
| `GameHud` / `bindMultiTouch` | HUD principal, joystick sin re-renders, botones multitouch y CCTV | [`src/components/GameHud.tsx`](src/components/GameHud.tsx) |
| `LandscapeGuard` | Modo horizontal obligatorio en móviles + pantalla completa y auto-pausa | [`src/components/LandscapeGuard.tsx`](src/components/LandscapeGuard.tsx) |
| `InteractiveMinimap` | Mapa táctico interactivo expandible con guía de objetivos | [`src/components/InteractiveMinimap.tsx`](src/components/InteractiveMinimap.tsx) |
| `logic.test.ts` | Suite de 38 pruebas unitarias de físicas, IA, jefes, mapas y reglas | [`src/game/logic.test.ts`](src/game/logic.test.ts) |

---

## 4. Stack tecnológico

<details open>
<summary><strong>Ver detalle completo del stack (Frontend, Motor 2D, Audio, Build y Testing)</strong></summary>

| Capa | Tecnología / Paquete | Versión / Uso |
| :--- | :--- | :--- |
| **UI & Estado** | React, React DOM | `19.0.1` — Menús, HUD táctil/PC, modales, inventario y minimapa |
| **Lenguaje** | TypeScript | `7.0.2` — Tipado estricto del motor, entidades, mapas y configuración |
| **Motor Gráfico** | HTML5 Canvas 2D (`desynchronized`) | Renderizado en capas, iluminación por raycasting y escalado móvil (`0.85×`) |
| **Motor de Audio** | Web Audio API (`HorrorAudio`) | Banda sonora dark-ambient sin copyright + SFX procedurales (`playback` latency) |
| **Estilos & Íconos** | Tailwind CSS, `@tailwindcss/vite`, `lucide-react`, `motion` | `4.3.3` / `0.546.0` / `12.23.24` — HUD responsive y animaciones ligeras |
| **Empaquetado** | Vite, `@vitejs/plugin-react`, `esbuild` | `8.3.0` / `6.1.1` / `0.28.0` — Dev server (`:3000`), HMR y build de producción |
| **Tests & Runtime** | Node.js `node:test`, `tsx` | `4.21.0` — Ejecución directa de las 38 pruebas lógicas en TypeScript |
| **Acceso Móvil** | `cloudflared` (Cloudflare Quick Tunnel) + Web App Manifest | Pruebas remotas HTTPS en celular y orientación horizontal PWA |

</details>

---

## 5. Mapa de arquitectura

```mermaid
flowchart TB
    User["Jugador (PC / Gamepad / Móvil Horizontal)"]

    subgraph ReactUI["Capa React UI (src/components + src/App.tsx)"]
        Title["TitleOverlay & MapIntroCinematic"]
        HUD["GameHud (Joystick DOM + Multitouch + CCTV)"]
        Minimap["InteractiveMinimap (Expandible)"]
        Modals["StatusModal (Pausa + Sensibilidad) · InventoryWheel · PuzzleModal · WikiModal"]
        Guard["LandscapeGuard (Bloqueo horizontal móvil)"]
    end

    subgraph Engine["Motor Aislado 60 FPS (src/game/engine.ts)"]
        Loop["PurgeGameEngine (requestAnimationFrame + Canvas 2D)"]
        Lighting["Capa de Iluminación (lightCanvas + Raycasting)"]
        Input["Teclado / Mouse / Touch / Gamepad (gamepad.ts)"]
    end

    subgraph Simulation["Simulación y Reglas (src/game/)"]
        MapGen["mapGen.ts (Vecindario · Selva · Factoría)"]
        Physics["physics.ts (Colisiones · LoS · Melee sin atravesar muros)"]
        AI["ai.ts (Asesinos · A* NavGrid · Tope velocidad)"]
        Systems["systems.ts (Carros · Ductos · Súper Jefes · Compañeros · Caos)"]
        CyclePuzzles["cycle.ts & puzzles.ts (Ciclo horario · 5 puzzles)"]
        Config["config.ts (LocalStorage · Keybinds · Sensibilidad · Skins)"]
    end

    Audio["audio.ts (Web Audio API — Banda Sonora Tenebrosa + SFX)"]

    User --> ReactUI & Input
    ReactUI <-->|Callbacks + HudSnapshot throttled| Loop
    Input --> Loop
    Loop --> MapGen & Physics & AI & Systems & CyclePuzzles & Config
    Loop --> Lighting
    Loop --> Audio
```

---

## 6. Mapa de carpetas

```text
Noche-de-Purga/
├── index.html                          # Punto de entrada HTML, fuentes y metadatos móviles
├── package.json                        # Scripts dev, tunnel, build, preview y lint
├── vite.config.ts                      # Configuración Vite (allowedHosts, PostCSS inline, assets)
├── tsconfig.json                       # Configuración de TypeScript
├── public/
│   └── manifest.json                   # Web App Manifest (fullscreen + orientation: landscape)
└── src/
    ├── main.tsx                        # Montaje de React
    ├── App.tsx                         # Orquestación entre PurgeGameEngine y la UI
    ├── index.css                       # Tailwind CSS 4 y tipografías HUD
    ├── assets/images/                  # Mapas tácticos satelitales de los 3 escenarios
    ├── components/
    │   ├── TitleOverlay.tsx            # Pantalla de título y configuración de partida
    │   ├── MapIntroCinematic.tsx       # Cinemática introductoria por mapa
    │   ├── GameHud.tsx                 # HUD principal, joystick táctil multitouch y panel CCTV
    │   ├── LandscapeGuard.tsx          # Guardia de modo horizontal obligatorio en móviles
    │   ├── InteractiveMinimap.tsx      # Mapa táctico interactivo con rutas y objetivos
    │   ├── InventoryWheel.tsx          # Rueda de inventario rápido
    │   ├── PuzzleModal.tsx             # Interfaz de los 5 puzzles interactivos
    │   ├── StatusModal.tsx             # Menú de pausa (con slider de sensibilidad) y fin de partida
    │   ├── GlobalConfigModal.tsx       # Remapeo de teclas, skins y editor de botín
    │   ├── WikiModal.tsx               # Instructivo / Wiki dentro del juego
    │   └── Keycap.tsx                  # Insignias visuales de teclas y botones de ratón
    └── game/
        ├── engine.ts                   # Motor principal Canvas 2D, loop, combate e iluminación
        ├── physics.ts                  # Colisiones, raycasting, props y verificación melee/muros
        ├── ai.ts                       # IA de asesinos, navegación A* y percepción
        ├── systems.ts                  # Conducción, ductos, súper jefes, compañeros y eventos
        ├── mapGen.ts                   # Generación de los 3 mapas (10000×7500 px)
        ├── audio.ts                    # Sintetizador Web Audio (banda sonora tenebrosa + SFX)
        ├── config.ts                   # Configuración persistente, skins y keybinds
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

- **Node.js** `20+` y **npm**.

### Instalación y ejecución en desarrollo

```powershell
# 1. Instalar dependencias
npm install

# 2. Iniciar servidor local en el puerto 3000
npm run dev
```

Abre `http://localhost:3000` en tu navegador.

### Jugar desde el celular (Cloudflare Tunnel)

Con el servidor corriendo en el puerto `3000`, abre otra terminal y ejecuta:

```powershell
npm run tunnel
```

Se generará una URL pública `https://<subdominio>.trycloudflare.com` para abrir directamente en el navegador del celular (en modo horizontal).

> [!TIP]
> Para máxima fluidez en dispositivos móviles por túnel, sirve el **build de producción minificado** en lugar del modo desarrollo:
> ```powershell
> npm run build
> npx vite preview --port=3000 --host=0.0.0.0
> ```

### Comandos de verificación

<details>
<summary><strong>Ver comandos de tipos, tests y compilación</strong></summary>

```powershell
# Verificación estricta de tipos TypeScript
npm run lint

# Ejecutar las 38 pruebas unitarias de físicas, IA, mapas y combate
npx tsx src/game/logic.test.ts

# Generar build de producción en dist/
npm run build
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
| **Acción / Interactuar** | `Espacio` | Botón circular **Acción** |
| **Linterna** | `Clic Der` | Botón circular **Linterna** |
| **Cambiar arma / Recargar** | `Rueda` / `1`–`8` / `R` | Botones **Cambiar arma** y **Recargar** |
| **Inventario / Cámaras / Mapa** | `I` / `Q` / `M` | Botones dedicados en HUD táctil |
| **Pausa y Sensibilidad** | `Esc` | Botón superior derecho **Pausa** (incluye slider de sensibilidad) |

</details>

<details>
<summary><strong>Mapas, Súper Jefes y Rutas de Escape</strong></summary>

| Mapa | Objetivo Principal | Súper Jefe | Mecánicas Destacadas |
| :--- | :--- | :--- | :--- |
| **Vecindario** | Reunir 5 piezas y escapar en el **Auto de Escape** | **El Gigante** (rompe paredes, PB) | Casas de 2 pisos, barricadas, cortes eléctricos por sector y 12 cámaras CCTV |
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

1. **Monolito en `engine.ts`:** [`src/game/engine.ts`](src/game/engine.ts) concentra el bucle principal, el renderizado completo de los 3 mapas, las entradas y el combate (~8,300 líneas). Separarlo en módulos (`renderer.ts`, `combat.ts`, `input.ts`) facilitaría el mantenimiento.
2. **Particionamiento espacial para colisiones:** `resolveEntityAgainstWorld` en [`src/game/physics.ts`](src/game/physics.ts) todavía recorre linealmente las paredes del piso activo por entidad; añadir una grilla espacial (*spatial hash*) reduciría aún más el uso de CPU con muchos enemigos simultáneos.
3. **Dependencias sin uso en runtime:** `package.json` conserva dependencias heredadas de la plantilla inicial (`express`, `dotenv`, `@google/genai`) que el juego cliente no requiere en tiempo de ejecución.
4. **Cobertura E2E en navegador móvil:** aunque existen 38 pruebas lógicas en [`src/game/logic.test.ts`](src/game/logic.test.ts), faltan pruebas E2E automatizadas de UI táctil y orientación horizontal.

</details>
