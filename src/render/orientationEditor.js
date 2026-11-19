/**
 * Iron Horizon - Model Lab Orientation Fixer & Arrow Gizmo Editor
 * 
 * Provides interactive 3D arrow gizmos and orientation controls for:
 * 1. Visualizing model forward nose (+Z) and up (+Y) direction in real-time.
 * 2. Rotating models by 90/180 degrees along X (pitch), Y (yaw), Z (roll).
 * 3. Mirroring models along X/Y/Z axes.
 * 4. Exporting and saving authoritative overrides to data/model_overrides.json.
 */

import * as THREE from 'three';
import { modelOverridesCatalog, MODEL_CATALOG } from './modelConfig.js';

export class OrientationEditor {
  /**
   * @param {import('./modelLab.js').ModelLab} modelLab 
   */
  constructor(modelLab) {
    this.modelLab = modelLab;
    this.scene = modelLab.scene;
    this.camera = modelLab.camera;
    this.renderer = modelLab.renderer;
    this.controls = modelLab.controls;

    this.isActive = false;
    this.activeModelId = 'f-35';

    // In-memory overrides cache
    this.overrides = JSON.parse(JSON.stringify(modelOverridesCatalog.overrides || {}));

    // 3D Gizmo Group
    this.gizmoGroup = new THREE.Group();
    this.gizmoGroup.name = 'orientationGizmoGroup';
    this.scene.add(this.gizmoGroup);

    this.buildUI();
  }

