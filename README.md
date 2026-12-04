# Iron Horizon

**A 3D web-based war game — air, land, and sea combat, built entirely in the browser with Three.js.**

> Current build: `v0.1.0`

---

## Overview

Iron Horizon is a browser-playable 3D combat game centered on a **triple-balance system** (air beats land, land beats sea, sea beats air), with fighters, bombers, tanks, warships, and surface-to-air defense systems all playable in direct, third-person, War Thunder–style control.

The entire game — from the rendering architecture to the AI, combat systems, networking, and visual polish — was built in structured development stages with an AI coding agent (Google Antigravity), with the game logic kept fully decoupled from rendering.

- 🎮 Offline single/co-op play (1–4 players) against AI
- 🌐 Online multiplayer (WebRTC / PeerJS, host-authoritative)
- ⚖️ Air / land / sea rock-paper-scissors balance
- 🛩️ Direct, vehicle-specific controls (fighters, bombers, tanks, ships, SAM batteries)
- 🎯 Radar lock, stealth/RCS, FLIR targeting, guided bombs, cruise missiles
- 🗺️ Real 3D terrain/ocean maps with dynamic weather
- 🗣️ Bilingual UI (English / Persian, RTL supported)

---

## Tech Stack

- **Engine:** [Three.js](https://threejs.org/) — pure ES modules, no external game framework
- **Architecture:** strict separation between core game logic and rendering
- **Networking:** WebRTC via PeerJS, host-authoritative snapshot sync
- **Data:** unit stats, weapons, and sensors defined in versioned JSON files (`data/*.json`), not hardcoded
- **Models:** Draco-compressed GLB assets

---

## Development Stages

The project was built through a sequence of focused development stages:

| Stage | Focus |
|---|---|
| 0 | Project setup & core architecture |
| 1 | Procedural island/ocean terrain & atmosphere |
| 2 | Tri-domain physics, units & movement |
| 3 | Combat system & damage/armor balance |
| 4 | Tactical enemy AI & personalities |
| 5 | HUD, minimap, audio, localization |
| 6 | Online multiplayer (WebRTC) |
| 7 | 3D visual polish & real models |
| 8 | Direct control mode (War Thunder–style) |

Beyond the original 8 stages, the project has continued through further rounds of weapon systems, radar/sensor simulation, carrier rebuilds, control fixes, and visual polish — see `PROGRESS.md` for the full technical history.

---

## Getting Started

### Windows (recommended)
```bash
start.bat
```
This launches the game with the latest build configuration.

### Manual (any OS)
```bash
npm install
npm run dev
```
Then open the local address shown in the terminal (typically `http://localhost:5173`).

---

## Controls (summary)

| Vehicle | Movement | Fire | Special |
|---|---|---|---|
| Fighter / Bomber | W speed up, A/D heading, S slow, mouse = camera/aim | LMB primary, Space secondary | G landing gear, Shift missile cam, Tab FLIR/tactical view |
| Tank | W/A/S/D drive | LMB main gun, Space coax MG | Ctrl cycle ammo |
| Ship | W/A/S/D helm | LMB AA guns, Space missiles | Tab target map |
| SAM | W/A/S/D chassis | LMB/Space missile | Tab target map, RMB radar scope |

Full, up-to-date control details are in-game and in `PROGRESS.md`.

---

## Screenshots

> Add screenshots or a short gameplay GIF here, e.g.:
>
> ```md
> ![Gameplay](assets/screenshots/gameplay-1.png)
> ![Direct control](assets/screenshots/direct-control.png)
> ```

---

## Credits

3D models sourced from free asset libraries (Sketchfab, Poly Pizza, Kenney.nl). **Before making this repository public or distributing it further, double-check the license terms of each imported model** (attribution requirements, commercial-use restrictions, etc.) and update this section with proper credit lines as needed.

---

## License

Code: add your preferred license here (e.g. MIT) once asset licensing has been confirmed.
Third-party 3D models: subject to their own individual licenses — see Credits above.

---

## Roadmap

- Smarter, more varied enemy AI with larger unit counts
- Destruction visual effects (burning, sinking) per unit type
- More realistic terrain depth/altitude perception
- Additional maps and faction content
"# iron-horizon" 
