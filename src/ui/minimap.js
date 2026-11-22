/**
 * Minimap Component for Iron Horizon - Military Tactical Restyle
 * Tactical green phosphor & monochrome CRT radar representing the 200x200 battlefield.
 */
export class Minimap {
  constructor(container) {
    this.container = container;
    this.size = 140; // canvas pixel dimensions
    this.worldSize = 200; // -100 to +100

    this._createElements();
  }

  _createElements() {
    this.wrapper = document.createElement('div');
    this.wrapper.id = 'minimap-panel';
    this.wrapper.className = 'minimap-container tactical-panel';

    this.wrapper.innerHTML = `
      <div class="minimap-header">
        <span class="minimap-label">RADAR // SECTOR SCAN</span>
        <span class="minimap-coords" id="minimap-coords">200M²</span>
      </div>
      <div class="minimap-canvas-wrapper">
        <canvas id="minimap-canvas" width="${this.size}" height="${this.size}"></canvas>
        <div class="radar-scanline"></div>
      </div>
    `;

    this.container.appendChild(this.wrapper);
    this.canvas = this.wrapper.querySelector('#minimap-canvas');
    this.ctx = this.canvas.getContext('2d');
    // Minimap operates strictly as a read-only tactical radar screen
  }

  update(gameState, renderer) {
    if (!this.ctx || !gameState) return;

    // Throttle minimap updates to 20Hz (50ms) to conserve CPU/GPU without perceptible lag
    const now = performance.now();
    if (this.lastDrawTime && (now - this.lastDrawTime) < 50) return;
    this.lastDrawTime = now;

    const ctx = this.ctx;
    const w = this.size;
    const h = this.size;

    const activeMap = gameState.activeMap || (renderer && renderer.terrainMap) || {};
    if (activeMap.size) {
      this.worldSize = Math.max(activeMap.size.width, activeMap.size.depth);
      const coordsEl = this.wrapper.querySelector('#minimap-coords');
      if (coordsEl) {
        coordsEl.textContent = `${Math.round(this.worldSize)}M²`;
      }
    }

    // 1. Clear background (near-black radar CRT screen)
    ctx.fillStyle = '#060a0e';
    ctx.fillRect(0, 0, w, h);

    // 2. Draw Island / Land mass in dark desaturated military olive
    const center = w / 2;
    const islandPx = (80 / this.worldSize) * w;
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, islandPx, 0, Math.PI * 2);
    ctx.fillStyle = '#141c14'; // Dark tactical olive
    ctx.fill();
    ctx.strokeStyle = '#273827';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle tactical phosphor grid lines
    ctx.strokeStyle = 'rgba(61, 214, 140, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(center, 0);
    ctx.lineTo(center, h);
    ctx.moveTo(0, center);
    ctx.lineTo(w, center);
    ctx.stroke();

    // Radar concentric range circles
    ctx.strokeStyle = 'rgba(61, 214, 140, 0.14)';
    ctx.beginPath();
    ctx.arc(center, center, w * 0.25, 0, Math.PI * 2);
    ctx.arc(center, center, w * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    // Compass cardinal markers
    ctx.fillStyle = 'rgba(61, 214, 140, 0.45)';
    ctx.font = '8px "Share Tech Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', center, 9);
    ctx.fillText('S', center, h - 3);
    ctx.textAlign = 'left';
    ctx.fillText('W', 3, center + 3);
    ctx.textAlign = 'right';
    ctx.fillText('E', w - 3, center + 3);
    ctx.restore();

    // 3. Draw Units in tactical monochrome green / warning amber
    const units = gameState.getUnits ? gameState.getUnits() : [];
    const selectedUnit = gameState.getSelectedUnit ? gameState.getSelectedUnit() : null;

    for (const unit of units) {
      if (unit.health <= 0) continue;

      // Map world coords (-100 to 100) to canvas (0 to w)
      const uX = ((unit.position.x + (this.worldSize / 2)) / this.worldSize) * w;
      const uZ = ((unit.position.z + (this.worldSize / 2)) / this.worldSize) * h;

      const isPlayer = unit.team === 'player';
      const isSelected = selectedUnit && selectedUnit.id === unit.id;

      ctx.save();
      ctx.beginPath();

      if (isSelected) {
        // Selection reticle (tactical brackets/ring)
        ctx.arc(uX, uZ, 6.5, 0, Math.PI * 2);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Unit blip (Tactical Green for player, Warning Amber for enemy)
      ctx.beginPath();
      ctx.arc(uX, uZ, isSelected ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isPlayer ? '#3dd68c' : '#e5a93c';
      ctx.fill();

      // Heading indicator vector
      const heading = unit.heading !== undefined ? unit.heading : (unit.rotation || 0);
      const lineLen = 7;
      const hX = uX + Math.sin(heading) * lineLen;
      const hZ = uZ + Math.cos(heading) * lineLen;
      ctx.beginPath();
      ctx.moveTo(uX, uZ);
      ctx.lineTo(hX, hZ);
      ctx.strokeStyle = isPlayer ? '#4ade80' : '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.restore();
    }

    // 4. Camera target position marker
    if (renderer && renderer.controls && renderer.controls.target) {
      const camTarget = renderer.controls.target;
      const tX = ((camTarget.x + (this.worldSize / 2)) / this.worldSize) * w;
      const tZ = ((camTarget.z + (this.worldSize / 2)) / this.worldSize) * h;

      ctx.save();
      ctx.strokeStyle = 'rgba(61, 214, 140, 0.7)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tX - 3.5, tZ - 3.5, 7, 7);
      ctx.restore();
    }
  }

  setVisible(visible) {
    if (this.wrapper) {
      this.wrapper.style.display = visible ? 'block' : 'none';
    }
  }
}
