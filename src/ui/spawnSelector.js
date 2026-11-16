/**
 * SpawnSelector (War Thunder-Style Tactical Spawn Selection Screen)
 * Interactive top-down tactical map, domain-validated base spawn points,
 * base structures status, and deployment controls.
 */

import { i18n } from './i18n.js';
import { soundManager } from './audio.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };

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

    this.modalEl = null;
    this.canvas = null;
    this.ctx = null;
    this.spawnCardsContainer = null;
    this.vehiclePreviewEl = null;
    this.btnDeploy = null;
    this.btnChangeVehicle = null;
    this.btnCancel = null;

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
            <div class="flow-step-breadcrumb" style="margin-bottom: 8px;">
              <span class="step-chip completed" data-i18n="stepSetup">1 Setup</span>
              <span class="step-divider">──</span>
              <span class="step-chip completed" data-i18n="stepVehicle">2 Vehicle</span>
              <span class="step-divider">──</span>
              <span class="step-chip completed" data-i18n="stepLoadout">3 Loadout</span>
              <span class="step-divider">──</span>
              <span class="step-chip active" data-i18n="stepSpawn">4 Spawn</span>
            </div>
            <span class="spawn-header-badge">WAR THUNDER TACTICAL DEPLOYMENT</span>
            <h2 class="spawn-header-title" data-i18n="spawnSelectionTitle">TACTICAL DEPLOYMENT • SPAWN SELECTION</h2>
            <p class="spawn-header-subtitle" data-i18n="spawnSelectionSubtitle">Select a staging point on the tactical map to deploy your combat vehicle</p>
          </div>
          <div class="spawn-header-right">
            <div class="spawn-tickets-pill">
              <span class="tix-label">REINFORCEMENTS:</span>
              <span class="tix-val" id="spawn-player-tickets">2000</span>
            </div>
          </div>
        </div>

        <div class="spawn-select-body">
          <!-- Left: Top-Down Tactical Map Canvas -->
          <div class="spawn-map-panel">
            <div class="spawn-canvas-wrapper">
              <canvas id="spawn-tactical-canvas" width="560" height="560"></canvas>
              <div class="spawn-map-compass">
                <span class="compass-n">N</span>
                <span class="compass-e">E</span>
                <span class="compass-s">S</span>
                <span class="compass-w">W</span>
              </div>
              <div class="spawn-map-legend">
                <div class="legend-item"><span class="legend-dot dot-player"></span> <span data-i18n="friendlyBases">Friendly Bases</span></div>
                <div class="legend-item"><span class="legend-dot dot-enemy"></span> <span data-i18n="hostileBases">Hostile Bases</span></div>
                <div class="legend-item"><span class="legend-dot dot-selected"></span> <span>Active Spawn</span></div>
                <div class="legend-item"><span class="legend-dot dot-structure"></span> <span data-i18n="structuresLabel">Structures</span></div>
              </div>
            </div>
            <div class="spawn-map-hint">Click a friendly spawn point pin on the tactical map or list to select</div>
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
                  <div class="spawn-vehicle-loadout" id="spawn-vehicle-loadout">75mm Ballistic Cannon • Coaxial MG</div>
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
              </div>
              <div class="spawn-cards-list" id="spawn-cards-list">
                <!-- Dynamically populated cards -->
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
  }

  _bindEvents() {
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
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.mouseCanvasPos = { x: -1, y: -1 };
      this.hoveredSpawnPointId = null;
      this.hoveredStructureId = null;
    });

    this.canvas.addEventListener('click', (e) => {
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

    // Keyboard shortcut: Space or Enter deploys
    window.addEventListener('keydown', (e) => {
      if (this.isVisible() && (e.code === 'Space' || e.code === 'Enter')) {
        if (!e.repeat) {
          e.preventDefault();
          this.confirmDeploy();
        }
      }
    });
  }

  open({ vehicleType = 'tank', gameState = null, onDeploy = null, onChangeVehicle = null }) {
    if (gameState) this.gameState = gameState;
    if (onDeploy) this.onDeploy = onDeploy;
    if (onChangeVehicle) this.onChangeVehicle = onChangeVehicle;

    this.selectedVehicle = vehicleType || 'tank';
    this.modalEl.classList.remove('hidden');

    // Auto-select the first valid spawn point for this vehicle
    const points = (this.gameState && typeof this.gameState.getSpawnPoints === 'function')
      ? this.gameState.getSpawnPoints(this.selectedVehicle, 'player')
      : [];
    const validSp = points.find(p => p.isValidForVehicle) || points[0];
    this.selectedSpawnPointId = validSp ? validSp.id : null;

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

    // Refresh tickets display
    const tixEl = this.modalEl.querySelector('#spawn-player-tickets');
    if (tixEl && this.gameState && this.gameState.teamTickets) {
      tixEl.textContent = String(this.gameState.teamTickets.player || 2000);
    }
  }

  renderSpawnCards() {
    if (!this.spawnCardsContainer || !this.gameState || typeof this.gameState.getSpawnPoints !== 'function') return;
    this.spawnCardsContainer.innerHTML = '';

    const points = this.gameState.getSpawnPoints(this.selectedVehicle, 'player');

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
      this.pulsePhase += 0.05;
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

    const worldToCanvas = (wx, wz) => ({
      x: w * 0.5 + (wx / maxExtent) * (w * 0.44),
      y: h * 0.5 + (wz / maxExtent) * (h * 0.44)
    });

    let foundSpId = null;
    let foundStructId = null;

    // Check spawn points
    for (const sp of mapData.playerSpawns) {
      const c = worldToCanvas(sp.position.x, sp.position.z);
      const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
      if (d <= 20) {
        foundSpId = sp.id;
        break;
      }
    }

    // Check structures if not on spawn point
    if (!foundSpId) {
      for (const st of mapData.structures) {
        const c = worldToCanvas(st.position.x, st.position.z);
        const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
        if (d <= 14) {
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
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  _drawTacticalMap() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.clearRect(0, 0, w, h);

    // 1. Radar Screen Dark Background
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.52);
    bgGrad.addColorStop(0, '#0a121a');
    bgGrad.addColorStop(0.7, '#060c12');
    bgGrad.addColorStop(1, '#030609');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const mapData = this.gameState.getTacticalMapData();
    if (!mapData) return;

    const bounds = mapData.bounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 };
    const maxExtent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minZ), Math.abs(bounds.maxZ)) * 1.15;

    const worldToCanvas = (wx, wz) => ({
      x: w * 0.5 + (wx / maxExtent) * (w * 0.44),
      y: h * 0.5 + (wz / maxExtent) * (h * 0.44)
    });

    // 2. Tactical Coordinate Grid
    ctx.strokeStyle = 'rgba(0, 255, 204, 0.08)';
    ctx.lineWidth = 1;
    const gridCols = 8;
    for (let i = 1; i < gridCols; i++) {
      const gx = (w / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();

      const gy = (h / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Grid Labels (A1-H8)
    ctx.fillStyle = 'rgba(0, 255, 204, 0.25)';
    ctx.font = '10px monospace';
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    for (let i = 0; i < gridCols; i++) {
      ctx.fillText(letters[i], (w / gridCols) * i + 6, 14);
      ctx.fillText(String(i + 1), 6, (h / gridCols) * i + 14);
    }

    // 3. Combat Boundary Box / Ring
    ctx.strokeStyle = 'rgba(255, 179, 0, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);

    if (bounds.type === 'circle') {
      const radiusPx = (bounds.radius / maxExtent) * (w * 0.44);
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const tl = worldToCanvas(bounds.minX, bounds.minZ);
      const br = worldToCanvas(bounds.maxX, bounds.maxZ);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
    ctx.setLineDash([]);

    // 4. Draw Runways (Tactical Airfield Strips)
    for (const base of mapData.bases) {
      if (base.runway) {
        const r = base.runway;
        const p1 = worldToCanvas(r.start.x, r.start.z);
        const p2 = worldToCanvas(r.end.x, r.end.z);
        const isPlayer = (base.team === 'player');

        // Paved runway surface
        ctx.strokeStyle = isPlayer ? 'rgba(0, 220, 255, 0.45)' : 'rgba(255, 60, 60, 0.45)';
        ctx.lineWidth = 10;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // White centerline stripes
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 5. Draw Structures (Radar, SAM, Depots, Hangars, Bunkers, Piers)
    for (const st of mapData.structures) {
      const pos = worldToCanvas(st.position.x, st.position.z);
      const isPlayer = (st.team === 'player');
      const isHovered = (st.id === this.hoveredStructureId);

      if (st.isDestroyed) {
        // Destroyed: small gray X
        ctx.strokeStyle = 'rgba(120, 130, 140, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pos.x - 4, pos.y - 4);
        ctx.lineTo(pos.x + 4, pos.y + 4);
        ctx.moveTo(pos.x + 4, pos.y - 4);
        ctx.lineTo(pos.x - 4, pos.y + 4);
        ctx.stroke();
      } else {
        // Active structure: icon/shape with team color
        ctx.fillStyle = isPlayer ? '#00e5ff' : '#ff4444';
        ctx.strokeStyle = isPlayer ? 'rgba(0, 229, 255, 0.5)' : 'rgba(255, 68, 68, 0.5)';
        ctx.lineWidth = isHovered ? 2 : 1;

        if (st.type === 'radar') {
          // Circle with inner dot
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (st.type === 'sam') {
          // Diamond shape
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 5);
          ctx.lineTo(pos.x + 5, pos.y);
          ctx.lineTo(pos.x, pos.y + 5);
          ctx.lineTo(pos.x - 5, pos.y);
          ctx.closePath();
          ctx.stroke();
          ctx.fill();
        } else if (st.type === 'depot' || st.type === 'hangar') {
          // Square box
          ctx.strokeRect(pos.x - 4, pos.y - 4, 8, 8);
          ctx.fillRect(pos.x - 2.5, pos.y - 2.5, 5, 5);
        } else {
          // Triangle bunker / pier
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 4);
          ctx.lineTo(pos.x + 4, pos.y + 4);
          ctx.lineTo(pos.x - 4, pos.y + 4);
          ctx.closePath();
          ctx.stroke();
          ctx.fill();
        }

        // Mini HP Bar above structure
        const hpPct = Math.max(0, Math.min(1, st.hp / st.maxHp));
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(pos.x - 8, pos.y - 8, 16, 2.5);
        ctx.fillStyle = isPlayer ? '#00e5ff' : '#ff4444';
        ctx.fillRect(pos.x - 8, pos.y - 8, 16 * hpPct, 2.5);
      }
    }

    // 6. Draw Bases (Headquarters & Zone Centers)
    for (const base of mapData.bases) {
      const pos = worldToCanvas(base.position.x, base.position.z);
      const isPlayer = (base.team === 'player');
      const baseColor = isPlayer ? '#00b0ff' : '#ff3344';

      ctx.fillStyle = baseColor;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';

      const localizedName = (i18n.lang === 'fa' && base.nameFa) ? base.nameFa : base.name;
      ctx.fillText(localizedName, pos.x, pos.y - 18);
    }

    // 7. Draw Friendly Spawn Points (Interactive Pins)
    for (const sp of mapData.playerSpawns) {
      const pos = worldToCanvas(sp.position.x, sp.position.z);
      const isSelected = (sp.id === this.selectedSpawnPointId);
      const isHovered = (sp.id === this.hoveredSpawnPointId);
      const isCompat = sp.isValidForVehicle;

      // Pulsing Selection Reticle
      if (isSelected) {
        const pulseR = 18 + Math.sin(this.pulsePhase) * 3;
        ctx.strokeStyle = '#ffb300';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        // Targeting brackets
        ctx.beginPath();
        ctx.moveTo(pos.x - pulseR - 4, pos.y); ctx.lineTo(pos.x - pulseR + 2, pos.y);
        ctx.moveTo(pos.x + pulseR - 2, pos.y); ctx.lineTo(pos.x + pulseR + 4, pos.y);
        ctx.moveTo(pos.x, pos.y - pulseR - 4); ctx.lineTo(pos.x, pos.y - pulseR + 2);
        ctx.moveTo(pos.x, pos.y + pulseR - 2); ctx.lineTo(pos.x, pos.y + pulseR + 4);
        ctx.stroke();
      }

      // Outer pin circle
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
      if (isCompat) {
        ctx.fillStyle = isSelected ? 'rgba(255, 179, 0, 0.25)' : 'rgba(0, 176, 255, 0.25)';
        ctx.strokeStyle = isSelected ? '#ffb300' : (isHovered ? '#ffffff' : '#00b0ff');
      } else {
        ctx.fillStyle = 'rgba(40, 50, 60, 0.4)';
        ctx.strokeStyle = 'rgba(100, 115, 130, 0.4)';
      }
      ctx.lineWidth = isHovered ? 2.5 : 1.5;
      ctx.fill();
      ctx.stroke();

      // Pin Icon
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCompat ? '#ffffff' : 'rgba(160, 170, 180, 0.5)';
      ctx.fillText(sp.icon || '📍', pos.x, pos.y);

      // Label below pin
      ctx.font = '9px monospace';
      ctx.fillStyle = isCompat ? '#ffffff' : '#8899aa';
      const label = (i18n.lang === 'fa' && sp.nameFa) ? sp.nameFa : sp.name;
      ctx.fillText(label, pos.x, pos.y + 22);
    }

    // 8. Hover Tooltip
    if (this.hoveredSpawnPointId) {
      const sp = mapData.playerSpawns.find(p => p.id === this.hoveredSpawnPointId);
      if (sp) {
        this._drawTooltip(this.mouseCanvasPos.x, this.mouseCanvasPos.y, [
          `SPAWN: ${sp.name}`,
          `MODE: ${sp.spawnMode.toUpperCase()}`,
          `STATUS: ${sp.isValidForVehicle ? 'VALID • CLICK TO SELECT' : 'INCOMPATIBLE VEHICLE'}`
        ], sp.isValidForVehicle ? '#00e5ff' : '#ff4444');
      }
    } else if (this.hoveredStructureId) {
      const st = mapData.structures.find(s => s.id === this.hoveredStructureId);
      if (st) {
        this._drawTooltip(this.mouseCanvasPos.x, this.mouseCanvasPos.y, [
          `TARGET: ${st.name}`,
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

    const boxW = maxW + 20;
    const boxH = lines.length * 16 + 12;
    let tx = cx + 15;
    let ty = cy + 15;

    if (tx + boxW > this.canvas.width) tx = cx - boxW - 10;
    if (ty + boxH > this.canvas.height) ty = cy - boxH - 10;

    ctx.fillStyle = 'rgba(8, 14, 22, 0.95)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1;
    ctx.fillRect(tx, ty, boxW, boxH);
    ctx.strokeRect(tx, ty, boxW, boxH);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = (i === 0) ? accentColor : (i === lines.length - 1 ? '#ffcc00' : '#d0e0f0');
      ctx.fillText(lines[i], tx + 10, ty + 8 + i * 16);
    }
  }
}