  buildUI() {
    this.panel = document.createElement('div');
    this.panel.id = 'orientation-editor-panel';
    this.panel.style.cssText = `
      position: absolute;
      top: 80px;
      left: 20px;
      width: 360px;
      background: rgba(15, 23, 42, 0.95);
      border: 2px solid #00e5ff;
      border-radius: 12px;
      padding: 16px;
      color: #f8fafc;
      font-family: 'Segoe UI', system-ui, sans-serif;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.8), 0 0 20px rgba(0, 229, 255, 0.2);
      backdrop-filter: blur(12px);
      z-index: 1200;
      display: none;
      pointer-events: auto;
    `;

    this.panel.innerHTML = `
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1e293b; padding-bottom: 10px; margin-bottom: 12px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <div style="width: 10px; height: 10px; background: #00e5ff; border-radius: 50%; box-shadow: 0 0 8px #00e5ff;"></div>
          <span style="font-weight: 800; font-size: 15px; letter-spacing: 0.5px;">ORIENTATION FIXER</span>
        </div>
        <button id="orient-close-btn" style="background: none; border: none; color: #94a3b8; font-size: 18px; cursor: pointer;">✕</button>
      </div>

      <!-- Model Selector -->
      <div style="margin-bottom: 12px;">
        <label style="font-size: 11px; font-weight: bold; color: #38bdf8; text-transform: uppercase;">Active Model:</label>
        <select id="orient-model-select" style="width: 100%; margin-top: 4px; padding: 6px 10px; background: #0f172a; color: #ffffff; border: 1px solid #334155; border-radius: 6px; font-size: 13px;">
        </select>
      </div>

      <!-- Current Orientation Telemetry -->
      <div style="background: #090d16; border: 1px solid #1e293b; border-radius: 8px; padding: 10px; margin-bottom: 14px; font-family: monospace; font-size: 12px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
          <span style="color: #94a3b8;">Forward Axis (Nose):</span>
          <span id="telemetry-fwd-axis" style="color: #00ffcc; font-weight: bold;">+Z</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
          <span style="color: #94a3b8;">Up Axis (Vertical):</span>
          <span id="telemetry-up-axis" style="color: #facc15; font-weight: bold;">+Y</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
          <span style="color: #94a3b8;">Euler Rotation:</span>
          <span id="telemetry-rotation" style="color: #38bdf8;">[0°, 0°, 0°]</span>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: #94a3b8;">Mirror Scale:</span>
          <span id="telemetry-mirror" style="color: #e2e8f0;">[1, 1, 1]</span>
        </div>
      </div>

      <!-- Rotation Buttons Grid -->
      <div style="margin-bottom: 12px;">
        <label style="font-size: 11px; font-weight: bold; color: #38bdf8; text-transform: uppercase;">Step Rotation (Degrees):</label>
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 6px;">
          <button id="btn-rot-yaw-pos" style="background: #1e293b; color: #38bdf8; border: 1px solid #0284c7; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Yaw +90°</button>
          <button id="btn-rot-yaw-neg" style="background: #1e293b; color: #38bdf8; border: 1px solid #0284c7; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Yaw -90°</button>
          <button id="btn-rot-yaw-180" style="background: #0369a1; color: #ffffff; border: 1px solid #0284c7; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Yaw 180°</button>
          <button id="btn-rot-pitch-pos" style="background: #1e293b; color: #facc15; border: 1px solid #ca8a04; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Pitch +90°</button>
          <button id="btn-rot-pitch-neg" style="background: #1e293b; color: #facc15; border: 1px solid #ca8a04; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Pitch -90°</button>
          <button id="btn-rot-pitch-180" style="background: #854d0e; color: #ffffff; border: 1px solid #ca8a04; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Pitch 180°</button>
          <button id="btn-rot-roll-pos" style="background: #1e293b; color: #ec4899; border: 1px solid #db2777; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Roll +90°</button>
          <button id="btn-rot-roll-neg" style="background: #1e293b; color: #ec4899; border: 1px solid #db2777; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Roll -90°</button>
          <button id="btn-rot-roll-180" style="background: #9d174d; color: #ffffff; border: 1px solid #db2777; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Roll 180°</button>
        </div>
      </div>

      <!-- Mirroring Buttons -->
      <div style="margin-bottom: 14px;">
        <label style="font-size: 11px; font-weight: bold; color: #38bdf8; text-transform: uppercase;">Axis Mirroring:</label>
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 6px;">
          <button id="btn-mirror-x" style="background: #1e293b; color: #f43f5e; border: 1px solid #e11d48; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Flip X (L/R)</button>
          <button id="btn-mirror-y" style="background: #1e293b; color: #facc15; border: 1px solid #ca8a04; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Flip Y (Up/Dn)</button>
          <button id="btn-mirror-z" style="background: #1e293b; color: #00ffcc; border: 1px solid #0d9488; padding: 6px 4px; border-radius: 6px; font-size: 11px; font-weight: bold; cursor: pointer;">Flip Z (Fwd/Bk)</button>
        </div>
      </div>

      <!-- Action Buttons -->
      <div style="display: flex; gap: 8px;">
        <button id="btn-reset-orient" style="flex: 1; background: #334155; color: #ffffff; border: none; padding: 8px; border-radius: 6px; font-size: 12px; font-weight: bold; cursor: pointer;">↺ Reset</button>
        <button id="btn-save-overrides" style="flex: 2; background: #059669; color: #ffffff; border: none; padding: 8px; border-radius: 6px; font-size: 12px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">💾 Save Overrides JSON</button>
      </div>

      <div id="orient-save-status" style="margin-top: 8px; font-size: 11px; text-align: center; color: #10b981; display: none;">
        ✓ Saved to data/model_overrides.json
      </div>
    `;

    document.body.appendChild(this.panel);

    // Wire Event Listeners
    this.panel.querySelector('#orient-close-btn').addEventListener('click', () => this.close());
    const sel = this.panel.querySelector('#orient-model-select');
    sel.addEventListener('change', (e) => {
      this.activeModelId = e.target.value;
      this.modelLab.focusModel(this.activeModelId);
      this.updateTelemetry();
      this.updateGizmos();
    });

    // Rotation handlers
    this.panel.querySelector('#btn-rot-yaw-pos').addEventListener('click', () => this.applyRotation(0, Math.PI * 0.5, 0));
    this.panel.querySelector('#btn-rot-yaw-neg').addEventListener('click', () => this.applyRotation(0, -Math.PI * 0.5, 0));
    this.panel.querySelector('#btn-rot-yaw-180').addEventListener('click', () => this.applyRotation(0, Math.PI, 0));

    this.panel.querySelector('#btn-rot-pitch-pos').addEventListener('click', () => this.applyRotation(Math.PI * 0.5, 0, 0));
    this.panel.querySelector('#btn-rot-pitch-neg').addEventListener('click', () => this.applyRotation(-Math.PI * 0.5, 0, 0));
    this.panel.querySelector('#btn-rot-pitch-180').addEventListener('click', () => this.applyRotation(Math.PI, 0, 0));

    this.panel.querySelector('#btn-rot-roll-pos').addEventListener('click', () => this.applyRotation(0, 0, Math.PI * 0.5));
    this.panel.querySelector('#btn-rot-roll-neg').addEventListener('click', () => this.applyRotation(0, 0, -Math.PI * 0.5));
    this.panel.querySelector('#btn-rot-roll-180').addEventListener('click', () => this.applyRotation(0, 0, Math.PI));

    // Mirror handlers
    this.panel.querySelector('#btn-mirror-x').addEventListener('click', () => this.applyMirror(0));
    this.panel.querySelector('#btn-mirror-y').addEventListener('click', () => this.applyMirror(1));
    this.panel.querySelector('#btn-mirror-z').addEventListener('click', () => this.applyMirror(2));

    this.panel.querySelector('#btn-reset-orient').addEventListener('click', () => this.resetOrientation());
    this.panel.querySelector('#btn-save-overrides').addEventListener('click', () => this.saveOverrides());
  }

