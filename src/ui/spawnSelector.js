/**
 * SpawnSelector (War Thunder-Style Tactical Spawn Selection Screen)
 * High-fidelity top-down tactical map with wheel zoom, drag pan, procedural hillshade relief,
 * known enemy air-defense threat rings, distance range rings, domain-validated base spawn pins,
 * static ground targets status, and full keyboard & mouse navigation.
 */

import { i18n } from './i18n.js';
import { soundManager } from './audio.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };
import mapsConfig from '../../data/maps.json' assert { type: 'json' };
import { getTerrainAt } from '../core/terrain.js';

export class SpawnSelector {
  constructor({ wrapper, gameState, onDeploy, onChangeVehicle, onCancel }) {
    this.wrapper = wrapper;
    this.gameState = gameState;
    this.onDeploy = onDeploy;
    this.onChangeVehicle = onChangeVehicle;
    this.onCancel = onCancel;

    this.selectedVehicle = 'tank';
    this.selectedSpawnPointId = null;
    this.hoveredSpawnPointId = null;
    this.hoveredStructureId = null;
    this.mouseCanvasPos = { x: -1, y: -1 };

    // Viewport transform (Pan & Zoom)
    this.zoom = 1.0;
    this.minZoom = 0.75;
    this.maxZoom = 4.0;
    this.panOffset = { x: 0, y: 0 };
    this.isDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.hasDragged = false;

    // Relief Hillshade cache
    this.cachedMapId = null;
    this.hillshadeCanvas = null;

    this.modalEl = null;
    this.canvas = null;
    this.ctx = null;
    this.spawnCardsContainer = null;
    this.vehiclePreviewEl = null;
    this.btnDeploy = null;
    this.btnChangeVehicle = null;
    this.btnCancel = null;
    this.cursorReadoutEl = null;

    this.animationFrameId = null;
    this.pulsePhase = 0;

    this._createDOM();
    this._bindEvents();
  }

