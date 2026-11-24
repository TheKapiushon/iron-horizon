/**
 * GroundDebugOverlay (F8) - Real-time diagnostic visualizer for ground vehicle contact raycasts,
 * suspension clearances, ridge crest tracking, and penetration telemetry.
 */

import * as THREE from 'three';

export class GroundDebugOverlay {
  constructor(container = document.body, scene = null) {
    this.container = container || (typeof document !== 'undefined' ? document.body : null);
    this.scene = scene;
    this.isOpen = false;
    this.wrapper = null;
    this.debugGroup = null;
    this.frameCount = 0;

    if (this.scene) {
      this.debugGroup = new THREE.Group();
      this.debugGroup.name = 'groundDebugGroup';
      this.scene.add(this.debugGroup);
    }

    this._initDom();
    this._attachKeyHook();
  }

  setScene(scene) {
    if (this.debugGroup && this.scene) {
      this.scene.remove(this.debugGroup);
    }
    this.scene = scene;
    if (this.scene) {
      if (!this.debugGroup) {
        this.debugGroup = new THREE.Group();
        this.debugGroup.name = 'groundDebugGroup';
      }
      this.scene.add(this.debugGroup);
    }
  }

  _initDom() {
    if (typeof document === 'undefined') return;

    this.wrapper = document.createElement('div');
    this.wrapper.id = 'ground-debug-overlay';
    this.wrapper.style.cssText = `
      position: fixed;
      top: 14px;
      left: 14px;
      width: 480px;
      max-height: 88vh;
      background: rgba(11, 19, 33, 0.94);
      border: 1px solid #10b981;
      border-radius: 8px;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.85), 0 0 16px rgba(16, 185, 129, 0.3);
      color: #e2e8f0;
      font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
      font-size: 11px;
      line-height: 1.4;
      z-index: 99998;
      display: none;
      flex-direction: column;
      pointer-events: auto;
      backdrop-filter: blur(8px);
      overflow: hidden;
    `;

    this.wrapper.innerHTML = `
      <div style="background: rgba(16, 185, 129, 0.18); border-bottom: 1px solid rgba(16, 185, 129, 0.4); padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-weight: bold; color: #10b981; font-size: 12px; letter-spacing: 0.5px;">📐 GROUND CONTACT TELEMETRY [F8]</span>
        <button id="btn-close-ground-debug" style="background: transparent; border: 1px solid #64748b; color: #94a3b8; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-size: 10px;">F8 / CLOSE</button>
      </div>

      <div id="ground-debug-content" style="padding: 10px 12px; overflow-y: auto; max-height: calc(88vh - 42px); display: flex; flex-direction: column; gap: 8px;">
        <div style="color: #94a3b8;">Initializing telemetry...</div>
      </div>
    `;

    if (this.container) {
      this.container.appendChild(this.wrapper);
    }

    const closeBtn = this.wrapper.querySelector('#btn-close-ground-debug');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggle();
      });
    }
  }

  _attachKeyHook() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (e.key === 'F8') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle() {
    this.isOpen = !this.isOpen;
    if (this.wrapper) {
      this.wrapper.style.display = this.isOpen ? 'flex' : 'none';
    }
    if (!this.isOpen && this.debugGroup) {
      while (this.debugGroup.children.length > 0) {
        const c = this.debugGroup.children[0];
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
        this.debugGroup.remove(c);
      }
    }
    console.log(`[GroundDebugOverlay] F8 Ground Contact Debug: ${this.isOpen ? 'ENABLED' : 'DISABLED'}`);
  }

  update(gameState) {
    if (!this.isOpen || !gameState) return;

    this.frameCount++;
    const allUnits = (typeof gameState.getUnits === 'function') ? gameState.getUnits() : (gameState.units || []);
    const groundUnits = allUnits.filter(u => u.domain === 'land' || u.type === 'tank' || u.baseClass === 'tank' || u.isSam);

    // 1. Clear old 3D visual lines
    if (this.debugGroup) {
      while (this.debugGroup.children.length > 0) {
        const c = this.debugGroup.children[0];
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
        this.debugGroup.remove(c);
      }
    }

    let cardsHtml = '';
    const telemetryLogs = [];

    for (const unit of groundUnits) {
      const uY = unit.position.y;
      const gOffset = (unit.groundOffset !== undefined && unit.groundOffset >= 1.0) ? unit.groundOffset : 2.0;
      const pts = unit.contactPoints || [];
      const pitchDeg = ((unit.pitch || 0) * 180 / Math.PI).toFixed(1);
      const rollDeg = ((unit.roll || 0) * 180 / Math.PI).toFixed(1);

      let unitMaxPen = 0;
      let ptsHtml = '';

      for (const pt of pts) {
        const dx = pt.dx !== undefined ? pt.dx : 0;
        const dz = pt.dz !== undefined ? pt.dz : 0;
        const dy = -Math.sin(unit.pitch || 0) * dz + Math.sin(unit.roll || 0) * dx - gOffset;
        const ptWorldY = uY + dy;
        const clearance = ptWorldY - pt.y; // distance above terrain
        const penetration = -clearance;
        if (penetration > unitMaxPen) unitMaxPen = penetration;

        const isSafe = clearance >= 0.01;
        const statusColor = isSafe ? '#10b981' : (penetration <= 0.10 ? '#f59e0b' : '#ef4444');
        const clrCm = (clearance * 100).toFixed(1);

        ptsHtml += `
          <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid ${statusColor}; border-radius: 4px; padding: 3px 6px; font-size: 10px;">
            <span style="color: #94a3b8;">${pt.name}:</span>
            <span style="color: ${statusColor}; font-weight: bold;">${clrCm}cm</span>
          </div>
        `;

        // 3D Raycast line visualization
        if (this.debugGroup) {
          const rayTop = new THREE.Vector3(pt.x, ptWorldY + 0.35, pt.z);
          const rayBottom = new THREE.Vector3(pt.x, pt.y, pt.z);
          const geom = new THREE.BufferGeometry().setFromPoints([rayTop, rayBottom]);
          const lineMat = new THREE.LineBasicMaterial({
            color: isSafe ? 0x10b981 : 0xef4444,
            linewidth: 2,
            depthTest: false
          });
          const line = new THREE.Line(geom, lineMat);
          line.renderOrder = 999;
          this.debugGroup.add(line);

          // Contact dot sphere
          const sphereGeom = new THREE.SphereGeometry(0.08, 6, 6);
          const sphereMat = new THREE.MeshBasicMaterial({
            color: isSafe ? 0x34d399 : 0xf87171,
            depthTest: false
          });
          const sphere = new THREE.Mesh(sphereGeom, sphereMat);
          sphere.position.set(pt.x, pt.y, pt.z);
          sphere.renderOrder = 1000;
          this.debugGroup.add(sphere);
        }
      }

      const penCm = (unitMaxPen * 100).toFixed(2);
      const isCompliant = unitMaxPen <= 0.10;
      const cardColor = isCompliant ? '#10b981' : '#ef4444';

      cardsHtml += `
        <div style="background: rgba(15, 23, 42, 0.88); border: 1px solid ${cardColor}; border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: bold; color: #38bdf8;">${unit.name || unit.type} <span style="font-size: 10px; color: #94a3b8;">(${unit.id})</span></span>
            <span style="padding: 1px 6px; border-radius: 3px; background: ${isCompliant ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'}; color: ${cardColor}; font-weight: bold;">
              ${isCompliant ? 'SURFACE SECURE' : 'PENETRATING'} (${penCm}cm)
            </span>
          </div>
          <div style="display: flex; justify-content: space-between; color: #cbd5e1; font-size: 10px;">
            <span>Y: ${uY.toFixed(2)}m | Pit: ${pitchDeg}° | Rol: ${rollDeg}°</span>
            <span>Speed: ${(unit.speed || 0).toFixed(1)} m/s</span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 2px;">
            ${ptsHtml}
          </div>
        </div>
      `;

      telemetryLogs.push(`[${unit.id}] Pen=${penCm}cm (Max <= 10cm: ${isCompliant})`);
    }

    if (cardsHtml === '') {
      cardsHtml = '<div style="color: #94a3b8; padding: 12px; text-align: center;">No active ground units currently in battlefield</div>';
    }

    const contentEl = this.wrapper ? this.wrapper.querySelector('#ground-debug-content') : null;
    if (contentEl) {
      contentEl.innerHTML = `
        <div style="display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; border-bottom: 1px solid #334155; padding-bottom: 4px;">
          <span>ACTIVE VEHICLES: <strong style="color: #38bdf8;">${groundUnits.length}</strong></span>
          <span>MAX PENETRATION REQ: <strong style="color: #10b981;">&le; 0.10m (10cm)</strong></span>
        </div>
        ${cardsHtml}
      `;
    }

    // Print penetration of every ground unit per frame/second
    if (this.frameCount % 60 === 0 && telemetryLogs.length > 0) {
      console.log(`[F8 Ground Contact Telemetry - Frame ${this.frameCount}] ` + telemetryLogs.join(' | '));
    }
  }

  dispose() {
    if (this.wrapper && this.wrapper.parentNode) {
      this.wrapper.parentNode.removeChild(this.wrapper);
    }
    if (this.debugGroup && this.scene) {
      this.scene.remove(this.debugGroup);
    }
  }
}