  open(modelId = null) {
    this.isActive = true;
    if (modelId) this.activeModelId = modelId;
    this.populateModelSelect();
    this.panel.style.display = 'block';
    this.updateTelemetry();
    this.updateGizmos();
  }

  close() {
    this.isActive = false;
    this.panel.style.display = 'none';
    this.gizmoGroup.clear();
  }

  populateModelSelect() {
    const sel = this.panel.querySelector('#orient-model-select');
    sel.innerHTML = '';
    const keys = Array.from(this.modelLab.modelRegistry.keys()).sort();
    keys.forEach(id => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      if (id === this.activeModelId) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  getCurrentOverride(modelId) {
    if (!this.overrides[modelId]) {
      const reg = this.modelLab.modelRegistry.get(modelId);
      const conf = reg?.config || {};
      this.overrides[modelId] = {
        forwardAxis: '+Z',
        upAxis: '+Y',
        rotation: [...(conf.rotation || [0, 0, 0])],
        mirror: [1, 1, 1]
      };
    }
    return this.overrides[modelId];
  }

  applyRotation(rx, ry, rz) {
    const o = this.getCurrentOverride(this.activeModelId);
    o.rotation[0] = (o.rotation[0] + rx) % (Math.PI * 2);
    o.rotation[1] = (o.rotation[1] + ry) % (Math.PI * 2);
    o.rotation[2] = (o.rotation[2] + rz) % (Math.PI * 2);

    this.applyToSceneInstance(this.activeModelId, o);
    this.updateTelemetry();
    this.updateGizmos();
  }

  applyMirror(axisIndex) {
    const o = this.getCurrentOverride(this.activeModelId);
    if (!o.mirror) o.mirror = [1, 1, 1];
    o.mirror[axisIndex] *= -1;

    this.applyToSceneInstance(this.activeModelId, o);
    this.updateTelemetry();
    this.updateGizmos();
  }

  resetOrientation() {
    const reg = this.modelLab.modelRegistry.get(this.activeModelId);
    const conf = reg?.config || {};
    this.overrides[this.activeModelId] = {
      forwardAxis: '+Z',
      upAxis: '+Y',
      rotation: [...(conf.rotation || [0, 0, 0])],
      mirror: [1, 1, 1]
    };

    this.applyToSceneInstance(this.activeModelId, this.overrides[this.activeModelId]);
    this.updateTelemetry();
    this.updateGizmos();
  }

  applyToSceneInstance(modelId, override) {
    const reg = this.modelLab.modelRegistry.get(modelId);
    if (!reg || !reg.modelInstance) return;

    const instance = reg.modelInstance;
    const meshVisual = instance.getObjectByName('meshVisual');
    const scaledNode = instance.getObjectByName('innerModelTransform');

    if (meshVisual && override.rotation) {
      meshVisual.rotation.set(override.rotation[0], override.rotation[1], override.rotation[2]);
    }

    if (scaledNode && override.mirror) {
      const baseScale = reg.config.scale || 1.0;
      scaledNode.scale.set(
        baseScale * override.mirror[0],
        baseScale * override.mirror[1],
        baseScale * override.mirror[2]
      );
    }

    // Update BoxHelper
    if (reg.boxHelper) {
      reg.boxHelper.update();
    }
  }

  updateTelemetry() {
    const o = this.getCurrentOverride(this.activeModelId);
    const degs = o.rotation.map(r => Math.round(r * 180 / Math.PI));
    this.panel.querySelector('#telemetry-fwd-axis').textContent = o.forwardAxis || '+Z';
    this.panel.querySelector('#telemetry-up-axis').textContent = o.upAxis || '+Y';
    this.panel.querySelector('#telemetry-rotation').textContent = `[${degs[0]}°, ${degs[1]}°, ${degs[2]}°]`;
    this.panel.querySelector('#telemetry-mirror').textContent = `[${o.mirror?.[0] ?? 1}, ${o.mirror?.[1] ?? 1}, ${o.mirror?.[2] ?? 1}]`;
  }

  updateGizmos() {
    this.gizmoGroup.clear();
    const reg = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!reg || !reg.group) return;

    const worldPos = new THREE.Vector3();
    reg.group.getWorldPosition(worldPos);

    const size = reg.size || new THREE.Vector3(10, 5, 15);
    const arrowLen = Math.max(size.z * 0.45, 4.0);
    const origin = new THREE.Vector3(worldPos.x, worldPos.y + Math.max(size.y * 0.5, 1.0), worldPos.z);

    // Forward Arrow (Cyan, +Z)
    const forwardArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      origin,
      arrowLen,
      0x00ffcc,
      arrowLen * 0.25,
      arrowLen * 0.15
    );
    this.gizmoGroup.add(forwardArrow);

    // Up Arrow (Yellow, +Y)
    const upArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      origin,
      arrowLen * 0.6,
      0xfacc15,
      arrowLen * 0.18,
      arrowLen * 0.12
    );
    this.gizmoGroup.add(upArrow);

    // Starboard Arrow (Rose, +X)
    const rightArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      origin,
      arrowLen * 0.5,
      0xf43f5e,
      arrowLen * 0.15,
      arrowLen * 0.1
    );
    this.gizmoGroup.add(rightArrow);
  }

  saveOverrides() {
    const payload = {
      metadata: {
        version: '1.0.0',
        authoritative: true,
        updatedAt: new Date().toISOString(),
        description: 'Permanent Model Orientation Overrides (Forward +Z, Up +Y)'
      },
      overrides: this.overrides
    };

    window.lastSavedModelOverrides = payload;

    // Trigger file download in browser
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'model_overrides.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    const statusEl = this.panel.querySelector('#orient-save-status');
    if (statusEl) {
      statusEl.style.display = 'block';
      setTimeout(() => { statusEl.style.display = 'none'; }, 4000);
    }

    console.log('[OrientationEditor] Overrides saved:', payload);
  }
}
