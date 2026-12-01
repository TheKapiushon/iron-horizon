/**
 * TacticalMap - War Thunder Style 2D Top-Down Tactical Map & Cruise Missile Command
 * 
 * ARCHITECTURE RULE:
 * - Pure ES module UI/Canvas component.
 * - Bilingual localization (EN / FA RTL).
 * - Multi-target designation across enemy units & base structures.
 * - Range checking, ammo validation, and coordinated cruise missile strike salvo.
 */

import { i18n } from './i18n.js';
import { soundManager } from './audio.js';
import { Projectile } from '../core/projectile.js';

export class TacticalMap {
  constructor({ wrapper = null, onLaunchSalvo = null } = {}) {
    this.wrapper = wrapper || (typeof document !== 'undefined' ? document.body : null);
    this.onLaunchSalvo = onLaunchSalvo;

    this.visible = false;
    this.gameState = null;
    this.playerUnit = null;

    this.selectedTargets = []; // Array<{ id, type: 'unit'|'structure', name, nameFa, position: {x,y,z}, distance, inRange }>
    this.maxCruiseRange = 180.0; // BGM-109 Tomahawk range in meters

    this.mouseCanvasPos = { x: -1, y: -1 };
    this.hoveredTarget = null;
    this.pulsePhase = 0;
    this.animationFrameId = null;

    // Zoom & Pan state for War Thunder tactical map
    this.zoomLevel = 1.0;
    this.minZoom = 0.5;
    this.maxZoom = 4.0;
    this.panOffset = { x: 0, y: 0 };
    this.isDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.dragDistance = 0;

    if (typeof document !== 'undefined' && this.wrapper) {
      this._createDOM();
      this._bindEvents();
    }
  }

