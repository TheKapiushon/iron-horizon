/**
 * Iron Horizon - Model Lab Hardpoint Editor & Calibrator
 * 
 * Provides interactive 3D click-and-drag marker positioning for vehicle hardpoints,
 * mount type customization, geometric auto-suggestion, loadout mode preview
 * (Full / Partial / Empty), internal bay door actuation, and JSON export.
 */

import * as THREE from 'three';
import { hardpointsCatalog, metersToLocal, localToMeters, MODEL_CATALOG } from './modelConfig.js';
import { createFighterHardpointsVisual } from './weaponVisuals.js';

export class HardpointEditor {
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
    this.activeModelId = null;
    this.selectedHpId = null;
    this.loadoutMode = 'full'; // 'full' | 'partial' | 'empty'
    this.doorsOpen = false;

    // 3D Visuals
    this.editorGroup = new THREE.Group();
    this.editorGroup.name = 'hardpointEditorGroup';
    this.scene.add(this.editorGroup);

    this.markers = new Map(); // hpId -> { group, handleMesh, badgeSprite, hardpoint }
    this.markerHandles = [];  // Array of Meshes for raycasting

    // Drag interaction state
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.draggedMarker = null;
    this.dragPlane = new THREE.Plane();
    this.planeIntersect = new THREE.Vector3();
    this.dragOffset = new THREE.Vector3();
    this.dragAxis = 'XZ'; // 'XZ' or 'Y' (with Shift key)

    // DOM UI
    this.panelElement = null;