  _createDOM() {
    let modal = this.wrapper.querySelector('#screen-spawn-select-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'screen-spawn-select-modal';
      modal.className = 'modal-dialog hidden';
      this.wrapper.appendChild(modal);
    }
    this.modalEl = modal;

    this.modalEl.innerHTML = `
      <div class="modal-box glassmorphism spawn-select-card">
        <div class="spawn-select-header">
          <div class="spawn-header-left">
            <div class="flow-step-breadcrumb" style="margin-bottom: 6px;">
              <span class="step-chip completed" data-i18n="stepSetup">1 Setup</span>
              <span class="step-divider">──</span>
              <span class="step-chip completed" data-i18n="stepVehicle">2 Vehicle</span>
              <span class="step-divider">──</span>
              <span class="step-chip completed" data-i18n="stepLoadout">3 Loadout</span>
              <span class="step-divider">──</span>
              <span class="step-chip active" data-i18n="stepSpawn">4 Spawn</span>
            </div>
            <span class="spawn-header-badge">WAR THUNDER STRATEGIC DEPLOYMENT SYSTEM</span>
            <h2 class="spawn-header-title" data-i18n="spawnSelectionTitle">TACTICAL DEPLOYMENT • SPAWN SELECTION</h2>
            <p class="spawn-header-subtitle" data-i18n="spawnSelectionSubtitle">Select a staging point on the tactical map to deploy your combat vehicle</p>
          </div>
          <div class="spawn-header-right">
            <div class="spawn-map-title-pill" id="spawn-map-name-pill">
              <span class="map-pill-icon">🗺️</span>
              <span class="map-pill-name" id="spawn-map-display-name">SINAI GULF</span>
            </div>
            <div class="spawn-tickets-pill">
              <span class="tix-label">REINFORCEMENTS:</span>
              <span class="tix-val" id="spawn-player-tickets">2000</span>
            </div>
          </div>
        </div>

        <div class="spawn-select-body">
          <!-- Left: Big Top-Down Tactical Map Canvas (occupies >= 70% viewport) -->
          <div class="spawn-map-panel">
            <div class="spawn-canvas-wrapper" id="spawn-canvas-wrapper">
              <canvas id="spawn-tactical-canvas"></canvas>

              <!-- Map Navigation Overlay Controls -->
              <div class="spawn-map-controls-bar">
                <button class="spawn-map-ctrl-btn" id="btn-spawn-zoom-in" title="Zoom In [ + ]">＋</button>
                <button class="spawn-map-ctrl-btn" id="btn-spawn-zoom-out" title="Zoom Out [ - ]">−</button>
                <button class="spawn-map-ctrl-btn" id="btn-spawn-zoom-reset" title="Reset View [ R ]">⟲ 100%</button>
              </div>

              <!-- Compass Rose -->
              <div class="spawn-map-compass">
                <div class="compass-dial">
                  <span class="compass-n">N</span>
                  <span class="compass-e">E</span>
                  <span class="compass-s">S</span>
                  <span class="compass-w">W</span>
                </div>
              </div>

              <!-- Tactical Map Legend -->
              <div class="spawn-map-legend">
                <div class="legend-item"><span class="legend-dot dot-player"></span> <span>Friendly Bases</span></div>
                <div class="legend-item"><span class="legend-dot dot-enemy"></span> <span>Hostile Bases</span></div>
                <div class="legend-item"><span class="legend-dot dot-selected"></span> <span>Active Spawn</span></div>
                <div class="legend-item"><span class="legend-dot dot-threat"></span> <span>SAM Threat Zone</span></div>
                <div class="legend-item"><span class="legend-dot dot-distance"></span> <span>Distance Rings</span></div>
                <div class="legend-item"><span class="legend-dot dot-structure"></span> <span>Objectives</span></div>
              </div>

              <!-- Dynamic Cursor Coordinates Readout Bar -->
              <div class="spawn-map-coords-bar" id="spawn-cursor-readout">
                CURSOR: X: 0m, Z: 0m | ELEV: 0m | ZOOM: 100%
              </div>
            </div>
            <div class="spawn-map-hint">
              <span class="hint-key">[WHEEL]</span> Zoom • <span class="hint-key">[DRAG]</span> Pan • <span class="hint-key">[CLICK]</span> Select Staging Pin • <span class="hint-key">[SPACE]</span> Deploy
            </div>
          </div>

          <!-- Right: Vehicle Profile & Spawn Selection Controls -->
          <div class="spawn-controls-panel">
            <!-- Vehicle Profile Card -->
            <div class="spawn-vehicle-card" id="spawn-vehicle-profile">
              <div class="spawn-vehicle-top">
                <div class="spawn-vehicle-icon-wrap" id="spawn-vehicle-icon">🛡️</div>
                <div class="spawn-vehicle-details">
                  <div class="spawn-vehicle-name-row">
                    <h3 class="spawn-vehicle-title" id="spawn-vehicle-title">BATTLE TANK</h3>
                    <span class="spawn-domain-badge" id="spawn-vehicle-domain">LAND</span>
                  </div>
                  <div class="spawn-vehicle-faction" id="spawn-vehicle-faction">FACTION: USA / NATO</div>
                  <div class="spawn-vehicle-loadout" id="spawn-vehicle-loadout">Standard Configuration</div>
                </div>
              </div>
              <button class="spawn-btn-change-vehicle" id="btn-spawn-change-vehicle">
                <span class="icon-swap">🔄</span>
                <span data-i18n="changeVehicle">CHANGE VEHICLE</span>
              </button>
            </div>

            <!-- Available Spawn Points List -->
            <div class="spawn-list-section">
              <div class="spawn-list-header">
                <span class="spawn-list-title">STAGING POINTS FOR DEPLOYMENT:</span>
                <span class="spawn-list-count" id="spawn-list-count">4 AVAILABLE</span>
              </div>
              <div class="spawn-cards-list" id="spawn-cards-list">
                <!-- Dynamically populated cards -->
              </div>
            </div>

            <!-- Threat Assessment Summary -->
            <div class="spawn-threat-summary-card" id="spawn-threat-summary">
              <div class="threat-summary-header">
                <span class="threat-icon">⚠️</span>
                <span class="threat-title">AIR-DEFENSE THREAT ASSESSMENT</span>
              </div>
              <div class="threat-details-text" id="spawn-threat-text">
                Hostile S-400 & Patriot SAM rings detected on radar. Check threat zones before airborne ingress.
              </div>
            </div>

            <!-- Spawn Protection Notice -->
            <div class="spawn-protection-banner">
              <span class="banner-icon">🛡️</span>
              <span class="banner-text" data-i18n="spawnProtectionNotice">
                Spawn Protection: 6.0s invulnerability at spawn (breaks on weapon fire or moving >35m)
              </span>
            </div>

            <!-- Action Buttons -->
            <div class="spawn-action-row">
              <button class="spawn-btn-deploy" id="btn-spawn-deploy">
                <span class="deploy-icon">⚔️</span>
                <span class="deploy-text" data-i18n="toBattle">TO BATTLE [SPACE]</span>
              </button>
              <button class="spawn-btn-cancel" id="btn-spawn-cancel" data-i18n="back">Back</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.canvas = this.modalEl.querySelector('#spawn-tactical-canvas');
    this.ctx = this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
    this.spawnCardsContainer = this.modalEl.querySelector('#spawn-cards-list');
    this.vehiclePreviewEl = this.modalEl.querySelector('#spawn-vehicle-profile');
    this.btnDeploy = this.modalEl.querySelector('#btn-spawn-deploy');
    this.btnChangeVehicle = this.modalEl.querySelector('#btn-spawn-change-vehicle');
    this.btnCancel = this.modalEl.querySelector('#btn-spawn-cancel');
    this.cursorReadoutEl = this.modalEl.querySelector('#spawn-cursor-readout');
  }

  _bindEvents() {
    // Zoom Controls Buttons
    const btnZoomIn = this.modalEl.querySelector('#btn-spawn-zoom-in');
    const btnZoomOut = this.modalEl.querySelector('#btn-spawn-zoom-out');
    const btnZoomReset = this.modalEl.querySelector('#btn-spawn-zoom-reset');

    if (btnZoomIn) {
      btnZoomIn.addEventListener('click', () => {
        soundManager.playClick();
        this._setZoom(this.zoom * 1.25);
      });
    }
    if (btnZoomOut) {
      btnZoomOut.addEventListener('click', () => {
        soundManager.playClick();
        this._setZoom(this.zoom / 1.25);
      });
    }
    if (btnZoomReset) {
      btnZoomReset.addEventListener('click', () => {
        soundManager.playClick();
        this.zoom = 1.0;
        this.panOffset = { x: 0, y: 0 };
        this._updateReadout();
      });
    }

    // Wheel Zoom centered on cursor
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      const mouseX = (e.clientX - rect.left) * scaleX;
      const mouseY = (e.clientY - rect.top) * scaleY;

      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      const newZoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom * factor));

      // Zoom towards mouse
      this.panOffset.x = mouseX - (mouseX - this.panOffset.x) * (newZoom / this.zoom);
      this.panOffset.y = mouseY - (mouseY - this.panOffset.y) * (newZoom / this.zoom);
      this.zoom = newZoom;
      this._updateReadout();
    }, { passive: false });

    // Drag Pan (Mouse Down, Move, Up)
    this.canvas.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.hasDragged = false;
      this.dragStart = {
        x: e.clientX - this.panOffset.x,
        y: e.clientY - this.panOffset.y
      };
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isDragging) {
        const newX = e.clientX - this.dragStart.x;
        const newY = e.clientY - this.dragStart.y;
        if (Math.hypot(newX - this.panOffset.x, newY - this.panOffset.y) > 3) {
          this.hasDragged = true;
        }
        this.panOffset.x = newX;
        this.panOffset.y = newY;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    // Canvas Mouse Movements & Clicks
    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      this.mouseCanvasPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
      this._updateHoverState();
      this._updateReadout();
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.mouseCanvasPos = { x: -1, y: -1 };
      this.hoveredSpawnPointId = null;
      this.hoveredStructureId = null;
      if (this.cursorReadoutEl) {
        this.cursorReadoutEl.textContent = `ZOOM: ${Math.round(this.zoom * 100)}%`;
      }
    });

    this.canvas.addEventListener('click', (e) => {
      if (this.hasDragged) return; // Prevent selection if user was dragging map
      if (this.hoveredSpawnPointId) {
        this.selectSpawnPoint(this.hoveredSpawnPointId);
      }
    });

    this.canvas.addEventListener('dblclick', (e) => {
      if (this.hoveredSpawnPointId) {
        this.selectSpawnPoint(this.hoveredSpawnPointId);
        this.confirmDeploy();
      }
    });

    // Deploy Button
    this.btnDeploy.addEventListener('click', () => {
      soundManager.playSelect();
      this.confirmDeploy();
    });

    // Change Vehicle Button
    this.btnChangeVehicle.addEventListener('click', () => {
      soundManager.playClick();
      if (this.onChangeVehicle) {
        this.onChangeVehicle();
      }
    });

    // Cancel Button
    this.btnCancel.addEventListener('click', () => {
      soundManager.playClick();
      this.hide();
      if (this.onCancel) {
        this.onCancel();
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!this.isVisible()) return;

      if (e.code === 'Space' || e.code === 'Enter') {
        if (!e.repeat) {
          e.preventDefault();
          this.confirmDeploy();
        }
      } else if (e.code === 'Escape') {
        if (!e.repeat) {
          e.preventDefault();
          this.hide();
          if (this.onCancel) this.onCancel();
        }
      } else if (e.code === 'KeyR') {
        // Reset View
        this.zoom = 1.0;
        this.panOffset = { x: 0, y: 0 };
        this._updateReadout();
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        this._setZoom(this.zoom * 1.25);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        this._setZoom(this.zoom / 1.25);
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        const idx = parseInt(e.key, 10) - 1;
        const points = (this.gameState && typeof this.gameState.getSpawnPoints === 'function')
          ? this.gameState.getSpawnPoints(this.selectedVehicle, 'player')
          : [];
        const validPoints = points.filter(p => p.isValidForVehicle);
        if (validPoints[idx]) {
          this.selectSpawnPoint(validPoints[idx].id);
        }
      }
    });

    // Window resize handler to maintain full coverage
    window.addEventListener('resize', () => {
      if (this.isVisible()) {
        this._resizeCanvas();
      }
    });
  }

  _setZoom(val) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const newZoom = Math.min(this.maxZoom, Math.max(this.minZoom, val));
    this.panOffset.x = w * 0.5 - (w * 0.5 - this.panOffset.x) * (newZoom / this.zoom);
    this.panOffset.y = h * 0.5 - (h * 0.5 - this.panOffset.y) * (newZoom / this.zoom);
    this.zoom = newZoom;
    this._updateReadout();
  }

  _resizeCanvas() {
    const wrapper = this.modalEl.querySelector('#spawn-canvas-wrapper');
    if (!wrapper || !this.canvas) return;
    const rect = wrapper.getBoundingClientRect();
    const targetW = Math.max(500, Math.floor(rect.width));
    const targetH = Math.max(480, Math.floor(rect.height));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  /**
   * Pre-renders an offscreen 2D elevation hillshade map for the active terrain
   */
  _buildHillshadeCanvas(mapData) {
    const activeId = mapData.id || 'desert_outpost';
    if (this.cachedMapId === activeId && this.hillshadeCanvas) return;

    this.cachedMapId = activeId;
    const bounds = mapData.bounds || { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
    const seaLevel = mapData.seaLevel || 0;
    const isArctic = (activeId === 'sector_78');
    const isDesert = (activeId === 'desert_outpost');

    const res = 256;
    const off = document.createElement('canvas');
    off.width = res;
    off.height = res;
    const offCtx = off.getContext('2d');
    const imgData = offCtx.createImageData(res, res);
    const data = imgData.data;

    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;

    const heights = new Float32Array(res * res);
    for (let py = 0; py < res; py++) {
      const wz = bounds.minZ + (py / (res - 1)) * spanZ;
      for (let px = 0; px < res; px++) {
        const wx = bounds.minX + (px / (res - 1)) * spanX;
        const t = getTerrainAt(wx, wz);
        heights[py * res + px] = (t && t.rawHeight !== undefined) ? t.rawHeight : (t ? t.height : 0);
      }
    }

    const lx = -0.577;
    const ly = 0.577;
    const lz = -0.577;

    for (let py = 0; py < res; py++) {
      for (let px = 0; px < res; px++) {
        const idx = py * res + px;
        const h = heights[idx];
        const isWater = (h <= seaLevel + 0.1);

        const left = px > 0 ? heights[idx - 1] : h;
        const right = px < res - 1 ? heights[idx + 1] : h;
        const up = py > 0 ? heights[idx - res] : h;
        const down = py < res - 1 ? heights[idx + res] : h;

        const dzdx = (right - left) * 0.5;
        const dzdy = (down - up) * 0.5;

        const nx = -dzdx;
        const ny = 2.8;
        const nz = -dzdy;
        const invLen = 1.0 / Math.hypot(nx, ny, nz);
        const ndotl = Math.max(0.12, (nx * lx + ny * ly + nz * lz) * invLen);

        let r = 0, g = 0, b = 0;
        if (isWater) {
          const depth = Math.max(0, seaLevel - h);
          const shallow = Math.min(1.0, depth / 25.0);
          r = Math.floor(10 - shallow * 4);
          g = Math.floor(32 - shallow * 14);
          b = Math.floor(54 - shallow * 20);
        } else {
          const alt = h - seaLevel;
          let baseR, baseG, baseB;
          if (isArctic) {
            if (alt < 15) { baseR = 85; baseG = 100; baseB = 110; }
            else if (alt < 45) { baseR = 135; baseG = 150; baseB = 160; }
            else { baseR = 200; baseG = 215; baseB = 228; }
          } else if (isDesert) {
            if (alt < 15) { baseR = 105; baseG = 92; baseB = 64; }
            else if (alt < 45) { baseR = 145; baseG = 125; baseB = 85; }
            else { baseR = 175; baseG = 150; baseB = 105; }
          } else {
            if (alt < 6) { baseR = 55; baseG = 68; baseB = 46; }
            else if (alt < 25) { baseR = 42; baseG = 62; baseB = 38; }
            else if (alt < 65) { baseR = 64; baseG = 70; baseB = 54; }
            else { baseR = 100; baseG = 95; baseB = 85; }
          }

          const shade = 0.5 + ndotl * 0.75;
          r = Math.min(255, Math.floor(baseR * shade));
          g = Math.min(255, Math.floor(baseG * shade));
          b = Math.min(255, Math.floor(baseB * shade));

          // Subtle contour lines
          if (Math.abs(alt % 20) < 1.2) {
            r = Math.floor(r * 0.82);
            g = Math.floor(g * 0.82);
            b = Math.floor(b * 0.82);
          }
        }

        const pIdx = idx * 4;
        data[pIdx] = r;
        data[pIdx + 1] = g;
        data[pIdx + 2] = b;
        data[pIdx + 3] = 255;
      }
    }

    offCtx.putImageData(imgData, 0, 0);
    this.hillshadeCanvas = off;
  }

  _updateReadout() {
    if (!this.cursorReadoutEl || !this.gameState || !this.canvas) return;
    const mapData = this.gameState.getTacticalMapData();
    if (!mapData) return;

    if (this.mouseCanvasPos.x < 0 || this.mouseCanvasPos.y < 0) {
      this.cursorReadoutEl.textContent = `ZOOM: ${Math.round(this.zoom * 100)}%`;
      return;
    }

    const w = this.canvas.width;
    const h = this.canvas.height;
    const bounds = mapData.bounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 };
    const maxExtent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minZ), Math.abs(bounds.maxZ)) * 1.15;

    // Convert mouse to world
    const rawX = (this.mouseCanvasPos.x - this.panOffset.x - w * 0.5) / this.zoom + w * 0.5;
    const rawY = (this.mouseCanvasPos.y - this.panOffset.y - h * 0.5) / this.zoom + h * 0.5;

    const wx = ((rawX - w * 0.5) / (w * 0.44)) * maxExtent;
    const wz = ((rawY - h * 0.5) / (h * 0.44)) * maxExtent;

    const t = getTerrainAt(wx, wz);
    const elev = t ? (t.rawHeight !== undefined ? t.rawHeight : t.height) : 0;

    const xSign = wx >= 0 ? '+' : '';
    const zSign = wz >= 0 ? '+' : '';

    this.cursorReadoutEl.textContent = `CURSOR: X: ${xSign}${Math.round(wx)}m, Z: ${zSign}${Math.round(wz)}m | ELEV: ${elev.toFixed(1)}m | ZOOM: ${Math.round(this.zoom * 100)}%`;
  }

  open({ vehicleType = 'tank', gameState = null, onDeploy = null, onChangeVehicle = null }) {
    if (gameState) this.gameState = gameState;
    if (onDeploy) this.onDeploy = onDeploy;
    if (onChangeVehicle) this.onChangeVehicle = onChangeVehicle;

    this.selectedVehicle = vehicleType || 'tank';
    this.modalEl.classList.remove('hidden');

    this._resizeCanvas();

    // Auto-select the first valid spawn point for this vehicle
    const points = (this.gameState && typeof this.gameState.getSpawnPoints === 'function')
      ? this.gameState.getSpawnPoints(this.selectedVehicle, 'player')
      : [];
    const validSp = points.find(p => p.isValidForVehicle) || points[0];
    this.selectedSpawnPointId = validSp ? validSp.id : null;

    // Build hillshade for active map
    const mapData = this.gameState ? this.gameState.getTacticalMapData() : null;
    if (mapData) {
      this._buildHillshadeCanvas(mapData);
      const nameEl = this.modalEl.querySelector('#spawn-map-display-name');
      if (nameEl) {
        const isFa = (i18n.lang === 'fa');
        nameEl.textContent = (isFa && mapData.nameFa) ? mapData.nameFa : (mapData.name || 'OPERATIONAL THEATER');
      }
    }

    this.updateVehicleCard();
    this.renderSpawnCards();
    if (this.ctx) this._startRenderLoop();
  }

  hide() {
    this.modalEl.classList.add('hidden');
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  isVisible() {
    return this.modalEl && !this.modalEl.classList.contains('hidden');
  }

  setVehicle(vehicleType) {
    this.selectedVehicle = vehicleType;
    const points = this.gameState.getSpawnPoints(this.selectedVehicle, 'player');
    const currentSp = points.find(p => p.id === this.selectedSpawnPointId);
    if (!currentSp || !currentSp.isValidForVehicle) {
      const validSp = points.find(p => p.isValidForVehicle) || points[0];
      this.selectedSpawnPointId = validSp ? validSp.id : null;
    }
    this.updateVehicleCard();
    this.renderSpawnCards();
  }

  selectSpawnPoint(spawnPointId) {
    const points = this.gameState.getSpawnPoints(this.selectedVehicle, 'player');
    const sp = points.find(p => p.id === spawnPointId);
    if (!sp) return;

    if (!sp.isValidForVehicle) {
      soundManager.playHitArmor();
      return;
    }

    soundManager.playClick();
    this.selectedSpawnPointId = spawnPointId;
    this.renderSpawnCards();
  }

  confirmDeploy() {
    if (!this.selectedSpawnPointId) {
      soundManager.playHitArmor();
      return;
    }

    const points = this.gameState.getSpawnPoints(this.selectedVehicle, 'player');
    const sp = points.find(p => p.id === this.selectedSpawnPointId);
    if (!sp || !sp.isValidForVehicle) {
      soundManager.playHitArmor();
      return;
    }

    this.hide();

    if (this.onDeploy) {
      this.onDeploy({
        vehicleType: this.selectedVehicle,
        spawnPointId: sp.id,
        spawnMode: sp.spawnMode
      });
    }
  }

  updateVehicleCard() {
    const vType = this.selectedVehicle;
    const spec = (unitsConfig.units && unitsConfig.units[vType]) || {};
    const domain = (spec.domain) || ((vType === 'fighter' || vType === 'bomber') ? 'air' : ((vType === 'ship') ? 'sea' : 'land'));

    const icons = {
      fighter: '✈️',
      bomber: '💣',
      tank: '🛡️',
      ship: '🚢',
      sam_medium: '📡',
      sam_long: '🚀'
    };

    const titles = {
      fighter: 'F-35B LIGHTNING II',
      bomber: 'B-52 STRATOFORTRESS',
      tank: 'LEOPARD 2A7V MAIN BATTLE TANK',
      ship: 'GERARD CALLENBURGH DESTROYER',
      sam_medium: 'MIM-104 PATRIOT SAM',
      sam_long: 'S-400 TRIUMF AIR DEFENSE'
    };

    const loadouts = {
      fighter: '20mm Cannon • AIM-9 Sidewinder • AIM-120 AMRAAM • GBU-12 / Mk 84 Bombs',
      bomber: 'Internal Bomb Bay • 24x Mk 82 500lb / AGM-86 Cruise Missiles',
      tank: '120mm Smoothbore Gun • APFSDS-T • HEAT-MP • Coaxial 7.62mm MG',
      ship: 'Dual 128mm Naval Turrets • Harpoon ASM • 40mm Bofors AA • CIWS',
      sam_medium: '4-Cell Canister Launcher • MIM-104 Radar Interceptors (110m Umbrella)',
      sam_long: '4-Tube Heavy Launcher • 48N6E3 Strategic Interceptors (160m Umbrella)'
    };

    const iconEl = this.modalEl.querySelector('#spawn-vehicle-icon');
    const titleEl = this.modalEl.querySelector('#spawn-vehicle-title');
    const domainEl = this.modalEl.querySelector('#spawn-vehicle-domain');
    const factionEl = this.modalEl.querySelector('#spawn-vehicle-faction');
    const loadoutEl = this.modalEl.querySelector('#spawn-vehicle-loadout');

    if (iconEl) iconEl.textContent = icons[vType] || '🛡️';
    if (titleEl) titleEl.textContent = titles[vType] || spec.name || vType.toUpperCase();
    if (domainEl) {
      domainEl.textContent = domain.toUpperCase();
      domainEl.className = `spawn-domain-badge domain-${domain}`;
    }
    if (factionEl) {
      const fact = (this.gameState && this.gameState.playerFaction) ? this.gameState.playerFaction.toUpperCase() : 'USA';
      factionEl.textContent = `OPERATOR FACTION: ${fact}`;
    }
    if (loadoutEl) {
      loadoutEl.textContent = loadouts[vType] || 'Standard Military Configuration';
    }

    const tixEl = this.modalEl.querySelector('#spawn-player-tickets');
    if (tixEl && this.gameState && this.gameState.teamTickets) {
      tixEl.textContent = String(this.gameState.teamTickets.player || 2000);
    }
  }

  renderSpawnCards() {
    if (!this.spawnCardsContainer || !this.gameState || typeof this.gameState.getSpawnPoints !== 'function') return;
    this.spawnCardsContainer.innerHTML = '';

    const points = this.gameState.getSpawnPoints(this.selectedVehicle, 'player');

    const countEl = this.modalEl.querySelector('#spawn-list-count');
    if (countEl) {
      const validCount = points.filter(p => p.isValidForVehicle).length;
      countEl.textContent = `${validCount} / ${points.length} AVAILABLE`;
    }

    for (const sp of points) {
      const isSelected = (sp.id === this.selectedSpawnPointId);
      const isCompat = sp.isValidForVehicle;

      const card = document.createElement('div');
      card.className = `spawn-card ${isSelected ? 'active' : ''} ${!isCompat ? 'incompatible' : ''}`;
      card.setAttribute('data-id', sp.id);

      const statusBadge = isCompat
        ? `<span class="spawn-badge-ready">${i18n.t('readyToDeploy') || 'READY'}</span>`
        : `<span class="spawn-badge-incompatible">${i18n.t('incompatibleSpawn') || 'INCOMPATIBLE'}</span>`;

      const localizedName = (i18n.lang === 'fa' && sp.nameFa) ? sp.nameFa : sp.name;
      const localizedBase = (i18n.lang === 'fa' && sp.baseNameFa) ? sp.baseNameFa : sp.baseName;

      card.innerHTML = `
        <div class="spawn-card-left">
          <div class="spawn-card-radio ${isSelected ? 'checked' : ''}"></div>
          <span class="spawn-card-icon">${sp.icon || '📍'}</span>
          <div class="spawn-card-meta">
            <div class="spawn-card-name-row">
              <span class="spawn-card-name">${localizedName}</span>
              ${statusBadge}
            </div>
            <span class="spawn-card-base">${localizedBase}</span>
            <span class="spawn-card-desc">${sp.description || ''}</span>
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectSpawnPoint(sp.id);
      });

      this.spawnCardsContainer.appendChild(card);
    }
  }

  _startRenderLoop() {
    const render = () => {
      if (!this.isVisible()) return;
      this.pulsePhase += 0.04;
      this._drawTacticalMap();
      this.animationFrameId = requestAnimationFrame(render);
    };
    render();
  }

  _updateHoverState() {
    if (!this.gameState || !this.canvas) return;
    const mapData = this.gameState.getTacticalMapData();
    if (!mapData) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const bounds = mapData.bounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 };
    const maxExtent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minZ), Math.abs(bounds.maxZ)) * 1.15;

    const worldToCanvas = (wx, wz) => {
      const rawX = w * 0.5 + (wx / maxExtent) * (w * 0.44);
      const rawY = h * 0.5 + (wz / maxExtent) * (h * 0.44);
      return {
        x: this.panOffset.x + (rawX - w * 0.5) * this.zoom + w * 0.5,
        y: this.panOffset.y + (rawY - h * 0.5) * this.zoom + h * 0.5
      };
    };

    let foundSpId = null;
    let foundStructId = null;

    // Check spawn points (hitbox radius 24px)
    for (const sp of mapData.playerSpawns) {
      const c = worldToCanvas(sp.position.x, sp.position.z);
      const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
      if (d <= 24) {
        foundSpId = sp.id;
        break;
      }
    }

    // Check structures if not on spawn point (hitbox radius 16px)
    if (!foundSpId) {
      for (const st of mapData.structures) {
        const c = worldToCanvas(st.position.x, st.position.z);
        const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
        if (d <= 16) {
          foundStructId = st.id;
          break;
        }
      }
    }

    this.hoveredSpawnPointId = foundSpId;
    this.hoveredStructureId = foundStructId;

    if (foundSpId) {
      const sp = mapData.playerSpawns.find(p => p.id === foundSpId);
      this.canvas.style.cursor = (sp && sp.isValidForVehicle) ? 'pointer' : 'not-allowed';
    } else if (foundStructId) {
      this.canvas.style.cursor = 'help';
    } else {
      this.canvas.style.cursor = this.isDragging ? 'grabbing' : 'crosshair';
    }
  }

  _drawTacticalMap() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.clearRect(0, 0, w, h);

    // 1. Deep Space Void Background
    ctx.fillStyle = '#040910';
    ctx.fillRect(0, 0, w, h);

    const mapData = this.gameState.getTacticalMapData();
    if (!mapData) return;

    const bounds = mapData.bounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 };
    const maxExtent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minZ), Math.abs(bounds.maxZ)) * 1.15;

    const worldToCanvas = (wx, wz) => {
      const rawX = w * 0.5 + (wx / maxExtent) * (w * 0.44);
      const rawY = h * 0.5 + (wz / maxExtent) * (h * 0.44);
      return {
        x: this.panOffset.x + (rawX - w * 0.5) * this.zoom + w * 0.5,
        y: this.panOffset.y + (rawY - h * 0.5) * this.zoom + h * 0.5
      };
    };

    // 2. Draw Topographic Hillshade Relief Layer
    if (this.hillshadeCanvas) {
      const tl = worldToCanvas(bounds.minX, bounds.minZ);
      const br = worldToCanvas(bounds.maxX, bounds.maxZ);
      const reliefW = br.x - tl.x;
      const reliefH = br.y - tl.y;

      ctx.save();
      // Clip to circular or rectangular bounds
      if (bounds.type === 'circle') {
        const center = worldToCanvas(0, 0);
        const radiusPx = (bounds.radius / maxExtent) * (w * 0.44) * this.zoom;
        ctx.beginPath();
        ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
        ctx.clip();
      } else {
        ctx.beginPath();
        ctx.rect(tl.x, tl.y, reliefW, reliefH);
        ctx.clip();
      }

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.hillshadeCanvas, tl.x, tl.y, reliefW, reliefH);
      ctx.restore();
    }

    // 3. Tactical Coordinate Grid Lines
    ctx.strokeStyle = 'rgba(0, 255, 204, 0.08)';
    ctx.lineWidth = 1;
    const gridCols = 8;
    const gridRows = 8;
    for (let i = 1; i < gridCols; i++) {
      const gx = this.panOffset.x + ((w / gridCols) * i - w * 0.5) * this.zoom + w * 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let j = 1; j < gridRows; j++) {
      const gy = this.panOffset.y + ((h / gridRows) * j - h * 0.5) * this.zoom + h * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Grid Sector Labels (A1 - H8)
    ctx.fillStyle = 'rgba(0, 255, 204, 0.22)';
    ctx.font = '10px monospace';
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    for (let i = 0; i < gridCols; i++) {
      const gx = this.panOffset.x + ((w / gridCols) * (i + 0.5) - w * 0.5) * this.zoom + w * 0.5;
      if (gx >= 0 && gx <= w) {
        ctx.fillText(letters[i], gx - 4, 16);
      }
    }
    for (let j = 0; j < gridRows; j++) {
      const gy = this.panOffset.y + ((h / gridRows) * (j + 0.5) - h * 0.5) * this.zoom + h * 0.5;
      if (gy >= 0 && gy <= h) {
        ctx.fillText(String(j + 1), 6, gy + 4);
      }
    }

    // 4. Combat Boundary Ring / Box
    ctx.strokeStyle = 'rgba(255, 179, 0, 0.5)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([8, 6]);

    if (bounds.type === 'circle') {
      const center = worldToCanvas(0, 0);
      const radiusPx = (bounds.radius / maxExtent) * (w * 0.44) * this.zoom;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const tl = worldToCanvas(bounds.minX, bounds.minZ);
      const br = worldToCanvas(bounds.maxX, bounds.maxZ);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
    ctx.setLineDash([]);

    // 5. Draw Runways (Paved Surface & Centerline)
    for (const base of mapData.bases) {
      if (base.runway) {
        const r = base.runway;
        const p1 = worldToCanvas(r.start.x, r.start.z);
        const p2 = worldToCanvas(r.end.x, r.end.z);
        const isPlayer = (base.team === 'player');

        // Paved tarmac surface
        ctx.strokeStyle = isPlayer ? 'rgba(0, 220, 255, 0.5)' : 'rgba(255, 60, 60, 0.5)';
        ctx.lineWidth = Math.max(6, 12 * this.zoom);
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // White centerline stripes
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, 1.8 * this.zoom);
        ctx.setLineDash([5 * this.zoom, 5 * this.zoom]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 6. Known Enemy Air-Defense Threat Rings (SAM Coverage)
    for (const st of mapData.structures) {
      if (st.team === 'enemy' && st.type === 'sam' && !st.isDestroyed) {
        const center = worldToCanvas(st.position.x, st.position.z);
        // Engagement radius in simulation units (default 260m)
        const samRadiusSim = st.threatRadius || 260.0;
        const radiusPx = (samRadiusSim / maxExtent) * (w * 0.44) * this.zoom;

        const pulseR = radiusPx + Math.sin(this.pulsePhase) * (2.5 * this.zoom);

        // Translucent threat fill
        const radGrad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, pulseR);
        radGrad.addColorStop(0, 'rgba(255, 40, 40, 0.22)');
        radGrad.addColorStop(0.7, 'rgba(255, 40, 40, 0.12)');
        radGrad.addColorStop(1, 'rgba(255, 20, 20, 0.02)');
        ctx.fillStyle = radGrad;
        ctx.beginPath();
        ctx.arc(center.x, center.y, pulseR, 0, Math.PI * 2);
        ctx.fill();

        // Dashed threat ring perimeter
        ctx.strokeStyle = 'rgba(255, 60, 60, 0.75)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(center.x, center.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Threat Label along top edge of ring
        ctx.fillStyle = '#ff6666';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`⚠️ SAM ENGAGEMENT ZONE (${samRadiusSim}m)`, center.x, center.y - pulseR - 4);
      }
    }

    // 7. Tactical Distance Rings from Selected Spawn Point
    const activeSp = mapData.playerSpawns.find(p => p.id === this.selectedSpawnPointId);
    if (activeSp && activeSp.position) {
      const spCanvas = worldToCanvas(activeSp.position.x, activeSp.position.z);
      const ringDistancesSim = [250, 500, 750, 1000];

      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);

      for (const distSim of ringDistancesSim) {
        const rPx = (distSim / maxExtent) * (w * 0.44) * this.zoom;
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(spCanvas.x, spCanvas.y, rPx, 0, Math.PI * 2);
        ctx.stroke();

        // Distance tag
        ctx.fillStyle = 'rgba(0, 229, 255, 0.45)';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${distSim}m (${(distSim * 0.01).toFixed(1)} km)`, spCanvas.x, spCanvas.y - rPx - 3);
      }
      ctx.setLineDash([]);
    }

    // 8. Static Objectives & Ground Targets (16 total: 8 friendly, 8 hostile)
    for (const st of mapData.structures) {
      const pos = worldToCanvas(st.position.x, st.position.z);
      const isPlayer = (st.team === 'player');
      const isHovered = (st.id === this.hoveredStructureId);

      if (st.isDestroyed) {
        // Destroyed: Grey cross
        ctx.strokeStyle = 'rgba(120, 130, 140, 0.7)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(pos.x - 5, pos.y - 5);
        ctx.lineTo(pos.x + 5, pos.y + 5);
        ctx.moveTo(pos.x + 5, pos.y - 5);
        ctx.lineTo(pos.x - 5, pos.y + 5);
        ctx.stroke();
      } else {
        ctx.fillStyle = isPlayer ? '#00e5ff' : '#ff4444';
        ctx.strokeStyle = isPlayer ? 'rgba(0, 229, 255, 0.7)' : 'rgba(255, 68, 68, 0.7)';
        ctx.lineWidth = isHovered ? 2.5 : 1.5;

        // Custom tactical symbol per structure type
        if (st.type === 'radar') {
          // Radar dish / antenna symbol
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (st.type === 'sam') {
          // Diamond with inner missile triangle
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 6);
          ctx.lineTo(pos.x + 6, pos.y);
          ctx.lineTo(pos.x, pos.y + 6);
          ctx.lineTo(pos.x - 6, pos.y);
          ctx.closePath();
          ctx.stroke();
          ctx.fill();
        } else if (st.type === 'depot' || st.type === 'hangar') {
          // Square with corner accents
          ctx.strokeRect(pos.x - 5, pos.y - 5, 10, 10);
          ctx.fillRect(pos.x - 3, pos.y - 3, 6, 6);
        } else {
          // Bunker / Pier triangle
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 5);
          ctx.lineTo(pos.x + 5, pos.y + 5);
          ctx.lineTo(pos.x - 5, pos.y + 5);
          ctx.closePath();
          ctx.stroke();
          ctx.fill();
        }

        // Mini HP Bar
        const hpPct = Math.max(0, Math.min(1, st.hp / st.maxHp));
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillRect(pos.x - 10, pos.y - 11, 20, 3);
        ctx.fillStyle = isPlayer ? '#00e5ff' : '#ff4444';
        ctx.fillRect(pos.x - 10, pos.y - 11, 20 * hpPct, 3);

        // Hostile objective label
        if (!isPlayer && isHovered) {
          ctx.fillStyle = '#ffb300';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`TARGET: ${st.type.toUpperCase()}`, pos.x, pos.y + 14);
        }
      }
    }

    // 9. Base Headquarters Markers
    for (const base of mapData.bases) {
      const pos = worldToCanvas(base.position.x, base.position.z);
      const isPlayer = (base.team === 'player');
      const baseColor = isPlayer ? '#00b0ff' : '#ff3344';

      ctx.fillStyle = baseColor;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';

      const localizedName = (i18n.lang === 'fa' && base.nameFa) ? base.nameFa : base.name;
      ctx.fillText(localizedName, pos.x, pos.y - 22);
    }

    // 10. Draw Friendly Spawn Points (Large Clickable Pins)
    for (const sp of mapData.playerSpawns) {
      const pos = worldToCanvas(sp.position.x, sp.position.z);
      const isSelected = (sp.id === this.selectedSpawnPointId);
      const isHovered = (sp.id === this.hoveredSpawnPointId);
      const isCompat = sp.isValidForVehicle;

      // Pulsing Selection Reticle
      if (isSelected) {
        const pulseR = 24 + Math.sin(this.pulsePhase * 1.5) * 4;
        ctx.strokeStyle = '#ffb300';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        // 4 corner targeting brackets
        const bLen = 6;
        ctx.beginPath();
        ctx.moveTo(pos.x - pulseR - bLen, pos.y); ctx.lineTo(pos.x - pulseR + 2, pos.y);
        ctx.moveTo(pos.x + pulseR - 2, pos.y); ctx.lineTo(pos.x + pulseR + bLen, pos.y);
        ctx.moveTo(pos.x, pos.y - pulseR - bLen); ctx.lineTo(pos.x, pos.y - pulseR + 2);
        ctx.moveTo(pos.x, pos.y + pulseR - 2); ctx.lineTo(pos.x, pos.y + pulseR + bLen);
        ctx.stroke();
      }

      // Outer Pin Circle (Radius 16px)
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 16, 0, Math.PI * 2);
      if (isCompat) {
        ctx.fillStyle = isSelected ? 'rgba(255, 179, 0, 0.35)' : (isHovered ? 'rgba(0, 229, 255, 0.35)' : 'rgba(0, 176, 255, 0.22)');
        ctx.strokeStyle = isSelected ? '#ffb300' : (isHovered ? '#ffffff' : '#00b0ff');
      } else {
        ctx.fillStyle = 'rgba(30, 40, 50, 0.45)';
        ctx.strokeStyle = 'rgba(90, 105, 120, 0.4)';
      }
      ctx.lineWidth = isHovered ? 2.8 : 1.8;
      ctx.fill();
      ctx.stroke();

      // Pin Icon
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCompat ? '#ffffff' : 'rgba(150, 165, 180, 0.4)';
      ctx.fillText(sp.icon || '📍', pos.x, pos.y);

      // Pin Label below
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = isCompat ? (isSelected ? '#ffb300' : '#ffffff') : '#64748b';
      const label = (i18n.lang === 'fa' && sp.nameFa) ? sp.nameFa : sp.name;
      ctx.fillText(label, pos.x, pos.y + 26);
    }

    // 11. Rich Tactical Hover Tooltip
    if (this.hoveredSpawnPointId) {
      const sp = mapData.playerSpawns.find(p => p.id === this.hoveredSpawnPointId);
      if (sp) {
        const isFa = (i18n.lang === 'fa');
        this._drawTooltip(this.mouseCanvasPos.x, this.mouseCanvasPos.y, [
          `SPAWN: ${isFa && sp.nameFa ? sp.nameFa : sp.name}`,
          `MODE: ${sp.spawnMode.toUpperCase()}`,
          `BASE: ${isFa && sp.baseNameFa ? sp.baseNameFa : sp.baseName}`,
          `STATUS: ${sp.isValidForVehicle ? (isFa ? 'مجاز • کلیک برای انتخاب' : 'VALID • CLICK TO SELECT') : (isFa ? 'غیرمجاز برای این یگان' : 'INCOMPATIBLE VEHICLE')}`
        ], sp.isValidForVehicle ? '#00e5ff' : '#ff4444');
      }
    } else if (this.hoveredStructureId) {
      const st = mapData.structures.find(s => s.id === this.hoveredStructureId);
      if (st) {
        const isFa = (i18n.lang === 'fa');
        this._drawTooltip(this.mouseCanvasPos.x, this.mouseCanvasPos.y, [
          `TARGET: ${isFa && st.nameFa ? st.nameFa : st.name}`,
          `TYPE: ${st.type.toUpperCase()}`,
          `HP: ${st.hp} / ${st.maxHp} (${st.isDestroyed ? 'DESTROYED' : 'OPERATIONAL'})`,
          `SCORE IMPACT: -${st.points} TICKETS`
        ], st.team === 'player' ? '#00e5ff' : '#ff4444');
      }
    }
  }

  _drawTooltip(cx, cy, lines, accentColor = '#00e5ff') {
    const ctx = this.ctx;
    ctx.font = '11px monospace';
    let maxW = 0;
    for (const line of lines) {
      maxW = Math.max(maxW, ctx.measureText(line).width);
    }

    const boxW = maxW + 24;
    const boxH = lines.length * 17 + 14;
    let tx = cx + 16;
    let ty = cy + 16;

    if (tx + boxW > this.canvas.width) tx = cx - boxW - 12;
    if (ty + boxH > this.canvas.height) ty = cy - boxH - 12;

    ctx.fillStyle = 'rgba(6, 12, 20, 0.95)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1;
    ctx.fillRect(tx, ty, boxW, boxH);
    ctx.strokeRect(tx, ty, boxW, boxH);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = (i === 0) ? accentColor : (i === lines.length - 1 ? '#ffcc00' : '#d0e0f0');
      ctx.fillText(lines[i], tx + 12, ty + 9 + i * 17);
    }
  }
}
