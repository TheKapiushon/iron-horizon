# Iron Horizon

A 3D browser-based strategy / tactical vehicle game built with modern Vanilla JavaScript and Three.js, powered by Vite.

## Architecture

This project enforces a strict architectural boundary:
- **`src/core/`**: Pure game simulation and logic. It maintains state and handles rules. **Must never import Three.js or rendering modules.**
- **`src/render/`**: Graphics and visualization using Three.js. It only reads the game state and renders it on screen.
- **`src/ai/`**: Enemy AI decision-making.
- **`src/ui/`**: User interface, HUD, and menus.
- **`src/net/`**: Multiplayer and network synchronization layer (reserved for future use).
- **`data/`**: Static configuration data, including `units.json`.
- **`public/models/`**: 3D asset files (.glb, .gltf, textures).

## Requirements

- Node.js (v18 or higher recommended)
- npm

## Installation

Clone or open the project folder in your terminal, then install dependencies:

```bash
npm install
```

## Running the Dev Server

To start the local development server with hot-reloading:

```bash
npm run dev
```

Open the printed URL (typically `http://localhost:5173`) in your web browser.

## Building for Production

To build optimized assets for production:

```bash
npm run build
```

To preview the production build locally:

```bash
npm run preview
```

## License

See [LICENSES.md](LICENSES.md) for asset and library attribution.