    // Bind event handlers
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);

    this.initDOM();
  }

  initDOM() {
    const panel = document.createElement('div');
    panel.id = 'hardpoint-editor-panel';
    panel.style.cssText = `
      position: absolute;
      top: 16px;
      right: 20px;
      width: 390px;
      max-height: calc(100vh - 40px);
      background: rgba(11, 17, 28, 0.95);
      border: 1px solid #0284c7;
      border-radius: 14px;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.75);
      backdrop-filter: blur(12px);
      color: #e2e8f0;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      z-index: 1100;
      display: none;
      flex-direction: column;
      overflow: hidden;
      user-select: none;
    `;

    panel.innerHTML = `
      <!-- Header -->
      <div style="padding: 14px 18px; background: rgba(2, 132, 199, 0.15); border-bottom: 1px solid #1e293b; display: flex; align-items: center; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 18px;">🎯</span>
          <h2 style="margin: 0; font-size: 15px; font-weight: 800; letter-spacing: 0.5px; color: #38bdf8;">HARDPOINT CALIBRATOR</h2>
        </div>
        <button id="hp-close-btn" style="background: none; border: none; color: #94a3b8; font-size: 18px; cursor: pointer; padding: 2px 6px; border-radius: 4px;">✕</button>
      </div>

      <!-- Scrollable Body -->
      <div id="hp-editor-body" style="padding: 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; font-size: 12px;">
        
        <!-- Active Model Selection & Navigation -->
        <div>
          <label style="font-weight: 700; color: #94a3b8; display: block; margin-bottom: 5px;">ACTIVE VEHICLE</label>
          <select id="hp-model-select" style="width: 100%; background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; font-size: 12px;">
          </select>
        </div>

        <!-- Loadout & Visual Testing Controls -->
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 10px;">
          <div style="font-weight: 700; color: #94a3b8; margin-bottom: 6px;">LOADOUT PREVIEW</div>
          <div style="display: flex; gap: 6px; margin-bottom: 8px;">
            <button id="btn-loadout-full" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #0284c7; color: #fff; border: 1px solid #0369a1; border-radius: 5px; cursor: pointer;">FULL</button>
            <button id="btn-loadout-partial" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #1e293b; color: #94a3b8; border: 1px solid #334155; border-radius: 5px; cursor: pointer;">PARTIAL</button>
            <button id="btn-loadout-empty" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #1e293b; color: #94a3b8; border: 1px solid #334155; border-radius: 5px; cursor: pointer;">EMPTY</button>
          </div>
          <button id="btn-toggle-bay-doors" style="width: 100%; padding: 6px; font-size: 11px; font-weight: bold; background: #1e293b; color: #fbbf24; border: 1px solid #d97706; border-radius: 5px; cursor: pointer;">
            🚪 INTERNAL BAY DOORS: CLOSED
          </button>
        </div>

        <!-- Auto Suggest Button & Notice -->
        <div style="background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 8px; padding: 10px;">
          <button id="btn-auto-suggest" style="width: 100%; padding: 7px; font-size: 12px; font-weight: bold; background: #d97706; color: #ffffff; border: none; border-radius: 6px; cursor: pointer; margin-bottom: 6px;">
            🪄 AUTO-SUGGEST FROM 3D GEOMETRY
          </button>
          <div style="font-size: 10.5px; line-height: 1.4; color: #fde68a;">
            ⚠️ <b>Visual Confirmation Required:</b> Initial positions are computed from bounding bounds. Always inspect markers visually and fine-tune coordinates before saving.
          </div>
        </div>

        <!-- Hardpoints Station List -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <label style="font-weight: 700; color: #94a3b8;">STATIONS (<span id="hp-count-badge">0</span>)</label>
            <button id="btn-add-station" style="background: #10b981; color: white; border: none; border-radius: 4px; padding: 3px 8px; font-size: 11px; font-weight: bold; cursor: pointer;">+ ADD</button>
          </div>
          <div id="hp-stations-list" style="max-height: 130px; overflow-y: auto; background: #070c14; border: 1px solid #1e293b; border-radius: 6px; display: flex; flex-direction: column;">
          </div>
        </div>

        <!-- Selected Station Inspector -->
        <div id="hp-station-inspector" style="background: #0d1522; border: 1px solid #1e293b; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px;">
          <div style="font-weight: 700; color: #38bdf8; font-size: 12px; border-bottom: 1px solid #1e293b; padding-bottom: 4px;">
            STATION INSPECTOR: <span id="insp-hp-id" style="color: #f8fafc; font-family: monospace;">NONE</span>
          </div>

          <div style="display: flex; gap: 8px;">
            <div style="flex: 1;">
              <label style="color: #64748b; font-size: 10px; display: block;">STATION ID</label>
              <input id="insp-input-id" type="text" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;" />
            </div>
            <div style="flex: 1;">
              <label style="color: #64748b; font-size: 10px; display: block;">MOUNT TYPE</label>
              <select id="insp-select-mount" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;">
                <option value="external_pylon">External Pylon</option>
                <option value="internal_bay">Internal Bay</option>
                <option value="vls_cell">VLS Cell</option>
                <option value="launcher_tube">Launcher Tube</option>
                <option value="turret">Turret / Muzzle</option>
              </select>
            </div>
          </div>

          <!-- Position Coordinates X, Y, Z -->
          <div>
            <label style="color: #64748b; font-size: 10px; display: block; margin-bottom: 3px;">LOCAL POSITION (Meters) [Hold Shift to drag Y height]</label>
            <div style="display: flex; gap: 6px;">
              <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                <span style="font-size: 10px; color: #ef4444; font-weight: bold;">X (Lateral)</span>
                <input id="insp-pos-x" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
              </div>
              <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                <span style="font-size: 10px; color: #22c55e; font-weight: bold;">Y (Vertical)</span>
                <input id="insp-pos-y" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
              </div>
              <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                <span style="font-size: 10px; color: #3b82f6; font-weight: bold;">Z (Longitudinal)</span>
                <input id="insp-pos-z" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
              </div>
            </div>
          </div>

          <!-- Station Operations: Mirror, Delete -->
          <div style="display: flex; gap: 6px; margin-top: 4px;">
            <button id="btn-mirror-station" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #4f46e5; color: white; border: none; border-radius: 4px; cursor: pointer;">🪞 MIRROR X</button>
            <button id="btn-delete-station" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer;">🗑️ DELETE</button>
          </div>
        </div>

        <!-- Export & Save Actions -->
        <div style="display: flex; gap: 8px;">
          <button id="btn-export-json" style="flex: 1; padding: 8px; font-size: 12px; font-weight: bold; background: #0284c7; color: white; border: none; border-radius: 6px; cursor: pointer;">
            💾 EXPORT JSON
          </button>
          <button id="btn-copy-json" style="padding: 8px 12px; font-size: 12px; font-weight: bold; background: #334155; color: white; border: none; border-radius: 6px; cursor: pointer;">
            📋 COPY
          </button>
        </div>

        <div id="hp-feedback-toast" style="display: none; padding: 6px 10px; background: #166534; border: 1px solid #22c55e; border-radius: 6px; color: #bbf7d0; font-size: 11px; text-align: center;">
        </div>

      </div>
    `;

    document.body.appendChild(panel);
    this.panelElement = panel;

    this.wirePanelEvents();
  }

  wirePanelEvents() {
    const p = this.panelElement;

    // Close button
    p.querySelector('#hp-close-btn').addEventListener('click', () => {
      this.close();
    });

    // Model Selector
    const modelSel = p.querySelector('#hp-model-select');
    modelSel.addEventListener('change', (e) => {
      const modelId = e.target.value;
      if (modelId) {
        this.open(modelId);
        this.modelLab.focusModel(modelId);
      }
    });

    // Loadout Mode Toggles
    const btnFull = p.querySelector('#btn-loadout-full');
    const btnPartial = p.querySelector('#btn-loadout-partial');
    const btnEmpty = p.querySelector('#btn-loadout-empty');

    const updateModeButtons = (mode) => {
      this.loadoutMode = mode;
      [btnFull, btnPartial, btnEmpty].forEach(b => {
        b.style.background = '#1e293b';
        b.style.color = '#94a3b8';
      });
      const activeBtn = mode === 'full' ? btnFull : (mode === 'partial' ? btnPartial : btnEmpty);
      activeBtn.style.background = '#0284c7';
      activeBtn.style.color = '#ffffff';
      this.refreshCurrentModelVisuals();
    };

    btnFull.addEventListener('click', () => updateModeButtons('full'));
    btnPartial.addEventListener('click', () => updateModeButtons('partial'));
    btnEmpty.addEventListener('click', () => updateModeButtons('empty'));

    // Bay Doors Toggle
    const btnBay = p.querySelector('#btn-toggle-bay-doors');
    btnBay.addEventListener('click', () => {
      this.doorsOpen = !this.doorsOpen;
      btnBay.textContent = this.doorsOpen ? '🚪 INTERNAL BAY DOORS: OPEN' : '🚪 INTERNAL BAY DOORS: CLOSED';
      btnBay.style.background = this.doorsOpen ? '#d97706' : '#1e293b';
      btnBay.style.color = this.doorsOpen ? '#ffffff' : '#fbbf24';
      this.refreshCurrentModelVisuals();
    });

    // Auto-Suggest Button
    p.querySelector('#btn-auto-suggest').addEventListener('click', () => {
      this.autoSuggestStations();
    });

    // Add Station
    p.querySelector('#btn-add-station').addEventListener('click', () => {
      this.addNewStation();
    });

    // Mirror Station
    p.querySelector('#btn-mirror-station').addEventListener('click', () => {
      this.mirrorSelectedStation();
    });

    // Delete Station
    p.querySelector('#btn-delete-station').addEventListener('click', () => {
      this.deleteSelectedStation();
    });

    // Inspector Inputs
    const idInput = p.querySelector('#insp-input-id');
    const mountSel = p.querySelector('#insp-select-mount');
    const posXInput = p.querySelector('#insp-pos-x');
    const posYInput = p.querySelector('#insp-pos-y');
    const posZInput = p.querySelector('#insp-pos-z');

    const applyInspectorChanges = () => {
      const hp = this.getSelectedHardpoint();
      if (!hp) return;

      const newId = idInput.value.trim();
      if (newId && newId !== hp.id) {
        hp.id = newId;
        this.selectedHpId = newId;
      }
      hp.mountType = mountSel.value;
      hp.localPosition.x = parseFloat(posXInput.value) || 0;
      hp.localPosition.y = parseFloat(posYInput.value) || 0;
      hp.localPosition.z = parseFloat(posZInput.value) || 0;

      this.rebuildMarkers();
      this.refreshCurrentModelVisuals();
      this.updateStationsListUI();
    };

    [posXInput, posYInput, posZInput].forEach(inp => {
      inp.addEventListener('input', applyInspectorChanges);
    });
    mountSel.addEventListener('change', applyInspectorChanges);
    idInput.addEventListener('change', applyInspectorChanges);

    // Export JSON
    p.querySelector('#btn-export-json').addEventListener('click', () => {
      this.exportJSONFile();
    });

    // Copy JSON
    p.querySelector('#btn-copy-json').addEventListener('click', () => {
      this.copyJSONToClipboard();
    });
  }

  showToast(message) {
    const toast = this.panelElement.querySelector('#hp-feedback-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.style.display = 'block';
    setTimeout(() => {
      toast.style.display = 'none';
    }, 3200);
  }

  open(modelId) {
    this.isActive = true;
    this.activeModelId = modelId;
    this.panelElement.style.display = 'flex';

    // Populate model select
    const sel = this.panelElement.querySelector('#hp-model-select');
    sel.innerHTML = '';
    const catalog = MODEL_CATALOG.models;
    Object.keys(catalog).sort().forEach(id => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = `${id} (${catalog[id].category || 'unit'})`;
      if (id === modelId) opt.selected = true;
      sel.appendChild(opt);
    });

    // Ensure catalog entry has hardpoints array
    if (!hardpointsCatalog.models) hardpointsCatalog.models = {};
    if (!hardpointsCatalog.models[modelId]) {
      hardpointsCatalog.models[modelId] = {
        modelId,
        category: catalog[modelId]?.category || 'fighter',
        hardpoints: []
      };
    }

    const hps = hardpointsCatalog.models[modelId].hardpoints;
    this.selectedHpId = hps.length > 0 ? hps[0].id : null;

    // Attach renderer pointer listeners
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.rebuildMarkers();
    this.updateStationsListUI();
    this.updateInspectorUI();
    this.refreshCurrentModelVisuals();
  }

  close() {
    this.isActive = false;
    this.panelElement.style.display = 'none';
    this.clearMarkers();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
  }

  clearMarkers() {
    while (this.editorGroup.children.length > 0) {
      const obj = this.editorGroup.children[0];
      this.editorGroup.remove(obj);
    }
    this.markers.clear();
    this.markerHandles = [];
  }

  getMountColor(mountType) {
    switch (mountType) {
      case 'internal_bay': return 0xf59e0b; // Amber / Orange
      case 'vls_cell': return 0x818cf8;     // Indigo
      case 'launcher_tube': return 0x10b981;// Emerald
      case 'turret': return 0xef4444;       // Crimson
      case 'external_pylon':
      default:
        return 0x00e5ff;                    // Cyan
    }
  }

  rebuildMarkers() {
    this.clearMarkers();
    if (!this.activeModelId) return;

    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];
    const modelPos = item.group.position;
    const modelScale = item.config.scale || 1.0;

    hps.forEach((hp, idx) => {
      const markerGroup = new THREE.Group();
      markerGroup.name = `marker_${hp.id}`;

      const colorHex = this.getMountColor(hp.mountType);

      // Handle Sphere
      const sphereGeo = new THREE.SphereGeometry(0.35, 16, 16);
      const sphereMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: (hp.id === this.selectedHpId) ? 0.6 : 0.2,
        roughness: 0.3,
        metalness: 0.8
      });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.userData = { isHardpointHandle: true, hpId: hp.id, markerGroup };
      markerGroup.add(sphere);
      this.markerHandles.push(sphere);

      // Ring around handle
      const ringGeo = new THREE.RingGeometry(0.45, 0.55, 24);
      ringGeo.rotateX(-Math.PI * 0.5);
      const ringMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      markerGroup.add(ring);

      // Forward direction arrow
      const arrowGeo = new THREE.ConeGeometry(0.12, 0.4, 8);
      arrowGeo.rotateX(Math.PI * 0.5);
      const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const arrow = new THREE.Mesh(arrowGeo, arrowMat);
      arrow.position.set(0, 0, 0.5);
      markerGroup.add(arrow);

      // 2D Text Badge Billboard
      const badge = this.createMarkerBadge(hp.id, hp.mountType, colorHex);
      badge.position.set(0, 0.8, 0);
      markerGroup.add(badge);

      // Position in world space: modelGroup.position + localPosition (scaled)
      const lx = hp.localPosition.x || 0;
      const ly = hp.localPosition.y || 0;
      const lz = hp.localPosition.z || 0;

      markerGroup.position.set(
        modelPos.x + lx * modelScale,
        modelPos.y + ly * modelScale,
        modelPos.z + lz * modelScale
      );

      this.editorGroup.add(markerGroup);
      this.markers.set(hp.id, { group: markerGroup, handleMesh: sphere, badgeSprite: badge, hardpoint: hp });
    });
  }

  createMarkerBadge(hpId, mountType, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 70;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    if (ctx.roundRect) ctx.roundRect(4, 4, 248, 62, 8);
    else ctx.fillRect(4, 4, 248, 62);
    ctx.fill();

    const hexStr = '#' + colorHex.toString(16).padStart(6, '0');
    ctx.strokeStyle = hexStr;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(hpId, 128, 28);

    ctx.font = '14px "Segoe UI", sans-serif';
    ctx.fillStyle = hexStr;
    ctx.fillText((mountType || 'pylon').toUpperCase(), 128, 52);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.2, 0.65, 1.0);
    return sprite;
  }

  updateStationsListUI() {
    const listEl = this.panelElement.querySelector('#hp-stations-list');
    const badgeEl = this.panelElement.querySelector('#hp-count-badge');
    if (!listEl) return;

    listEl.innerHTML = '';
    const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];
    if (badgeEl) badgeEl.textContent = hps.length;

    hps.forEach(hp => {
      const item = document.createElement('div');
      const isSelected = hp.id === this.selectedHpId;
      const colorHex = '#' + this.getMountColor(hp.mountType).toString(16).padStart(6, '0');

      item.style.cssText = `
        padding: 6px 10px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid #1e293b;
        cursor: pointer;
        background: ${isSelected ? 'rgba(2, 132, 199, 0.25)' : 'transparent'};
      `;

      item.innerHTML = `
        <div style="display: flex; align-items: center; gap: 6px;">
          <div style="width: 8px; height: 8px; border-radius: 50%; background: ${colorHex};"></div>
          <span style="font-family: monospace; font-weight: bold; color: ${isSelected ? '#38bdf8' : '#e2e8f0'};">${hp.id}</span>
        </div>
        <div style="font-size: 10px; color: #94a3b8; font-family: monospace;">
          (${hp.localPosition.x.toFixed(2)}, ${hp.localPosition.y.toFixed(2)}, ${hp.localPosition.z.toFixed(2)})
        </div>
      `;

      item.addEventListener('click', () => {
        this.selectedHpId = hp.id;
        this.updateStationsListUI();
        this.updateInspectorUI();
        this.rebuildMarkers();
      });

      listEl.appendChild(item);
    });
  }

  updateInspectorUI() {
    const p = this.panelElement;
    const hp = this.getSelectedHardpoint();

    const titleEl = p.querySelector('#insp-hp-id');
    const idInput = p.querySelector('#insp-input-id');
    const mountSel = p.querySelector('#insp-select-mount');
    const posXInput = p.querySelector('#insp-pos-x');
    const posYInput = p.querySelector('#insp-pos-y');
    const posZInput = p.querySelector('#insp-pos-z');

    if (!hp) {
      titleEl.textContent = 'NONE';
      idInput.value = '';
      posXInput.value = '';
      posYInput.value = '';
      posZInput.value = '';
      return;
    }

    titleEl.textContent = hp.id;
    idInput.value = hp.id;
    mountSel.value = hp.mountType || 'external_pylon';
    posXInput.value = (hp.localPosition.x || 0).toFixed(3);
    posYInput.value = (hp.localPosition.y || 0).toFixed(3);
    posZInput.value = (hp.localPosition.z || 0).toFixed(3);
  }

  getSelectedHardpoint() {
    if (!this.activeModelId || !this.selectedHpId) return null;
    const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];
    return hps.find(h => h.id === this.selectedHpId) || null;
  }

  refreshCurrentModelVisuals() {
    if (!this.activeModelId) return;
    const regItem = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!regItem || !regItem.group) return;

    const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];
    const modelScale = regItem.config.scale || 1.0;

    // Find innerModelTransform inside modelInstance
    const innerTransform = regItem.group.getObjectByName('innerModelTransform');
    if (innerTransform) {
      const existingVisual = innerTransform.getObjectByName('fighterHardpoints');
      if (existingVisual) {
        innerTransform.remove(existingVisual);
      }

      const newVisual = createFighterHardpointsVisual(
        { ...regItem.config, hardpoints: hps },
        modelScale,
        {
          hardpoints: hps,
          loadoutMode: this.loadoutMode,
          doorsOpen: this.doorsOpen
        }
      );
      innerTransform.add(newVisual);
    }
  }

  // ---------------------------------------------------------------------------
  // Pointer Drag Interaction
  // ---------------------------------------------------------------------------
  onPointerDown(e) {
    if (!this.isActive) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.markerHandles, false);

    if (intersects.length > 0) {
      const hit = intersects[0];
      const hpId = hit.object.userData.hpId;
      this.selectedHpId = hpId;
      this.draggedMarker = this.markers.get(hpId);

      // Disable orbit controls while dragging
      this.controls.enabled = false;

      // Define drag plane
      const markerWorldPos = this.draggedMarker.group.position;
      if (e.shiftKey) {
        // Shift key: drag vertically along Camera-facing plane
        this.dragAxis = 'Y';
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir, markerWorldPos);
      } else {
        // Normal: drag horizontally along ground-parallel plane (XZ)
        this.dragAxis = 'XZ';
        this.dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), markerWorldPos);
      }

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
        this.dragOffset.copy(markerWorldPos).sub(this.planeIntersect);
      }

      this.updateStationsListUI();
      this.updateInspectorUI();
      this.rebuildMarkers();
    }
  }

  onPointerMove(e) {
    if (!this.isActive || !this.draggedMarker) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);

    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
      const targetWorldPos = this.planeIntersect.clone().add(this.dragOffset);

      const regItem = this.modelLab.modelRegistry.get(this.activeModelId);
      if (!regItem) return;

      const modelPos = regItem.group.position;
      const modelScale = regItem.config.scale || 1.0;

      const hp = this.draggedMarker.hardpoint;

      if (this.dragAxis === 'XZ') {
        hp.localPosition.x = (targetWorldPos.x - modelPos.x) / modelScale;
        hp.localPosition.z = (targetWorldPos.z - modelPos.z) / modelScale;
      } else if (this.dragAxis === 'Y') {
        hp.localPosition.y = (targetWorldPos.y - modelPos.y) / modelScale;
      }

      // Update marker position live
      this.draggedMarker.group.position.set(
        modelPos.x + hp.localPosition.x * modelScale,
        modelPos.y + hp.localPosition.y * modelScale,
        modelPos.z + hp.localPosition.z * modelScale
      );

      this.updateInspectorUI();
      this.refreshCurrentModelVisuals();
    }
  }

  onPointerUp() {
    if (this.draggedMarker) {
      this.draggedMarker = null;
      this.controls.enabled = true;
      this.rebuildMarkers();
      this.updateStationsListUI();
      this.updateInspectorUI();
    }
  }

  // ---------------------------------------------------------------------------
  // Geometry Auto-Suggestion
  // ---------------------------------------------------------------------------
  autoSuggestStations() {
    if (!this.activeModelId) return;

    const regItem = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!regItem || !regItem.group) return;

    const size = regItem.size; // Computed from 3D bounding box
    const cat = regItem.cat || 'fighter';
    const span = size.x;
    const length = size.z;
    const height = size.y;

    const newHps = [];

    if (cat === 'fighter') {
      const wingY = -height * 0.12;
      newHps.push(
        { id: 'hp_wingtip_l', name: 'Left Wingtip Rail', localPosition: { x: -span * 0.48, y: wingY, z: -length * 0.05 }, mountType: 'external_pylon', maxWeight: 120, allowedCategories: ['aam_short'] },
        { id: 'hp_wingtip_r', name: 'Right Wingtip Rail', localPosition: { x: span * 0.48, y: wingY, z: -length * 0.05 }, mountType: 'external_pylon', maxWeight: 120, allowedCategories: ['aam_short'] },
        { id: 'hp_outboard_l', name: 'Left Outboard Pylon', localPosition: { x: -span * 0.35, y: wingY - 0.08, z: -length * 0.02 }, mountType: 'external_pylon', maxWeight: 450, allowedCategories: ['aam_medium', 'aam_short'] },
        { id: 'hp_outboard_r', name: 'Right Outboard Pylon', localPosition: { x: span * 0.35, y: wingY - 0.08, z: -length * 0.02 }, mountType: 'external_pylon', maxWeight: 450, allowedCategories: ['aam_medium', 'aam_short'] },
        { id: 'hp_inboard_l', name: 'Left Inboard Pylon', localPosition: { x: -span * 0.22, y: wingY - 0.1, z: 0.0 }, mountType: 'external_pylon', maxWeight: 1000, allowedCategories: ['aam_medium', 'bomb'] },
        { id: 'hp_inboard_r', name: 'Right Inboard Pylon', localPosition: { x: span * 0.22, y: wingY - 0.1, z: 0.0 }, mountType: 'external_pylon', maxWeight: 1000, allowedCategories: ['aam_medium', 'bomb'] },
        { id: 'hp_fuselage_c', name: 'Centerline Belly Station', localPosition: { x: 0, y: -height * 0.32, z: 0.1 }, mountType: 'external_pylon', maxWeight: 1500, allowedCategories: ['bomb_heavy', 'aam_medium'] }
      );
    } else if (cat === 'bomber') {
      // Bombers carry ONLY bombs inside internal bays
      const bayY = -height * 0.18;
      newHps.push(
        { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0, y: bayY, z: length * 0.12 }, mountType: 'internal_bay', maxWeight: 8000, allowedCategories: ['bomb_heavy', 'bomb'] },
        { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0, y: bayY, z: -length * 0.12 }, mountType: 'internal_bay', maxWeight: 8000, allowedCategories: ['bomb_heavy', 'bomb'] }
      );
    } else if (cat === 'ship') {
      newHps.push(
        { id: 'vls_bow_bank_1', name: 'Bow VLS Cell 1', localPosition: { x: -span * 0.12, y: height * 0.35, z: length * 0.32 }, mountType: 'vls_cell', maxWeight: 1800, allowedCategories: ['cruise_missile', 'sam_heavy'] },
        { id: 'vls_bow_bank_2', name: 'Bow VLS Cell 2', localPosition: { x: span * 0.12, y: height * 0.35, z: length * 0.32 }, mountType: 'vls_cell', maxWeight: 1800, allowedCategories: ['cruise_missile', 'sam_heavy'] },
        { id: 'vls_aft_bank_1', name: 'Aft VLS Cell', localPosition: { x: 0, y: height * 0.32, z: -length * 0.28 }, mountType: 'vls_cell', maxWeight: 1800, allowedCategories: ['cruise_missile', 'sam_heavy'] }
      );
    } else if (cat === 'tank') {
      newHps.push(
        { id: 'gun_main', name: 'Main Cannon Muzzle', localPosition: { x: 0, y: height * 0.45, z: length * 0.48 }, mountType: 'turret', maxWeight: 3000, allowedCategories: ['cannon_heavy'] }
      );
    } else if (cat === 'sam') {
      newHps.push(
        { id: 'tube_01', name: 'Missile Tube 1', localPosition: { x: -span * 0.22, y: height * 0.55, z: 0 }, mountType: 'launcher_tube', maxWeight: 1200, allowedCategories: ['sam_missile'] },
        { id: 'tube_02', name: 'Missile Tube 2', localPosition: { x: span * 0.22, y: height * 0.55, z: 0 }, mountType: 'launcher_tube', maxWeight: 1200, allowedCategories: ['sam_missile'] }
      );
    }

    hardpointsCatalog.models[this.activeModelId].hardpoints = newHps;
    this.selectedHpId = newHps[0]?.id || null;

    this.rebuildMarkers();
    this.updateStationsListUI();
    this.updateInspectorUI();
    this.refreshCurrentModelVisuals();

    this.showToast('🪄 Initial stations estimated from 3D bounds. Confirm visually!');
  }

  // ---------------------------------------------------------------------------
  // Add, Mirror, Delete Station
  // ---------------------------------------------------------------------------
  addNewStation() {
    if (!this.activeModelId) return;
    const hps = hardpointsCatalog.models[this.activeModelId].hardpoints;
    const id = `hp_station_${hps.length + 1}`;
    const newStation = {
      id,
      name: `Station ${hps.length + 1}`,
      localPosition: { x: 1.5, y: -0.2, z: 0.0 },
      mountType: 'external_pylon',
      maxWeight: 450,
      allowedCategories: ['aam_medium', 'aam_short']
    };
    hps.push(newStation);
    this.selectedHpId = id;

    this.rebuildMarkers();
    this.updateStationsListUI();
    this.updateInspectorUI();
    this.refreshCurrentModelVisuals();
  }

  mirrorSelectedStation() {
    const hp = this.getSelectedHardpoint();
    if (!hp) return;

    const isLeft = hp.id.endsWith('_l');
    const isRight = hp.id.endsWith('_r');
    let mirroredId = `${hp.id}_mirror`;
    let mirroredName = `${hp.name} (Mirror)`;

    if (isLeft) {
      mirroredId = hp.id.replace(/_l$/, '_r');
      mirroredName = hp.name.replace(/left/i, 'Right');
    } else if (isRight) {
      mirroredId = hp.id.replace(/_r$/, '_l');
      mirroredName = hp.name.replace(/right/i, 'Left');
    }

    const hps = hardpointsCatalog.models[this.activeModelId].hardpoints;
    // Check if opposite station already exists
    let existing = hps.find(h => h.id === mirroredId);
    if (!existing) {
      existing = {
        id: mirroredId,
        name: mirroredName,
        localPosition: { x: -hp.localPosition.x, y: hp.localPosition.y, z: hp.localPosition.z },
        mountType: hp.mountType,
        maxWeight: hp.maxWeight,
        allowedCategories: [...(hp.allowedCategories || [])]
      };
      hps.push(existing);
    } else {
      existing.localPosition.x = -hp.localPosition.x;
      existing.localPosition.y = hp.localPosition.y;
      existing.localPosition.z = hp.localPosition.z;
    }

    this.selectedHpId = existing.id;
    this.rebuildMarkers();
    this.updateStationsListUI();
    this.updateInspectorUI();
    this.refreshCurrentModelVisuals();

    this.showToast(`🪞 Mirrored station created: ${existing.id}`);
  }

  deleteSelectedStation() {
    if (!this.selectedHpId) return;
    const hps = hardpointsCatalog.models[this.activeModelId].hardpoints;
    const idx = hps.findIndex(h => h.id === this.selectedHpId);
    if (idx !== -1) {
      hps.splice(idx, 1);
      this.selectedHpId = hps.length > 0 ? hps[0].id : null;
      this.rebuildMarkers();
      this.updateStationsListUI();
      this.updateInspectorUI();
      this.refreshCurrentModelVisuals();
      this.showToast('🗑️ Station deleted.');
    }
  }

  // ---------------------------------------------------------------------------
  // Export & Copy JSON
  // ---------------------------------------------------------------------------
  exportJSONFile() {
    const jsonStr = JSON.stringify(hardpointsCatalog, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hardpoints.json';
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('💾 hardpoints.json downloaded successfully!');
  }

  copyJSONToClipboard() {
    const jsonStr = JSON.stringify(hardpointsCatalog, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(jsonStr).then(() => {
        this.showToast('📋 hardpoints.json copied to clipboard!');
      }).catch(() => {
        this.showToast('❌ Failed to copy to clipboard.');
      });
    } else {
      this.showToast('📋 Copied (fallback)!');
    }
  }
}