  _createDOM() {
    let modal = this.wrapper.querySelector('#screen-tactical-map-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'screen-tactical-map-modal';
      modal.className = 'tactical-map-modal hidden';
      this.wrapper.appendChild(modal);
    }
    this.modalEl = modal;

    this.modalEl.innerHTML = `
      <style>
        .tactical-map-modal {
          position: fixed;
          inset: 0;
          z-index: 150;
          background: rgba(5, 10, 16, 0.88);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          justify-content: center;
          user-select: none;
          font-family: 'Rajdhani', -apple-system, BlinkMacSystemFont, sans-serif;
          color: #e0f2fe;
          pointer-events: auto !important;
        }
        .tactical-map-modal.hidden {
          display: none !important;
          pointer-events: none !important;
        }
        .tactical-map-card {
          width: 960px;
          max-width: 96vw;
          height: 680px;
          max-height: 94vh;
          background: linear-gradient(135deg, rgba(10, 20, 32, 0.95), rgba(6, 12, 20, 0.98));
          border: 1px solid rgba(0, 255, 204, 0.4);
          box-shadow: 0 0 35px rgba(0, 255, 204, 0.25), inset 0 0 20px rgba(0, 255, 204, 0.05);
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          pointer-events: auto !important;
        }
        .tactical-map-header {
          padding: 14px 22px;
          border-bottom: 1px solid rgba(0, 255, 204, 0.25);
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: rgba(0, 255, 204, 0.04);
        }
        .tac-header-left {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .tac-badge {
          font-size: 11px;
          letter-spacing: 2px;
          font-weight: 700;
          color: #00ffcc;
          text-transform: uppercase;
        }
        .tac-title {
          margin: 0;
          font-size: 20px;
          font-weight: 700;
          letter-spacing: 1.5px;
          color: #ffffff;
        }
        .tac-subtitle {
          margin: 0;
          font-size: 12px;
          color: #94a3b8;
        }
        .tac-close-btn {
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.5);
          color: #fca5a5;
          padding: 6px 14px;
          font-weight: 700;
          font-size: 12px;
          border-radius: 4px;
          cursor: pointer;
          letter-spacing: 1px;
          transition: all 0.2s;
        }
        .tac-close-btn:hover {
          background: rgba(239, 68, 68, 0.35);
          color: #ffffff;
        }
        .tactical-map-body {
          flex: 1;
          display: flex;
          min-height: 0;
        }
        .tac-map-view {
          flex: 1;
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #02060b;
          border-right: 1px solid rgba(0, 255, 204, 0.2);
          overflow: hidden;
        }
        #tactical-strike-canvas {
          display: block;
          max-width: 100%;
          max-height: 100%;
          cursor: crosshair;
          pointer-events: auto !important;
        }
        .tac-compass-n {
          position: absolute;
          top: 8px;
          left: 50%;
          transform: translateX(-50%);
          font-weight: 800;
          font-size: 13px;
          color: #00ffcc;
        }
        .tac-map-legend {
          position: absolute;
          bottom: 10px;
          left: 12px;
          background: rgba(6, 12, 20, 0.85);
          border: 1px solid rgba(0, 255, 204, 0.25);
          padding: 6px 12px;
          border-radius: 4px;
          display: flex;
          gap: 14px;
          font-size: 11px;
          letter-spacing: 0.5px;
        }
        .tac-legend-dot {
          display: inline-block;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          margin-right: 5px;
          vertical-align: middle;
        }
        .dot-ship { background: #38bdf8; box-shadow: 0 0 6px #38bdf8; }
        .dot-target { background: #ef4444; box-shadow: 0 0 6px #ef4444; }
        .dot-range { background: #10b981; }

        /* Right Telemetry & Salvo Panel */
        .tac-side-panel {
          width: 340px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          background: rgba(10, 18, 28, 0.6);
          overflow-y: auto;
        }
        .tac-panel-section {
          background: rgba(15, 25, 40, 0.7);
          border: 1px solid rgba(0, 255, 204, 0.2);
          border-radius: 6px;
          padding: 12px;
        }
        .tac-section-title {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 1.5px;
          color: #00ffcc;
          text-transform: uppercase;
          margin-bottom: 8px;
          display: flex;
          justify-content: space-between;
        }
        .tac-stat-row {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          margin-bottom: 4px;
        }
        .tac-stat-label { color: #94a3b8; }
        .tac-stat-val { color: #ffffff; font-weight: 700; }

        /* Target Cards Container */
        .tac-targets-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: 180px;
          overflow-y: auto;
        }
        .tac-target-card {
          background: rgba(20, 32, 48, 0.8);
          border: 1px solid rgba(0, 255, 204, 0.3);
          border-radius: 4px;
          padding: 6px 10px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 12px;
        }
        .tac-target-card.out-of-range {
          border-color: rgba(239, 68, 68, 0.5);
          background: rgba(40, 15, 20, 0.7);
        }
        .tac-tgt-num {
          background: #00ffcc;
          color: #05141e;
          font-weight: 800;
          font-size: 10px;
          padding: 2px 6px;
          border-radius: 3px;
          margin-right: 6px;
        }
        .tac-target-card.out-of-range .tac-tgt-num {
          background: #ef4444;
          color: #ffffff;
        }
        .tac-tgt-info {
          flex: 1;
          display: flex;
          flex-direction: column;
        }
        .tac-tgt-name {
          font-weight: 700;
          color: #ffffff;
        }
        .tac-tgt-dist {
          font-size: 11px;
          color: #00ffcc;
        }
        .tac-target-card.out-of-range .tac-tgt-dist {
          color: #f87171;
        }
        .tac-tgt-del {
          cursor: pointer;
          color: #94a3b8;
          font-size: 14px;
          font-weight: 700;
          padding: 2px 6px;
        }
        .tac-tgt-del:hover {
          color: #ef4444;
        }

        .tac-missile-counter {
          display: flex;
          align-items: center;
          gap: 3px;
          margin: 0 6px;
          background: rgba(0, 255, 204, 0.08);
          border: 1px solid rgba(0, 255, 204, 0.25);
          border-radius: 4px;
          padding: 2px 5px;
        }
        .tac-count-btn {
          background: rgba(0, 255, 204, 0.2);
          border: 1px solid #00ffcc;
          color: #00ffcc;
          width: 18px;
          height: 18px;
          font-weight: 800;
          font-size: 12px;
          line-height: 14px;
          border-radius: 3px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0;
          user-select: none;
        }
        .tac-count-btn:hover {
          background: #00ffcc;
          color: #05141e;
        }
        .tac-missile-count {
          font-weight: 800;
          font-size: 11px;
          color: #ffffff;
          min-width: 20px;
          text-align: center;
        }

        /* Validity Badge */
        .tac-validity-box {
          padding: 10px;
          border-radius: 6px;
          text-align: center;
          font-weight: 800;
          font-size: 12px;
          letter-spacing: 1px;
          text-transform: uppercase;
        }
        .validity-ready {
          background: rgba(16, 185, 129, 0.18);
          border: 1px solid #10b981;
          color: #34d399;
          box-shadow: 0 0 14px rgba(16, 185, 129, 0.3);
        }
        .validity-out-range {
          background: rgba(239, 68, 68, 0.18);
          border: 1px solid #ef4444;
          color: #f87171;
          box-shadow: 0 0 14px rgba(239, 68, 68, 0.3);
        }
        .validity-reloading {
          background: rgba(245, 158, 11, 0.18);
          border: 1px solid #f59e0b;
          color: #fbbf24;
        }
        .validity-no-ammo {
          background: rgba(239, 68, 68, 0.18);
          border: 1px solid #ef4444;
          color: #fca5a5;
        }
        .validity-select {
          background: rgba(56, 189, 248, 0.12);
          border: 1px solid #38bdf8;
          color: #7dd3fc;
        }

        /* Launch Button */
        .tac-launch-btn {
          background: linear-gradient(135deg, #00ffcc, #059669);
          border: none;
          color: #021a14;
          padding: 14px;
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 2px;
          border-radius: 6px;
          cursor: pointer;
          box-shadow: 0 0 20px rgba(0, 255, 204, 0.4);
          transition: all 0.2s;
          text-transform: uppercase;
        }
        .tac-launch-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 0 30px rgba(0, 255, 204, 0.7);
        }
        .tac-launch-btn:disabled {
          background: #334155;
          color: #64748b;
          cursor: not-allowed;
          box-shadow: none;
        }
      </style>

      <div class="tactical-map-card">
        <div class="tactical-map-header">
          <div class="tac-header-left">
            <span class="tac-badge">WAR THUNDER TACTICAL MAP • CRUISE MISSILE COMMAND</span>
            <h2 class="tac-title" data-i18n="tacticalMapTitle">CRUISE MISSILE STRIKE COORDINATION</h2>
            <p class="tac-subtitle" data-i18n="tacticalMapSubtitle">Designate ground targets and hostile naval units within range on the tactical grid</p>
          </div>
          <button class="tac-close-btn" id="tac-btn-close">CLOSE [TAB / ESC]</button>
        </div>

        <div class="tactical-map-body">
          <div class="tac-map-view">
            <span class="tac-compass-n">N</span>
            <canvas id="tactical-strike-canvas" width="600" height="600"></canvas>
            <div class="tac-map-legend">
              <div><span class="tac-legend-dot dot-ship"></span> <span data-i18n="friendlyVessel">Friendly Ship</span></div>
              <div><span class="tac-legend-dot dot-target"></span> <span data-i18n="strikeTarget">Strike Target</span></div>
              <div><span class="tac-legend-dot dot-range"></span> <span data-i18n="cruiseRange">Tomahawk Range (180m)</span></div>
              <div style="color: #00ffcc; font-weight: 700; margin-left: auto;">[WHEEL] ZOOM &bull; [DRAG] PAN</div>
            </div>
          </div>

          <div class="tac-side-panel">
            <!-- Weapon Status Section -->
            <div class="tac-panel-section">
              <div class="tac-section-title"><span data-i18n="weaponSystem">WEAPON SYSTEM</span> <span id="tac-missile-id">BGM-109</span></div>
              <div class="tac-stat-row"><span class="tac-stat-label">MISSILE TYPE:</span> <span class="tac-stat-val">Tomahawk Cruise</span></div>
              <div class="tac-stat-row"><span class="tac-stat-label">MAX RANGE:</span> <span class="tac-stat-val">180 m</span></div>
              <div class="tac-stat-row"><span class="tac-stat-label">SALVO READY:</span> <span class="tac-stat-val" id="tac-ready-ammo">4 / 4</span></div>
              <div class="tac-stat-row"><span class="tac-stat-label">RESERVE AMMO:</span> <span class="tac-stat-val" id="tac-reserve-ammo">8</span></div>
            </div>

            <!-- Designated Targets Section -->
            <div class="tac-panel-section" style="flex: 1; display: flex; flex-direction: column;">
              <div class="tac-section-title">
                <span data-i18n="designatedTargets">ASSIGNED TARGETS</span>
                <span id="tac-target-count">(0)</span>
              </div>
              <div class="tac-targets-list" id="tac-targets-container">
                <div style="color: #64748b; font-size: 12px; font-style: italic; text-align: center; padding: 20px 0;">
                  Click enemy bases, structures, or vessels on the map to assign cruise missile strike corridors.
                </div>
              </div>
            </div>

            <!-- Launch Validity Badge -->
            <div class="tac-validity-box validity-select" id="tac-validity-badge">
              SELECT TARGET(S) ON MAP
            </div>

            <!-- Launch Action Button -->
            <button class="tac-launch-btn" id="tac-btn-launch" disabled>
              LAUNCH SALVO (SPACE / LMB)
            </button>
          </div>
        </div>
      </div>
    `;

    this.canvas = this.modalEl.querySelector('#tactical-strike-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.targetsContainer = this.modalEl.querySelector('#tac-targets-container');
    this.validityBadge = this.modalEl.querySelector('#tac-validity-badge');
    this.btnLaunch = this.modalEl.querySelector('#tac-btn-launch');
    this.btnClose = this.modalEl.querySelector('#tac-btn-close');
  }

  _bindEvents() {
    if (this.btnClose) {
      this.btnClose.addEventListener('click', () => {
        soundManager.playClick();
        this.close();
      });
    }

    if (this.btnLaunch) {
      this.btnLaunch.addEventListener('click', () => {
        this.launchSalvo();
      });
    }

    if (this.canvas) {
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
        this.hoveredTarget = null;
      });

      this.canvas.addEventListener('click', (e) => {
        if (this.dragDistance > 6) {
          // Suppress target selection click when dragging/panning
          return;
        }
        if (this.hoveredTarget) {
          const isMulti = Boolean(e.shiftKey || e.ctrlKey);
          this.selectTarget(this.hoveredTarget, isMulti);
        }
      });

      // Mouse wheel zoom centered on cursor
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        const mouseX = (e.clientX - rect.left) * scaleX;
        const mouseY = (e.clientY - rect.top) * scaleY;
        this.handleWheelZoom(e.deltaY, mouseX, mouseY);
      }, { passive: false });

      // Drag to pan map
      this.canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0 || e.button === 2) {
          this.isDragging = true;
          this.dragStart = { x: e.clientX, y: e.clientY };
          this.dragDistance = 0;
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (this.isDragging && this.visible) {
          const dx = e.clientX - this.dragStart.x;
          const dy = e.clientY - this.dragStart.y;
          this.dragDistance += Math.hypot(dx, dy);
          this.panOffset.x += dx;
          this.panOffset.y += dy;
          this.dragStart = { x: e.clientX, y: e.clientY };
          this._updateHoverState();
        }
      });

      window.addEventListener('mouseup', () => {
        this.isDragging = false;
      });

      if (this.modalEl) {
        this.modalEl.addEventListener('wheel', (e) => {
          e.preventDefault();
          e.stopPropagation();
        }, { passive: false });
      }
    }

    window.addEventListener('keydown', (e) => {
      if (this.visible && (e.code === 'Tab' || e.code === 'Escape')) {
        e.preventDefault();
        this.close();
      } else if (this.visible && (e.code === 'Space' || e.code === 'Enter')) {
        if (!e.repeat && this._isSalvoValid().isValid) {
          e.preventDefault();
          this.launchSalvo();
        }
      } else if (this.visible && (e.code === 'Equal' || e.code === 'NumpadAdd')) {
        e.preventDefault();
        this.adjustMissileCount(1);
      } else if (this.visible && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
        e.preventDefault();
        this.adjustMissileCount(-1);
      }
    });
  }

  handleWheelZoom(deltaY, mouseX, mouseY) {
    const w = this.canvas ? this.canvas.width : 600;
    const h = this.canvas ? this.canvas.height : 600;
    const mx = (mouseX !== undefined && mouseX >= 0) ? mouseX : w * 0.5;
    const my = (mouseY !== undefined && mouseY >= 0) ? mouseY : h * 0.5;

    const oldZoom = this.zoomLevel;
    const factor = deltaY < 0 ? 1.15 : 0.87;
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, oldZoom * factor));

    if (Math.abs(newZoom - oldZoom) > 0.001) {
      // Zoom centered on the cursor position
      this.panOffset.x = (mx - w * 0.5) + (this.panOffset.x - (mx - w * 0.5)) * (newZoom / oldZoom);
      this.panOffset.y = (my - h * 0.5) + (this.panOffset.y - (my - h * 0.5)) * (newZoom / oldZoom);
      this.zoomLevel = newZoom;
      this._updateHoverState();
    }
  }

  isOpen() {
    return this.visible;
  }

  open(gameState, playerUnit, directInput = null) {
    this.gameState = gameState;
    this.playerUnit = playerUnit;
    if (directInput) this.directInput = directInput;
    if (!this.directInput && typeof window !== 'undefined' && window.__ironHorizon?.directInput) {
      this.directInput = window.__ironHorizon.directInput;
    }
    if (this.directInput) this.directInput.isMapOpen = true;
    this.visible = true;
    if (this.modalEl) {
      this.modalEl.classList.remove('hidden');
    }
    if (this.directInput && typeof this.directInput.exitPointerLock === 'function') {
      this.directInput.exitPointerLock();
    }
    if (typeof document !== 'undefined' && document.exitPointerLock) {
      document.exitPointerLock();
    }

    // Dynamic header titles based on vehicle and weapon capability
    const isShip = Boolean(this.playerUnit?.type === 'ship' || this.playerUnit?.baseClass === 'ship' || this.playerUnit?.domain === 'sea');
    const isBomber = Boolean(this.playerUnit?.type === 'bomber' || this.playerUnit?.baseClass === 'bomber');
    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const isSam = Boolean(this.playerUnit?.isSam || this.playerUnit?.baseClass === 'sam_long' || this.playerUnit?.baseClass === 'sam_medium' || this.playerUnit?.type?.includes('sam') || this.playerUnit?.type === 'patriot' || this.playerUnit?.type === 's-400');
    const titleEl = this.modalEl ? this.modalEl.querySelector('.tac-title') : null;
    const subEl = this.modalEl ? this.modalEl.querySelector('.tac-subtitle') : null;

    if (titleEl && subEl) {
      if (isBomber) {
        titleEl.textContent = (i18n.lang === 'fa') ? 'هدایت و پرتاب بمب‌های هدایت‌شونده' : 'GUIDED BOMB STRIKE COORDINATION';
        subEl.textContent = (i18n.lang === 'fa')
          ? 'اهداف زمینی، زرهی، پدافندها و شناورهای دشمن را برای بمباران انتخاب کنید (Shift/Ctrl+کلیک برای چند هدف)'
          : 'Designate enemy ground armor, SAM batteries, structures, and naval vessels (Shift/Ctrl+Click for multiple)';
      } else if (isShip) {
        titleEl.textContent = (i18n.lang === 'fa') ? 'هدایت و شلیک موشک‌های کروز و ضدکشتی' : 'NAVAL CRUISE & ANTI-SHIP MISSILE COMMAND';
        subEl.textContent = (i18n.lang === 'fa')
          ? 'اهداف ساحلی، پایگاه‌ها و ناوهای دشمن را برای پرتاب موشک انتخاب کنید (Shift/Ctrl+کلیک برای چند هدف)'
          : 'Designate hostile naval vessels and coastal structures within range (Shift/Ctrl+Click for multiple)';
      } else if (isTank) {
        titleEl.textContent = (i18n.lang === 'fa') ? 'فرماندهی آتش مستقیم و توپخانه تانک' : 'TANK TARGETING & DIRECT FIRE COMMAND';
        subEl.textContent = (i18n.lang === 'fa')
          ? 'اهداف زرهی، سازه‌ها و شناورهای در خط دید را برای چرخش برجک و شلیک انتخاب کنید (Enter برای شلیک)'
          : 'Designate armor, structures, or naval targets in line-of-sight for turret slew and gun strike (Enter to fire)';
      } else if (isSam) {
        titleEl.textContent = (i18n.lang === 'fa') ? 'شلیک سطحی و دالان حمله موشکی پدافند' : 'SAM SURFACE ATTACK & GROUND STRIKE COMMAND';
        subEl.textContent = (i18n.lang === 'fa')
          ? 'اهداف زمینی، پایگاه‌ها یا زرهی را برای پرتاب بالستیک موشک انتخاب کنید (Enter برای پرتاب)'
          : 'Designate ground structures, bases, or vehicles for surface attack missile launch (Enter to launch)';
      } else {
        titleEl.textContent = (i18n.lang === 'fa') ? 'اشراف اطلاعاتی و شناسایی تاکتیکی' : 'THEATER TACTICAL RECONNAISSANCE';
        subEl.textContent = (i18n.lang === 'fa')
          ? 'دید کلی تاکتیکی پایگاه‌ها و رادارها'
          : 'Real-time theater intelligence overview of bases and contacts';
      }
    }

    this.updateTargetDistances();
    this.renderTargetsList();
    this.updateWeaponStatus();
    this._startRenderLoop();

    soundManager.playSelect();
  }

  close() {
    this.visible = false;
    if (this.modalEl) {
      this.modalEl.classList.add('hidden');
    }
    if (this.animationFrameId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.directInput) {
      this.directInput.isMapOpen = false;
      if (typeof this.directInput.requestPointerLock === 'function') {
        this.directInput.requestPointerLock();
        // Verify pointer lock was acquired; if browser blocks automatic re-lock, show resume prompt
        setTimeout(() => {
          if (typeof document !== 'undefined' && !document.pointerLockElement) {
            this._showResumePrompt();
          }
        }, 120);
      }
    }
  }

  _showResumePrompt() {
    if (typeof document === 'undefined') return;
    let prompt = document.getElementById('tac-resume-prompt');
    if (!prompt) {
      prompt = document.createElement('div');
      prompt.id = 'tac-resume-prompt';
      prompt.style.cssText = `
        position: fixed;
        bottom: 72px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 9999;
        background: rgba(10, 20, 32, 0.94);
        border: 1px solid #00ffcc;
        box-shadow: 0 0 20px rgba(0, 255, 204, 0.45);
        border-radius: 6px;
        padding: 9px 20px;
        color: #ffffff;
        font-family: 'Rajdhani', sans-serif;
        font-weight: 700;
        font-size: 13px;
        letter-spacing: 1px;
        cursor: pointer;
        user-select: none;
        display: none;
      `;
      document.body.appendChild(prompt);
    }
    prompt.textContent = (i18n && i18n.lang === 'fa')
      ? '🖱️ برای بازگشت به نبرد کلیک کنید (RESUME CONTROL)'
      : '🖱️ CLICK ANYWHERE TO RESUME CONTROL';
    prompt.style.display = 'block';

    const onUserClick = () => {
      prompt.style.display = 'none';
      if (this.directInput && typeof this.directInput.requestPointerLock === 'function') {
        this.directInput.requestPointerLock();
      }
      window.removeEventListener('click', onUserClick);
    };
    window.addEventListener('click', onUserClick, { once: true });

    const onLockChange = () => {
      if (document.pointerLockElement) {
        prompt.style.display = 'none';
        document.removeEventListener('pointerlockchange', onLockChange);
      }
    };
    document.addEventListener('pointerlockchange', onLockChange);
  }

  toggle(gameState, playerUnit) {
    if (this.visible) {
      this.close();
    } else {
      this.open(gameState, playerUnit);
    }
  }

  getTacticalWeapon() {
    if (!this.playerUnit || !this.playerUnit.weapons) return null;
    const isShip = Boolean(this.playerUnit.type === 'ship' || this.playerUnit.baseClass === 'ship' || this.playerUnit.domain === 'sea');
    const isBomber = Boolean(this.playerUnit.type === 'bomber' || this.playerUnit.baseClass === 'bomber');
    const isTank = Boolean(this.playerUnit.type === 'tank' || this.playerUnit.baseClass === 'tank' || (this.playerUnit.domain === 'land' && !this.playerUnit.isSam));
    const isSam = Boolean(this.playerUnit.isSam || this.playerUnit.baseClass === 'sam_long' || this.playerUnit.baseClass === 'sam_medium' || this.playerUnit.type?.includes('sam') || this.playerUnit.type === 'patriot' || this.playerUnit.type === 's-400');

    if (isShip) {
      // Primary: Cruise missile or Heavy ASM or anti-ship
      return this.playerUnit.weapons.find(w => w.id === 'ship_cruise_missile' || w.id === 'tomahawk' || w.id === 'ship_heavy_asm' || w.id === 'ship_asm_missile' || w.id === 'harpoon' || w.id === 'ship_anti_ship' || w.id === 'ship_land_attack') ||
             this.playerUnit.weapons.find(w => w.category?.includes('cruise') || w.category?.includes('anti_ship') || w.category?.includes('anti-ship')) ||
             this.playerUnit.weapons.find(w => w.type === 'missile') ||
             this.playerUnit.weapons[0] || null;
    }

    if (isBomber) {
      return this.playerUnit.weapons.find(w => w.id === 'bomber_guided_heavy_bomb' || w.category?.includes('guided bomb') || w.type === 'bomb') ||
             this.playerUnit.weapons[0] || null;
    }

    if (isTank) {
      // Tank: Main cannon (AP, HEAT, HE) or ATGM
      return this.playerUnit.weapons.find(w => w.id?.includes('tank_cannon') || w.category === 'cannon' || w.id?.includes('atgm') || w.type === 'shell') ||
             this.playerUnit.weapons[0] || null;
    }

    if (isSam) {
      // SAM: Surface-to-air missile battery capable of surface attack
      return this.playerUnit.weapons.find(w => w.category === 'SAM' || w.id?.includes('sam_missile') || w.type === 'missile') ||
             this.playerUnit.weapons[0] || null;
    }

    return this.playerUnit.getActiveWeapon ? this.playerUnit.getActiveWeapon() : (this.playerUnit.weapons[0] || null);
  }

  getCruiseMissileWeapon() {
    return this.getTacticalWeapon();
  }

  isValidTargetForWeapon(target, wpn) {
    if (!target) return false;
    const cat = (wpn?.category || '').toLowerCase();
    const wId = (wpn?.id || '').toLowerCase();
    const isCruiseOrAsm = cat.includes('cruise') || cat.includes('anti-ship') || cat.includes('anti_ship') || wId.includes('cruise') || wId.includes('asm');
    const isBomb = cat.includes('bomb') || wId.includes('bomb');
    const isGun = cat.includes('gun') || cat.includes('cannon') || cat.includes('shell') || wId.includes('gun');
    const isSam = cat.includes('sam') || wId.includes('sam');

    const isShip = Boolean(this.playerUnit?.type === 'ship' || this.playerUnit?.baseClass === 'ship' || this.playerUnit?.domain === 'sea');
    const isBomber = Boolean(this.playerUnit?.type === 'bomber' || this.playerUnit?.baseClass === 'bomber');
    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const isSamUnit = Boolean(this.playerUnit?.isSam || this.playerUnit?.baseClass === 'sam_long' || this.playerUnit?.baseClass === 'sam_medium' || this.playerUnit?.type?.includes('sam') || this.playerUnit?.type === 'patriot' || this.playerUnit?.type === 's-400');

    if (isShip || (isCruiseOrAsm && !isBomber && !isTank && !isSamUnit)) {
      // Ship cruise missiles & ASMs target enemy naval vessels and coastal/ground structures
      if (target.type === 'structure') return true;
      if (target.type === 'unit') {
        const d = target.domain || target.baseClass || target.unitType;
        return (d === 'sea' || d === 'ship');
      }
      return false;
    }

    if (isBomber || (isBomb && !isShip && !isTank && !isSamUnit)) {
      // Guided bombs target ground structures, ground armor/vehicles/SAMs, and naval ships
      if (target.type === 'structure') return true;
      if (target.type === 'unit') {
        const d = target.domain || target.baseClass || target.unitType;
        return (d === 'land' || d === 'sea' || d === 'tank' || d === 'sam' || d === 'sam_long' || d === 'sam_medium' || d === 'ship');
      }
      return false;
    }

    if (isTank || (isGun && !isShip && !isBomber && !isSamUnit)) {
      // Tank main gun / ATGM targets enemy ground vehicles, structures, and naval ships
      if (target.type === 'structure') return true;
      if (target.type === 'unit') {
        const d = target.domain || target.baseClass || target.unitType;
        return (d === 'land' || d === 'sea' || d === 'tank' || d === 'sam' || d === 'sam_long' || d === 'sam_medium' || d === 'ship');
      }
      return false;
    }

    if (isSamUnit || isSam) {
      // SAM surface attack mode targets enemy ground structures, ground vehicles/armor, and naval ships (or air)
      if (target.type === 'structure') return true;
      if (target.type === 'unit') {
        const d = target.domain || target.baseClass || target.unitType;
        return (d === 'land' || d === 'sea' || d === 'tank' || d === 'sam' || d === 'sam_long' || d === 'sam_medium' || d === 'ship' || d === 'air');
      }
      return false;
    }

    return target.type === 'structure' || (target.domain !== 'air');
  }

  updateWeaponStatus() {
    const wpn = this.getTacticalWeapon();
    const readyEl = this.modalEl ? this.modalEl.querySelector('#tac-ready-ammo') : null;
    const resEl = this.modalEl ? this.modalEl.querySelector('#tac-reserve-ammo') : null;
    const idEl = this.modalEl ? this.modalEl.querySelector('#tac-missile-id') : null;

    if (wpn) {
      if (readyEl) readyEl.textContent = `${wpn.currentAmmo} / ${wpn.magazineSize || wpn.ammoCount || 4}`;
      if (resEl) resEl.textContent = `${wpn.reserveAmmo || 0}`;
      if (idEl) idEl.textContent = wpn.displayName || wpn.name || 'Tactical Armament';
      this.maxCruiseRange = wpn.range || 180.0;
    } else {
      if (readyEl) readyEl.textContent = '0 / 0';
      if (resEl) resEl.textContent = 'N/A';
      if (idEl) idEl.textContent = 'Observation Only';
      this.maxCruiseRange = 180.0;
    }
    this.updateValidity();
  }

  updateTargetDistances() {
    if (!this.playerUnit) return;
    const pPos = this.playerUnit.position;
    const isTank = Boolean(this.playerUnit.type === 'tank' || this.playerUnit.baseClass === 'tank' || (this.playerUnit.domain === 'land' && !this.playerUnit.isSam));

    for (const tgt of this.selectedTargets) {
      const dx = tgt.position.x - pPos.x;
      const dz = tgt.position.z - pPos.z;
      tgt.distance = Math.round(Math.hypot(dx, dz));
      tgt.inRange = (tgt.distance <= this.maxCruiseRange);

      if (isTank) {
        if (typeof this.checkLineOfSight === 'function') {
          tgt.hasLineOfSight = this.checkLineOfSight(pPos, tgt.position);
        } else if (this.gameState && typeof this.gameState.checkLineOfSight === 'function') {
          tgt.hasLineOfSight = this.gameState.checkLineOfSight(pPos, tgt.position);
        } else if (this.gameState && typeof this.gameState.getTerrainAt === 'function') {
          const midX = (pPos.x + tgt.position.x) * 0.5;
          const midZ = (pPos.z + tgt.position.z) * 0.5;
          const ter = this.gameState.getTerrainAt(midX, midZ);
          const rayH = ((pPos.y || 0) + (tgt.position.y || 0)) * 0.5 + 1.5;
          tgt.hasLineOfSight = !ter || (rayH >= (ter.height || 0));
        } else {
          tgt.hasLineOfSight = true;
        }
      } else {
        tgt.hasLineOfSight = true;
      }
    }
  }

  selectTarget(target, isMulti = false) {
    const wpn = this.getTacticalWeapon();
    if (!this.isValidTargetForWeapon(target, wpn)) return;

    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const defaultCount = isTank ? 1 : 2;

    const idx = this.selectedTargets.findIndex(t => t.id === target.id);
    if (isMulti) {
      // Multi-selection with Shift or Ctrl click
      if (idx >= 0) {
        this.selectedTargets.splice(idx, 1);
        soundManager.playClick();
      } else {
        const maxSalvo = (wpn && wpn.currentAmmo > 0) ? wpn.currentAmmo : 8;
        if (this.selectedTargets.length < maxSalvo) {
          const tgtCopy = { ...target, missileCount: target.missileCount || defaultCount };
          this.selectedTargets.push(tgtCopy);
          soundManager.playRadarLock();
        }
      }
    } else {
      // Single selection: clicking selects this target, clicking again deselects
      if (idx >= 0 && this.selectedTargets.length === 1) {
        this.selectedTargets = [];
        soundManager.playClick();
      } else {
        const tgtCopy = { ...target, missileCount: target.missileCount || defaultCount };
        this.selectedTargets = [tgtCopy];
        soundManager.playRadarLock();
      }
    }
    this.updateTargetDistances();
    this.renderTargetsList();
    this.updateValidity();
  }

  adjustMissileCount(delta, targetId = null) {
    if (this.selectedTargets.length === 0) return;
    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const defaultCount = isTank ? 1 : 2;
    if (targetId) {
      const tgt = this.selectedTargets.find(t => t.id === targetId);
      if (tgt) {
        tgt.missileCount = Math.max(1, (tgt.missileCount || defaultCount) + delta);
        soundManager.playClick();
      }
    } else {
      // Adjust last selected target
      const tgt = this.selectedTargets[this.selectedTargets.length - 1];
      if (tgt) {
        tgt.missileCount = Math.max(1, (tgt.missileCount || defaultCount) + delta);
        soundManager.playClick();
      }
    }
    this.renderTargetsList();
    this.updateValidity();
  }

  toggleTarget(target, isMulti = false) {
    this.selectTarget(target, isMulti);
  }

  removeTarget(targetId) {
    const idx = this.selectedTargets.findIndex(t => t.id === targetId);
    if (idx >= 0) {
      this.selectedTargets.splice(idx, 1);
      soundManager.playClick();
      this.renderTargetsList();
      this.updateValidity();
    }
  }

  clearTargets() {
    this.selectedTargets = [];
    this.renderTargetsList();
    this.updateValidity();
  }

  _isSalvoValid() {
    const wpn = this.getTacticalWeapon();
    if (!wpn) return { isValid: false, reason: 'NO_WEAPON' };
    if (this.selectedTargets.length === 0) return { isValid: false, reason: 'NO_TARGETS' };
    if (wpn.currentAmmo <= 0) return { isValid: false, reason: 'NO_AMMO' };
    if ((typeof wpn.isReady === 'function' && !wpn.isReady()) || wpn.isReady === false || (wpn.reloadTimer && wpn.reloadTimer > 0)) {
      return { isValid: false, reason: 'RELOADING', reloadTime: wpn.reloadTimer || 0 };
    }

    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));

    const hasOutOfRange = this.selectedTargets.some(t => !t.inRange);
    if (hasOutOfRange) return { isValid: false, reason: 'OUT_OF_RANGE' };

    if (isTank) {
      const blockedLos = this.selectedTargets.find(t => t.hasLineOfSight === false);
      if (blockedLos) {
        return { isValid: false, reason: 'NO_LINE_OF_SIGHT', code: 'NO_LINE_OF_SIGHT', target: blockedLos };
      }
    }

    const defaultCount = isTank ? 1 : 2;
    const totalRequested = this.selectedTargets.reduce((sum, t) => sum + (t.missileCount || defaultCount), 0);
    if (totalRequested > wpn.currentAmmo) {
      return { isValid: false, reason: 'NO_AMMO', required: totalRequested, available: wpn.currentAmmo };
    }

    return { isValid: true, reason: 'READY', totalMissiles: totalRequested };
  }

  updateValidity() {
    const check = this._isSalvoValid();
    const countEl = this.modalEl ? this.modalEl.querySelector('#tac-target-count') : null;
    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const isSam = Boolean(this.playerUnit?.isSam || this.playerUnit?.baseClass === 'sam_long' || this.playerUnit?.baseClass === 'sam_medium' || this.playerUnit?.type?.includes('sam') || this.playerUnit?.type === 'patriot' || this.playerUnit?.type === 's-400');
    const defaultCount = isTank ? 1 : 2;
    const totalMissiles = this.selectedTargets.reduce((sum, t) => sum + (t.missileCount || defaultCount), 0);
    const unitTag = isTank ? 'shells' : 'msls';
    if (countEl) countEl.textContent = `(${this.selectedTargets.length} tgts / ${totalMissiles} ${unitTag})`;

    if (!this.validityBadge || !this.btnLaunch) return;

    if (check.reason === 'NO_WEAPON') {
      this.validityBadge.className = 'tac-validity-box validity-select';
      this.validityBadge.textContent = 'OBSERVATION ONLY: NO COMPATIBLE WEAPON SYSTEM';
      this.btnLaunch.disabled = true;
    } else if (check.reason === 'NO_TARGETS') {
      this.validityBadge.className = 'tac-validity-box validity-select';
      this.validityBadge.textContent = 'SELECT TARGET(S) ON MAP';
      this.btnLaunch.disabled = true;
    } else if (check.reason === 'OUT_OF_RANGE') {
      this.validityBadge.className = 'tac-validity-box validity-out-range';
      this.validityBadge.textContent = `OUT_OF_RANGE (> ${this.maxCruiseRange}m)`;
      this.btnLaunch.disabled = true;
    } else if (check.reason === 'NO_LINE_OF_SIGHT') {
      this.validityBadge.className = 'tac-validity-box validity-out-range';
      this.validityBadge.textContent = 'NO LINE OF SIGHT (BLOCKED BY TERRAIN)';
      this.btnLaunch.disabled = true;
    } else if (check.reason === 'RELOADING') {
      this.validityBadge.className = 'tac-validity-box validity-reloading';
      this.validityBadge.textContent = `RELOADING... (${(check.reloadTime || 0).toFixed(1)}s)`;
      this.btnLaunch.disabled = true;
    } else if (check.reason === 'NO_AMMO') {
      this.validityBadge.className = 'tac-validity-box validity-no-ammo';
      this.validityBadge.textContent = check.required ? `NO_AMMO (${check.required} REQUIRED, ${check.available} AVAILABLE)` : 'NO_AMMO: AMMUNITION EMPTY';
      this.btnLaunch.disabled = true;
    } else if (check.isValid) {
      this.validityBadge.className = 'tac-validity-box validity-ready';
      if (isTank) {
        this.validityBadge.textContent = `READY TO FIRE • PRESS ENTER / FIRE (${check.totalMissiles} SHELL${check.totalMissiles > 1 ? 'S' : ''})`;
        this.btnLaunch.textContent = 'FIRE MAIN GUN (ENTER / LMB)';
      } else if (isSam) {
        this.validityBadge.textContent = `READY TO LAUNCH • PRESS ENTER / FIRE (${check.totalMissiles} MISSILE${check.totalMissiles > 1 ? 'S' : ''})`;
        this.btnLaunch.textContent = 'LAUNCH SURFACE STRIKE (ENTER / LMB)';
      } else {
        this.validityBadge.textContent = `STRIKE READY • PRESS ENTER / FIRE (${check.totalMissiles} MISSILES)`;
        this.btnLaunch.textContent = 'LAUNCH SALVO (SPACE / ENTER / LMB)';
      }
      this.btnLaunch.disabled = false;
    }
  }

  renderTargetsList() {
    if (!this.targetsContainer) return;
    this.targetsContainer.innerHTML = '';

    if (this.selectedTargets.length === 0) {
      this.targetsContainer.innerHTML = `
        <div style="color: #64748b; font-size: 12px; font-style: italic; text-align: center; padding: 20px 0;">
          Click enemy bases, structures, or vessels on the map to assign attack corridors.
        </div>
      `;
      return;
    }

    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const defaultCount = isTank ? 1 : 2;
    const countIcon = isTank ? '🎯' : '🚀';

    this.selectedTargets.forEach((tgt, i) => {
      const card = document.createElement('div');
      const isCardOutOfRange = !tgt.inRange || (isTank && tgt.hasLineOfSight === false);
      card.className = `tac-target-card ${isCardOutOfRange ? 'out-of-range' : ''}`;

      const locName = (i18n.lang === 'fa' && tgt.nameFa) ? tgt.nameFa : tgt.name;
      let statusText = tgt.inRange ? `${tgt.distance}m [IN RANGE]` : `${tgt.distance}m [OUT OF RANGE]`;
      if (isTank && tgt.hasLineOfSight === false) {
        statusText = `${tgt.distance}m [NO LINE OF SIGHT]`;
      }
      const mCount = tgt.missileCount || defaultCount;

      card.innerHTML = `
        <span class="tac-tgt-num">[${i + 1}]</span>
        <div class="tac-tgt-info">
          <span class="tac-tgt-name">${locName}</span>
          <span class="tac-tgt-dist">${statusText}</span>
        </div>
        <div class="tac-missile-counter">
          <button class="tac-count-btn count-minus" title="Decrease count (-)">-</button>
          <span class="tac-missile-count">${mCount}${countIcon}</span>
          <button class="tac-count-btn count-plus" title="Increase count (+)">+</button>
        </div>
        <span class="tac-tgt-del" title="Remove target">&times;</span>
      `;

      card.querySelector('.count-minus').addEventListener('click', (e) => {
        e.stopPropagation();
        this.adjustMissileCount(-1, tgt.id);
      });
      card.querySelector('.count-plus').addEventListener('click', (e) => {
        e.stopPropagation();
        this.adjustMissileCount(1, tgt.id);
      });
      card.querySelector('.tac-tgt-del').addEventListener('click', (e) => {
        e.stopPropagation();
        this.removeTarget(tgt.id);
      });

      this.targetsContainer.appendChild(card);
    });
  }

  launchSalvo() {
    const check = this._isSalvoValid();
    if (!check.isValid) return;

    const wpn = this.getTacticalWeapon();
    if (!wpn || !this.playerUnit || !this.gameState) return;

    let firedCount = 0;
    const isTank = Boolean(this.playerUnit?.type === 'tank' || this.playerUnit?.baseClass === 'tank' || (this.playerUnit?.domain === 'land' && !this.playerUnit?.isSam));
    const isSam = Boolean(this.playerUnit?.isSam || this.playerUnit?.baseClass === 'sam_long' || this.playerUnit?.baseClass === 'sam_medium' || this.playerUnit?.type?.includes('sam') || this.playerUnit?.type === 'patriot' || this.playerUnit?.type === 's-400');
    const isBomb = (wpn.type === 'bomb' || wpn.category?.includes('guided bomb') || wpn.category?.includes('bomb') || this.playerUnit.type === 'bomber');

    if (isTank) {
      if (typeof soundManager.playTankFire === 'function') soundManager.playTankFire();
      else if (typeof soundManager.playRocketFire === 'function') soundManager.playRocketFire();
      for (const tgt of this.selectedTargets) {
        if (wpn.currentAmmo <= 0) break;
        wpn.discharge();
        firedCount++;

        this.playerUnit.designatedTargetPos = { ...tgt.position };
        this.playerUnit.designatedTargetId = tgt.id;

        const dx = tgt.position.x - this.playerUnit.position.x;
        const dz = tgt.position.z - this.playerUnit.position.z;
        const dy = (tgt.position.y || 0) - this.playerUnit.position.y;
        const horizDist = Math.max(1.0, Math.hypot(dx, dz));
        const targetAzimuth = Math.atan2(dx, dz);
        const muzzleVel = wpn.speed || 850;
        const ballisticArc = 0.5 * Math.asin(Math.min(0.9, (9.8 * horizDist) / (muzzleVel * muzzleVel)));
        const targetElevation = Math.atan2(dy, horizDist) + ballisticArc;

        this.playerUnit.turretYaw = targetAzimuth;
        this.playerUnit.turretPitch = targetElevation;
        this.playerUnit.barrelRecoil = 0.35;
        this.playerUnit.hullRecoilPitch = -0.04;

        const cosP = Math.cos(targetElevation);
        const dir = {
          x: Math.sin(targetAzimuth) * cosP,
          y: Math.sin(targetElevation),
          z: Math.cos(targetAzimuth) * cosP
        };
        const startPos = {
          x: this.playerUnit.position.x + dir.x * 3.5,
          y: this.playerUnit.position.y + 1.8 + dir.y * 3.5,
          z: this.playerUnit.position.z + dir.z * 3.5
        };

        const proj = new Projectile({
          sourceUnitId: this.playerUnit.id,
          sourceType: this.playerUnit.type,
          targetUnitId: (tgt.type === 'unit') ? tgt.id : null,
          targetStructureId: (tgt.type === 'structure') ? tgt.id : null,
          team: this.playerUnit.team,
          startPosition: startPos,
          targetPosition: { ...tgt.position },
          speed: muzzleVel,
          damage: wpn.damage || 220,
          projectileType: 'shell',
          weaponId: wpn.id || 'tank_cannon',
          warheadWeight: wpn.warheadWeight || 8.5,
          range: wpn.range || 800,
          category: 'tank_cannon',
          gravity: 9.8,
          velocity: {
            x: dir.x * muzzleVel,
            y: dir.y * muzzleVel,
            z: dir.z * muzzleVel
          },
          blastRadius: wpn.blastRadius || 6.0,
          fuseType: 'impact',
          vfxKey: 'vfx_cannon_impact',
          sfxKey: 'sfx_cannon_fire'
        });
        this.gameState.addProjectile(proj);
      }
    } else if (isSam) {
      soundManager.playMissileLaunch();
      for (const tgt of this.selectedTargets) {
        this.playerUnit.designatedGroundPos = { ...tgt.position };
        this.playerUnit.designatedGroundTargetId = tgt.id;
        this.playerUnit.launcherElevation = 0.85;

        const count = Math.max(1, tgt.missileCount || 2);
        for (let m = 0; m < count; m++) {
          if (wpn.currentAmmo <= 0) break;
          wpn.discharge();
          firedCount++;

          const lPoints = this.playerUnit.launchPoints || [];
          const activeLp = lPoints.length > 0 ? lPoints[firedCount % lPoints.length] : { offset: { x: 0, y: 3.2, z: -2.0 } };
          const startPos = this.playerUnit.transformLocalOffsetToWorld ?
            this.playerUnit.transformLocalOffsetToWorld(activeLp.offset) :
            { x: this.playerUnit.position.x, y: this.playerUnit.position.y + 3.2, z: this.playerUnit.position.z };

          const proj = new Projectile({
            sourceUnitId: this.playerUnit.id,
            sourceType: this.playerUnit.type,
            targetUnitId: (tgt.type === 'unit') ? tgt.id : null,
            targetStructureId: (tgt.type === 'structure') ? tgt.id : null,
            team: this.playerUnit.team,
            startPosition: startPos,
            targetPosition: { ...tgt.position },
            speed: wpn.speed || 95,
            damage: wpn.damage || 350,
            projectileType: 'missile',
            category: 'SAM',
            weaponId: wpn.id || 'sam_artillery_long',
            warheadWeight: wpn.warheadWeight || 180.0,
            range: wpn.range || 1300,
            cep: wpn.cep || 1.2,
            fuseType: 'impact',
            proximityRadius: 0,
            isSurfaceAttack: true,
            guidance: 'inertial+terminal',
            gravity: 0,
            velocity: { x: 0, y: 38.0, z: 0 },
            blastRadius: wpn.blastRadius || 18.0,
            turnRate: 4.2,
            vfxKey: 'vfx_missile_cruise',
            sfxKey: 'sfx_missile_launch'
          });
          this.gameState.addProjectile(proj);
        }
      }
    } else {
      soundManager.playMissileLaunch();
      for (const tgt of this.selectedTargets) {
        const count = Math.max(1, tgt.missileCount || 2);
        for (let m = 0; m < count; m++) {
          if (wpn.currentAmmo <= 0) break;
          wpn.discharge();
          firedCount++;

          // Launch position and physics for Bomb vs Cruise Missile
          const isBomb = (wpn.type === 'bomb' || wpn.category?.includes('guided bomb') || wpn.category?.includes('bomb') || this.playerUnit.type === 'bomber');
        
        let startPos;
        let velocity;
        let projType = 'missile';
        let cat = 'land-attack cruise missile';
        let isCruise = true;
        let grav = 0;
        let vfx = 'vfx_missile_cruise';
        let sfx = 'sfx_missile_launch';
        let guidance = 'inertial+terminal';

        if (isBomb) {
          // Precision Guided Bomb dropped from internal bay of strategic bomber
          startPos = { x: this.playerUnit.position.x, y: this.playerUnit.position.y - 1.8, z: this.playerUnit.position.z };
          const acSpd = this.playerUnit.speed || 30;
          const acHeading = this.playerUnit.heading || 0;
          velocity = {
            x: Math.sin(acHeading) * acSpd,
            y: -8.0,
            z: Math.cos(acHeading) * acSpd
          };
          projType = 'bomb';
          cat = 'guided bomb';
          isCruise = false;
          grav = 9.8;
          vfx = 'vfx_bomb_explosion';
          sfx = 'sfx_bomb_drop';
          guidance = 'GPS';
        } else {
          // Ship VLS Vertical Booster Launch
          const lPoints = this.playerUnit.launchPoints || [];
          const activeLp = lPoints.length > 0 ? lPoints[firedCount % lPoints.length] : { offset: { x: 0, y: 2.2, z: 8.0 } };
          startPos = this.playerUnit.transformLocalOffsetToWorld ?
                           this.playerUnit.transformLocalOffsetToWorld(activeLp.offset) :
                           { x: this.playerUnit.position.x, y: this.playerUnit.position.y + 2.2, z: this.playerUnit.position.z };
          velocity = { x: 0, y: 32.0, z: 0 }; // VLS vertical boost
        }

        const isShipTarget = (tgt.type === 'unit') && (tgt.domain === 'sea' || tgt.baseClass === 'ship');
        if (isShipTarget && (wpn.id === 'ship_heavy_asm' || wpn.id === 'ship_asm_missile' || wpn.id === 'harpoon' || wpn.category?.includes('anti_ship') || wpn.category?.includes('anti-ship'))) {
          cat = 'anti-ship missile';
          guidance = 'radar';
        }

        const proj = new Projectile({
          sourceUnitId: this.playerUnit.id,
          sourceType: this.playerUnit.type,
          targetUnitId: (tgt.type === 'unit') ? tgt.id : null,
          targetStructureId: (tgt.type === 'structure') ? tgt.id : null,
          team: this.playerUnit.team,
          startPosition: startPos,
          targetPosition: { ...tgt.position },
          speed: wpn.speed || (isBomb ? 45 : 85),
          damage: wpn.damage || 180,
          projectileType: projType,
          weaponId: wpn.id || (isBomb ? 'bomber_guided_heavy_bomb' : 'tomahawk'),
          warheadWeight: wpn.warheadWeight || (isBomb ? 430.0 : 450.0),
          range: wpn.range || (isBomb ? 1600 : 2500),
          category: cat,
          fuseType: 'impact',
          seekerCone: 75,
          isCruiseMissile: isCruise,
          cruiseAltitude: 12.0,
          gravity: grav,
          velocity: velocity,
          blastRadius: wpn.blastRadius || 10.0,
          guidance: guidance,
          turnRate: isBomb ? 2.5 : 1.4,
          vfxKey: vfx,
          sfxKey: sfx,
          launchProfile: wpn.launchProfile || null,
          launchHeading: this.playerUnit.heading
        });

        this.gameState.addProjectile(proj);
      }
    }
    }

    if (this.onLaunchSalvo) {
      this.onLaunchSalvo({
        targets: [...this.selectedTargets],
        count: firedCount
      });
    }

    this.updateWeaponStatus();
    this.close();
  }

  _startRenderLoop() {
    if (typeof requestAnimationFrame === 'undefined' || !this.canvas) return;
    const render = () => {
      if (!this.visible) return;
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
      x: (w * 0.5 + this.panOffset.x) + (wx / maxExtent) * (w * 0.44) * this.zoomLevel,
      y: (h * 0.5 + this.panOffset.y) + (wz / maxExtent) * (h * 0.44) * this.zoomLevel
    });

    let foundTarget = null;

    // 1. Check enemy structures
    const wpn = this.getCruiseMissileWeapon();
    const structures = mapData.structures || [];
    for (const st of structures) {
      if (st.team !== 'player' && !st.isDestroyed) {
        const c = worldToCanvas(st.position.x, st.position.z);
        const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
        if (d <= 14) {
          const cand = {
            id: st.id,
            type: 'structure',
            name: st.name,
            nameFa: st.nameFa,
            position: { ...st.position }
          };
          if (this.isValidTargetForWeapon(cand, wpn)) {
            foundTarget = cand;
            break;
          }
        }
      }
    }

    // 2. Check enemy units
    if (!foundTarget) {
      const units = mapData.units || [];
      for (const u of units) {
        if (u.team !== 'player' && u.health > 0) {
          const c = worldToCanvas(u.position.x, u.position.z);
          const d = Math.hypot(this.mouseCanvasPos.x - c.x, this.mouseCanvasPos.y - c.y);
          if (d <= 14) {
            const cand = {
              id: u.id,
              type: 'unit',
              domain: u.domain,
              baseClass: u.baseClass,
              unitType: u.type,
              name: `Enemy ${u.type.toUpperCase()}`,
              nameFa: `واحد متخاصم ${u.type}`,
              position: { x: u.position.x, y: 0, z: u.position.z }
            };
            if (this.isValidTargetForWeapon(cand, wpn)) {
              foundTarget = cand;
              break;
            }
          }
        }
      }
    }
    this.hoveredTarget = foundTarget;
    this.canvas.style.cursor = foundTarget ? 'pointer' : 'crosshair';
  }

  _drawTacticalMap() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!ctx) return;

    const wpn = this.getCruiseMissileWeapon();
    ctx.clearRect(0, 0, w, h);

    // 1. CRT Radar Grid Background
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.52);
    bgGrad.addColorStop(0, '#0a1420');
    bgGrad.addColorStop(0.7, '#050c14');
    bgGrad.addColorStop(1, '#020509');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const mapData = this.gameState ? this.gameState.getTacticalMapData() : null;
    if (!mapData) return;

    const bounds = mapData.bounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 };
    const maxExtent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minZ), Math.abs(bounds.maxZ)) * 1.15;

    const worldToCanvas = (wx, wz) => ({
      x: (w * 0.5 + this.panOffset.x) + (wx / maxExtent) * (w * 0.44) * this.zoomLevel,
      y: (h * 0.5 + this.panOffset.y) + (wz / maxExtent) * (h * 0.44) * this.zoomLevel
    });

    const metersToPixels = (m) => (m / maxExtent) * (w * 0.44) * this.zoomLevel;

    // Zoom Readout Badge
    ctx.save();
    ctx.fillStyle = '#00ffcc';
    ctx.font = '700 12px "Share Tech Mono", monospace, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`ZOOM: ${this.zoomLevel.toFixed(1)}X`, w - 16, 24);
    ctx.restore();

    // 2. Coordinate Grid Lines
    ctx.strokeStyle = 'rgba(0, 255, 204, 0.08)';
    ctx.lineWidth = 1;
    const cols = 8;
    for (let i = 1; i < cols; i++) {
      const gx = (w / cols) * i;
      ctx.beginPath();
      ctx.moveTo(gx, 0); ctx.lineTo(gx, h);
      ctx.stroke();

      const gy = (h / cols) * i;
      ctx.beginPath();
      ctx.moveTo(0, gy); ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // 3. Draw Sinai Gulf / Ocean Contours
    ctx.fillStyle = 'rgba(14, 116, 144, 0.12)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, w * 0.42, h * 0.40, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 4. Player Ship Position & Cruise Missile Range Ring
    if (this.playerUnit) {
      const pCanvas = worldToCanvas(this.playerUnit.position.x, this.playerUnit.position.z);
      const rangePx = metersToPixels(this.maxCruiseRange);

      // Max Range Circle (Green dashed)
      ctx.save();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(pCanvas.x, pCanvas.y, rangePx, 0, Math.PI * 2);
      ctx.stroke();

      // Soft range fill
      ctx.fillStyle = 'rgba(16, 185, 129, 0.03)';
      ctx.fill();
      ctx.restore();

      // Player Icon
      ctx.save();
      ctx.translate(pCanvas.x, pCanvas.y);
      ctx.rotate(this.playerUnit.heading || 0);

      const isAircraft = (this.playerUnit.domain === 'air' || this.playerUnit.baseClass === 'bomber' || this.playerUnit.baseClass === 'fighter' || this.playerUnit.type === 'bomber' || this.playerUnit.type === 'fighter');
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (isAircraft) {
        // Aircraft icon (arrowhead with wings)
        ctx.moveTo(0, -10);
        ctx.lineTo(8, 6);
        ctx.lineTo(2, 4);
        ctx.lineTo(0, 8);
        ctx.lineTo(-2, 4);
        ctx.lineTo(-8, 6);
      } else {
        // Ship icon
        ctx.moveTo(0, -9);
        ctx.lineTo(5, 7);
        ctx.lineTo(0, 4);
        ctx.lineTo(-5, 7);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Unit Label
      const pLabel = (this.playerUnit.baseClass === 'bomber' || this.playerUnit.type === 'bomber') ? 'YOU (BOMBER)' :
                     (this.playerUnit.baseClass === 'ship' || this.playerUnit.type === 'ship' || this.playerUnit.domain === 'sea') ? 'YOU (WARSHIP)' : 'YOU (PLAYER)';
      ctx.font = '700 11px Rajdhani, sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.fillText(pLabel, pCanvas.x, pCanvas.y + 16);
    }

    // 5. Enemy Structures
    const structures = mapData.structures || [];
    for (const st of structures) {
      if (st.isDestroyed) continue;
      const sc = worldToCanvas(st.position.x, st.position.z);
      const isPlayer = (st.team === 'player');
      const isSelected = this.selectedTargets.some(t => t.id === st.id);

      ctx.save();
      if (isSelected) {
        // Selection Reticle
        ctx.strokeStyle = '#00ffcc';
        ctx.lineWidth = 2;
        ctx.strokeRect(sc.x - 10, sc.y - 10, 20, 20);

        // Sequence badge & missile count
        const sTarget = this.selectedTargets.find(t => t.id === st.id);
        const sIdx = this.selectedTargets.indexOf(sTarget) + 1;
        const sCount = sTarget ? (sTarget.missileCount || 2) : 2;
        ctx.fillStyle = '#00ffcc';
        ctx.fillRect(sc.x + 8, sc.y - 14, 28, 12);
        ctx.fillStyle = '#021a14';
        ctx.font = '800 10px Rajdhani, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${sIdx} (${sCount}x)`, sc.x + 22, sc.y - 5);
      }

      ctx.fillStyle = isPlayer ? '#38bdf8' : '#ef4444';
      ctx.strokeStyle = isPlayer ? '#7dd3fc' : '#f87171';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 10px Rajdhani, sans-serif';
      ctx.fillStyle = isPlayer ? '#93c5fd' : '#fca5a5';
      ctx.textAlign = 'center';
      const locStName = (i18n.lang === 'fa' && st.nameFa) ? st.nameFa : st.name;
      ctx.fillText(locStName, sc.x, sc.y + 14);
      ctx.restore();
    }

    // 6. Units
    const units = mapData.units || [];
    for (const u of units) {
      if (u.id === this.playerUnit?.id) continue;
      const uc = worldToCanvas(u.position.x, u.position.z);
      const isPlayer = (u.team === 'player');
      const isSelected = this.selectedTargets.some(t => t.id === u.id);
      const cand = {
        id: u.id,
        type: 'unit',
        domain: u.domain,
        baseClass: u.baseClass,
        unitType: u.type
      };
      const isValidTarget = isPlayer || this.isValidTargetForWeapon(cand, wpn);

      ctx.save();
      if (!isValidTarget) {
        ctx.globalAlpha = 0.3; // Muted display for units that cannot be targeted with this weapon
      }

      if (isSelected) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(uc.x - 9, uc.y - 9, 18, 18);

        const uTarget = this.selectedTargets.find(t => t.id === u.id);
        const sIdx = this.selectedTargets.indexOf(uTarget) + 1;
        const sCount = uTarget ? (uTarget.missileCount || 2) : 2;
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(uc.x + 8, uc.y - 14, 28, 12);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 10px Rajdhani, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${sIdx} (${sCount}x)`, uc.x + 22, uc.y - 5);
      }

      ctx.fillStyle = isPlayer ? '#38bdf8' : '#f87171';
      ctx.beginPath();
      ctx.arc(uc.x, uc.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Hover Indicator
    if (this.hoveredTarget) {
      const hc = worldToCanvas(this.hoveredTarget.position.x, this.hoveredTarget.position.z);
      ctx.save();
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(hc.x, hc.y, 12 + Math.sin(this.pulsePhase * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
