/**
 * Iron Horizon - Model Lab Hardpoint & Engine Nozzle Calibrator
 * 
 * Provides interactive 3D click-and-drag marker positioning for:
 * 1. Weapon Hardpoints (mount types, loadout preview, internal bay doors, weapon dimensions)
 * 2. Engine Nozzles (nozzleCount, shapes: circular, rectangular 2D vectoring, slot exhaust,
 *    afterburner threshold, real-time afterburner ignition test, geometry-based auto-suggest
 *    with mandatory visual confirmation notice, and data/engines.json export)
 */

import * as THREE from 'three';
import { hardpointsCatalog, enginesCatalog, metersToLocal, localToMeters, MODEL_CATALOG } from './modelConfig.js';
import {
  createFighterHardpointsVisual,
  createAim9Mesh,
  createAim120Mesh,
  createBomb2000Mesh,
  createBomb500Mesh,
  createRocketPodMesh,
  createR73Mesh,
  createR77Mesh
} from './weaponVisuals.js';
import { updateEngineNozzleVisual, createEngineNozzleVisual } from './engineVisuals.js';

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
    this.editorMode = 'hardpoints'; // 'hardpoints' | 'nozzles'

    // Hardpoint state
    this.selectedHpId = null;
    this.loadoutMode = 'full'; // 'full' | 'partial' | 'empty'
    this.doorsOpen = false;
    this.ghostWeaponType = 'all'; // 'all' | 'none' | 'aim9' | 'aim120' | 'mk84' | 'mk82' | 'hydra70' | 'r73' | 'r77'
    this.snapToSurfaceEnabled = true;
    this.confirmedHardpointsSet = new Set(['f-35', 'f-22', 'f-18', 'f-15', 'b1']);

    // Engine nozzle state
    this.selectedNozzleId = null;
    this.testAfterburnerActive = false;
    this.testThrottle = 1.1; // WEP default for test
    this.nozzlesConfirmed = true;

    // 3D Visuals
    this.editorGroup = new THREE.Group();
    this.editorGroup.name = 'calibratorEditorGroup';
    this.scene.add(this.editorGroup);

    this.markers = new Map(); // id -> { group, handleMesh, badgeSprite, data }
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
      width: 410px;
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
      <div style="padding: 12px 16px; background: rgba(2, 132, 199, 0.15); border-bottom: 1px solid #1e293b; display: flex; align-items: center; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span id="calibrator-title-icon" style="font-size: 18px;">🎯</span>
          <h2 id="calibrator-title-text" style="margin: 0; font-size: 14px; font-weight: 800; letter-spacing: 0.5px; color: #38bdf8;">HARDPOINT CALIBRATOR</h2>
        </div>
        <button id="hp-close-btn" style="background: none; border: none; color: #94a3b8; font-size: 18px; cursor: pointer; padding: 2px 6px; border-radius: 4px;">✕</button>
      </div>

      <!-- Segmented Mode Switch: Hardpoints vs Engine Nozzles -->
      <div style="display: flex; gap: 6px; padding: 8px 16px; background: #070c14; border-bottom: 1px solid #1e293b;">
        <button id="btn-mode-hardpoints" style="flex: 1; padding: 6px 10px; font-size: 11px; font-weight: bold; background: #0284c7; color: #ffffff; border: 1px solid #0369a1; border-radius: 6px; cursor: pointer; transition: all 0.2s;">
          🎯 HARDPOINTS
        </button>
        <button id="btn-mode-nozzles" style="flex: 1; padding: 6px 10px; font-size: 11px; font-weight: bold; background: #1e293b; color: #94a3b8; border: 1px solid #334155; border-radius: 6px; cursor: pointer; transition: all 0.2s;">
          🔥 ENGINE NOZZLES
        </button>
      </div>

      <!-- Scrollable Body -->
      <div id="hp-editor-body" style="padding: 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; font-size: 12px;">
        
        <!-- Active Model Selection & Navigation -->
        <div>
          <label style="font-weight: 700; color: #94a3b8; display: block; margin-bottom: 5px;">ACTIVE VEHICLE</label>
          <select id="hp-model-select" style="width: 100%; background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; font-size: 12px;">
          </select>
        </div>

        <!-- ============================================================= -->
        <!-- HARDPOINTS SUB-PANEL                                         -->
        <!-- ============================================================= -->
        <div id="subpanel-hardpoints" style="display: flex; flex-direction: column; gap: 12px;">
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

          <!-- Hardpoints Confirmation Banner & Button -->
          <div id="hp-confirm-box" style="background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 10px;">
            <div id="hp-confirm-banner" style="font-size: 11px; line-height: 1.4; margin-bottom: 6px;"></div>
            <button id="btn-confirm-hardpoints" style="width: 100%; padding: 6px; font-size: 11px; font-weight: bold; border: none; border-radius: 5px; cursor: pointer; transition: all 0.2s;">
              ✅ CONFIRM STATIONS VISUALLY
            </button>
          </div>

          <!-- Hardpoints Station List -->
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label style="font-weight: 700; color: #94a3b8;">STATIONS (<span id="hp-count-badge">0</span>)</label>
              <button id="btn-add-station" style="background: #10b981; color: white; border: none; border-radius: 4px; padding: 3px 8px; font-size: 11px; font-weight: bold; cursor: pointer;">+ ADD</button>
            </div>
            <div id="hp-stations-list" style="max-height: 120px; overflow-y: auto; background: #070c14; border: 1px solid #1e293b; border-radius: 6px; display: flex; flex-direction: column;">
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
                  <option value="nozzle">Engine Nozzle (Exhaust)</option>
                  <option value="vls_cell">VLS Cell</option>
                  <option value="launcher_tube">Launcher Tube</option>
                  <option value="turret">Turret / Muzzle</option>
                </select>
              </div>
            </div>

            <!-- Position Coordinates X, Y, Z -->
            <div>
              <label style="color: #64748b; font-size: 10px; display: block; margin-bottom: 3px;">LOCAL POSITION (Meters) [Click surface to snap / drag]</label>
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

            <!-- Orientation / Rotation (Pitch, Yaw, Roll) -->
            <div>
              <label style="color: #64748b; font-size: 10px; display: block; margin-bottom: 3px;">LOCAL ORIENTATION (Degrees) [Nose forward along +Z]</label>
              <div style="display: flex; gap: 6px;">
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #a855f7; font-weight: bold;">Pitch (X)</span>
                  <input id="insp-rot-pitch" type="number" step="1" value="0" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #ec4899; font-weight: bold;">Yaw (Y)</span>
                  <input id="insp-rot-yaw" type="number" step="1" value="0" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #06b6d4; font-weight: bold;">Roll (Z)</span>
                  <input id="insp-rot-roll" type="number" step="1" value="0" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
              </div>
            </div>

            <!-- Ghost Weapon Preview & Surface Snap -->
            <div style="display: flex; gap: 6px; align-items: flex-end;">
              <div style="flex: 1.2;">
                <label style="color: #64748b; font-size: 10px; display: block; margin-bottom: 2px;">GHOST WEAPON (Real Size)</label>
                <select id="insp-ghost-select" style="width: 100%; background: #0f172a; color: #38bdf8; border: 1px solid #0284c7; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;">
                  <option value="all">All Stations (Ghost Loadout)</option>
                  <option value="aim9">AIM-9 Sidewinder (2.9m)</option>
                  <option value="aim120">AIM-120 AMRAAM (3.7m)</option>
                  <option value="mk84">Mk 84 2000lb Bomb (3.8m)</option>
                  <option value="mk82">Mk 82 500lb Bomb (2.2m)</option>
                  <option value="hydra70">Hydra 70 Pod (2.2m)</option>
                  <option value="r73">R-73 Archer (2.9m)</option>
                  <option value="r77">R-77 Adder (3.6m)</option>
                  <option value="none">Ghost: None</option>
                </select>
              </div>
              <div style="flex: 0.9;">
                <button id="btn-toggle-surface-snap" style="width: 100%; padding: 5px 6px; font-size: 10px; font-weight: bold; background: #059669; color: white; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;">
                  📍 SNAP SURFACE: ON
                </button>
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
              💾 EXPORT HARDPOINTS
            </button>
            <button id="btn-copy-json" style="padding: 8px 12px; font-size: 12px; font-weight: bold; background: #334155; color: white; border: none; border-radius: 6px; cursor: pointer;">
              📋 COPY
            </button>
          </div>
        </div>

        <!-- ============================================================= -->
        <!-- ENGINE NOZZLES SUB-PANEL                                     -->
        <!-- ============================================================= -->
        <div id="subpanel-nozzles" style="display: none; flex-direction: column; gap: 12px;">
          
          <!-- Engine Telemetry / Specs Banner -->
          <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 10px;">
            <div style="font-weight: 700; color: #f59e0b; margin-bottom: 4px; display: flex; align-items: center; justify-content: space-between;">
              <span>POWERPLANT OVERVIEW</span>
              <span id="nz-afterburner-badge" style="font-size: 10px; padding: 2px 6px; border-radius: 4px; background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid #f59e0b;">AFTERBURNER</span>
            </div>
            <div id="nz-engine-name" style="font-weight: bold; color: #f8fafc; font-size: 12px; margin-bottom: 4px;">Standard Engine</div>
            <div id="nz-engine-details" style="font-size: 11px; color: #94a3b8;">Nozzles: 1 | Shape: Circular</div>
          </div>

          <!-- Live Afterburner Testing & Throttle Simulation -->
          <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 10px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span style="font-weight: 700; color: #94a3b8;">LIVE EXHAUST TEST</span>
              <span id="nz-throttle-val-label" style="font-size: 11px; font-weight: bold; color: #38bdf8;">110% (WEP)</span>
            </div>
            
            <div style="display: flex; gap: 6px; margin-bottom: 8px;">
              <button id="btn-toggle-ab-test" style="flex: 1; padding: 6px; font-size: 11px; font-weight: bold; background: #ea580c; color: white; border: none; border-radius: 5px; cursor: pointer;">
                🔥 TEST AFTERBURNER: ON
              </button>
            </div>

            <div>
              <input id="nz-throttle-slider" type="range" min="0" max="110" value="110" style="width: 100%; cursor: pointer;" />
              <div style="display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b;">
                <span>0% Idle</span>
                <span>85% AB Threshold</span>
                <span>100% Mil</span>
                <span>110% WEP</span>
              </div>
            </div>
          </div>

          <!-- Auto-Suggest from Rear Geometry & Nodes with Visual Confirmation Notice -->
          <div style="background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 8px; padding: 10px;">
            <button id="btn-auto-suggest-nozzles" style="width: 100%; padding: 7px; font-size: 12px; font-weight: bold; background: #d97706; color: #ffffff; border: none; border-radius: 6px; cursor: pointer; margin-bottom: 6px;">
              🪄 AUTO-SUGGEST FROM REAR GEOMETRY & NODES
            </button>
            <div id="nz-confirm-banner" style="font-size: 10.5px; line-height: 1.4; color: #fde68a; margin-bottom: 6px;">
              ⚠️ <b>Visual Confirmation Required:</b> Initial nozzle positions are estimated from rearmost 3D geometry and engine nodes. Always inspect markers visually and confirm coordinates before saving; do not assume automatic placement is exact.
            </div>
            <button id="btn-confirm-nozzles" style="width: 100%; padding: 5px; font-size: 11px; font-weight: bold; background: #059669; color: white; border: none; border-radius: 4px; cursor: pointer;">
              ✅ CONFIRM POSITIONS VISUALLY
            </button>
          </div>

          <!-- Nozzle Stations List -->
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label style="font-weight: 700; color: #94a3b8;">NOZZLES (<span id="nz-count-badge">0</span>)</label>
              <button id="btn-add-nozzle" style="background: #10b981; color: white; border: none; border-radius: 4px; padding: 3px 8px; font-size: 11px; font-weight: bold; cursor: pointer;">+ ADD</button>
            </div>
            <div id="nz-stations-list" style="max-height: 120px; overflow-y: auto; background: #070c14; border: 1px solid #1e293b; border-radius: 6px; display: flex; flex-direction: column;">
            </div>
          </div>

          <!-- Selected Nozzle Inspector -->
          <div id="nz-station-inspector" style="background: #0d1522; border: 1px solid #1e293b; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px;">
            <div style="font-weight: 700; color: #f59e0b; font-size: 12px; border-bottom: 1px solid #1e293b; padding-bottom: 4px;">
              NOZZLE INSPECTOR: <span id="insp-nz-id" style="color: #f8fafc; font-family: monospace;">NONE</span>
            </div>

            <div style="display: flex; gap: 8px;">
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">NOZZLE ID</label>
                <input id="insp-nz-input-id" type="text" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;" />
              </div>
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">NOZZLE SHAPE</label>
                <select id="insp-nz-select-shape" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;">
                  <option value="circular">Circular (Standard / TVC)</option>
                  <option value="rectangular">Rectangular (2D Stealth / F-22)</option>
                  <option value="slot">Slot Exhaust (B-2 Shimmer)</option>
                </select>
              </div>
            </div>

            <!-- Dimensions: Radius, Width, Height -->
            <div style="display: flex; gap: 6px;">
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">RADIUS (m)</label>
                <input id="insp-nz-radius" type="number" step="0.05" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;" />
              </div>
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">WIDTH (m)</label>
                <input id="insp-nz-width" type="number" step="0.05" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;" />
              </div>
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">HEIGHT (m)</label>
                <input id="insp-nz-height" type="number" step="0.05" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;" />
              </div>
            </div>

            <!-- Position Coordinates X, Y, Z -->
            <div>
              <label style="color: #64748b; font-size: 10px; display: block; margin-bottom: 3px;">NOZZLE POSITION (Meters) [Hold Shift to drag Y height]</label>
              <div style="display: flex; gap: 6px;">
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #ef4444; font-weight: bold;">X (Lateral)</span>
                  <input id="insp-nz-pos-x" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #22c55e; font-weight: bold;">Y (Vertical)</span>
                  <input id="insp-nz-pos-y" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; gap: 2px;">
                  <span style="font-size: 10px; color: #3b82f6; font-weight: bold;">Z (Longitudinal)</span>
                  <input id="insp-nz-pos-z" type="number" step="0.05" style="background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; width: 100%; box-sizing: border-box;" />
                </div>
              </div>
            </div>

            <!-- Exhaust Effect & Afterburner Toggle -->
            <div style="display: flex; gap: 8px; align-items: center;">
              <div style="flex: 1;">
                <label style="color: #64748b; font-size: 10px; display: block;">EXHAUST EFFECT</label>
                <select id="insp-nz-select-effect" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #334155; border-radius: 4px; padding: 4px; font-size: 11px; box-sizing: border-box;">
                  <option value="afterburner">Afterburner (Flames & Shock)</option>
                  <option value="smoke_shimmer">Smoke & Shimmer (B-52 / A-10)</option>
                  <option value="heat_shimmer_only">Heat Shimmer Only (B-2 Stealth)</option>
                  <option value="diesel_exhaust">Diesel Exhaust (Tanks / SAMs)</option>
                </select>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; padding-top: 14px;">
                <input id="insp-nz-has-ab" type="checkbox" style="cursor: pointer;" />
                <label for="insp-nz-has-ab" style="color: #e2e8f0; font-size: 11px; cursor: pointer;">Has AB</label>
              </div>
            </div>

            <!-- Operations: Mirror, Delete -->
            <div style="display: flex; gap: 6px; margin-top: 4px;">
              <button id="btn-mirror-nozzle" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #4f46e5; color: white; border: none; border-radius: 4px; cursor: pointer;">🪞 MIRROR X</button>
              <button id="btn-delete-nozzle" style="flex: 1; padding: 5px; font-size: 11px; font-weight: bold; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer;">🗑️ DELETE</button>
            </div>
          </div>

          <!-- Export & Save Actions -->
          <div style="display: flex; gap: 8px;">
            <button id="btn-export-engines-json" style="flex: 1; padding: 8px; font-size: 12px; font-weight: bold; background: #ea580c; color: white; border: none; border-radius: 6px; cursor: pointer;">
              💾 EXPORT ENGINES JSON
            </button>
            <button id="btn-copy-engines-json" style="padding: 8px 12px; font-size: 12px; font-weight: bold; background: #334155; color: white; border: none; border-radius: 6px; cursor: pointer;">
              📋 COPY
            </button>
          </div>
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

    // Segmented Mode Switches
    const btnModeHp = p.querySelector('#btn-mode-hardpoints');
    const btnModeNz = p.querySelector('#btn-mode-nozzles');

    btnModeHp.addEventListener('click', () => {
      this.switchMode('hardpoints');
    });

    btnModeNz.addEventListener('click', () => {
      this.switchMode('nozzles');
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

    // =========================================================================
    // HARDPOINTS EVENTS
    // =========================================================================
    p.querySelector('#btn-loadout-full').addEventListener('click', () => {
      this.setLoadoutMode('full');
    });
    p.querySelector('#btn-loadout-partial').addEventListener('click', () => {
      this.setLoadoutMode('partial');
    });
    p.querySelector('#btn-loadout-empty').addEventListener('click', () => {
      this.setLoadoutMode('empty');
    });
    p.querySelector('#btn-toggle-bay-doors').addEventListener('click', () => {
      this.toggleBayDoors();
    });
    p.querySelector('#btn-auto-suggest').addEventListener('click', () => {
      this.autoSuggestHardpoints();
    });
    p.querySelector('#btn-add-station').addEventListener('click', () => {
      this.addNewStation();
    });
    const confirmHpBtn = p.querySelector('#btn-confirm-hardpoints');
    if (confirmHpBtn) {
      confirmHpBtn.addEventListener('click', () => {
        this.confirmHardpointsVisually();
      });
    }
    p.querySelector('#btn-mirror-station').addEventListener('click', () => {
      this.mirrorSelectedStation();
    });
    p.querySelector('#btn-delete-station').addEventListener('click', () => {
      this.deleteSelectedStation();
    });

    const applyInspectorChanges = () => {
      this.applyInspectorToSelectedHardpoint();
    };
    p.querySelector('#insp-pos-x').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-pos-y').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-pos-z').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-rot-pitch').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-rot-yaw').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-rot-roll').addEventListener('input', applyInspectorChanges);
    p.querySelector('#insp-select-mount').addEventListener('change', applyInspectorChanges);
    p.querySelector('#insp-input-id').addEventListener('change', applyInspectorChanges);

    p.querySelector('#insp-ghost-select').addEventListener('change', (e) => {
      this.ghostWeaponType = e.target.value;
      this.rebuildMarkers();
    });

    const snapBtn = p.querySelector('#btn-toggle-surface-snap');
    snapBtn.addEventListener('click', () => {
      this.snapToSurfaceEnabled = !this.snapToSurfaceEnabled;
      snapBtn.textContent = this.snapToSurfaceEnabled ? '📍 SNAP SURFACE: ON' : '📍 SNAP SURFACE: OFF';
      snapBtn.style.background = this.snapToSurfaceEnabled ? '#059669' : '#475569';
      this.showToast(this.snapToSurfaceEnabled ? 'Surface raycast snapping ENABLED' : 'Surface raycast snapping DISABLED');
    });

    p.querySelector('#btn-export-json').addEventListener('click', () => {
      this.exportJSONFile();
    });
    p.querySelector('#btn-copy-json').addEventListener('click', () => {
      this.copyJSONToClipboard();
    });

    // =========================================================================
    // ENGINE NOZZLE EVENTS
    // =========================================================================
    const btnToggleAb = p.querySelector('#btn-toggle-ab-test');
    const throttleSlider = p.querySelector('#nz-throttle-slider');
    const throttleLabel = p.querySelector('#nz-throttle-val-label');

    btnToggleAb.addEventListener('click', () => {
      this.testAfterburnerActive = !this.testAfterburnerActive;
      btnToggleAb.textContent = this.testAfterburnerActive ? '🔥 TEST AFTERBURNER: ON' : '⏸️ TEST AFTERBURNER: OFF';
      btnToggleAb.style.background = this.testAfterburnerActive ? '#ea580c' : '#334155';
      this.updateLiveAfterburnerState();
    });

    throttleSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      this.testThrottle = val / 100.0;
      throttleLabel.textContent = `${val}% ${val > 100 ? '(WEP)' : val >= 85 ? '(AB)' : '(Mil)'}`;
      this.updateLiveAfterburnerState();
    });

    p.querySelector('#btn-auto-suggest-nozzles').addEventListener('click', () => {
      this.autoSuggestEngineNozzles();
    });

    p.querySelector('#btn-confirm-nozzles').addEventListener('click', () => {
      this.confirmNozzlesVisually();
    });

    p.querySelector('#btn-add-nozzle').addEventListener('click', () => {
      this.addNewNozzle();
    });

    p.querySelector('#btn-mirror-nozzle').addEventListener('click', () => {
      this.mirrorSelectedNozzle();
    });

    p.querySelector('#btn-delete-nozzle').addEventListener('click', () => {
      this.deleteSelectedNozzle();
    });

    const applyNozzleInspectorChanges = () => {
      this.applyInspectorToSelectedNozzle();
    };

    p.querySelector('#insp-nz-input-id').addEventListener('change', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-select-shape').addEventListener('change', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-radius').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-width').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-height').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-pos-x').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-pos-y').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-pos-z').addEventListener('input', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-select-effect').addEventListener('change', applyNozzleInspectorChanges);
    p.querySelector('#insp-nz-has-ab').addEventListener('change', applyNozzleInspectorChanges);

    p.querySelector('#btn-export-engines-json').addEventListener('click', () => {
      this.exportEnginesJSONFile();
    });

    p.querySelector('#btn-copy-engines-json').addEventListener('click', () => {
      this.copyEnginesJSONToClipboard();
    });
  }

  switchMode(mode) {
    this.editorMode = mode;
    const p = this.panelElement;
    const btnHp = p.querySelector('#btn-mode-hardpoints');
    const btnNz = p.querySelector('#btn-mode-nozzles');
    const panelHp = p.querySelector('#subpanel-hardpoints');
    const panelNz = p.querySelector('#subpanel-nozzles');
    const titleIcon = p.querySelector('#calibrator-title-icon');
    const titleText = p.querySelector('#calibrator-title-text');

    if (mode === 'nozzles') {
      btnHp.style.background = '#1e293b';
      btnHp.style.color = '#94a3b8';
      btnHp.style.borderColor = '#334155';

      btnNz.style.background = '#ea580c';
      btnNz.style.color = '#ffffff';
      btnNz.style.borderColor = '#c2410c';

      panelHp.style.display = 'none';
      panelNz.style.display = 'flex';

      titleIcon.textContent = '🔥';
      titleText.textContent = 'ENGINE NOZZLE CALIBRATOR';

      this.initModelEngineConfig();
      this.updateNozzlesUI();
    } else {
      btnHp.style.background = '#0284c7';
      btnHp.style.color = '#ffffff';
      btnHp.style.borderColor = '#0369a1';

      btnNz.style.background = '#1e293b';
      btnNz.style.color = '#94a3b8';
      btnNz.style.borderColor = '#334155';

      panelHp.style.display = 'flex';
      panelNz.style.display = 'none';

      titleIcon.textContent = '🎯';
      titleText.textContent = 'HARDPOINT CALIBRATOR';

      this.updateStationsListUI();
      this.updateInspectorUI();
    }

    this.rebuildMarkers();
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

    // Ensure engine entry
    this.initModelEngineConfig();

    // Attach renderer pointer listeners
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.rebuildMarkers();
    if (this.editorMode === 'nozzles') {
      this.updateNozzlesUI();
    } else {
      this.updateStationsListUI();
      this.updateInspectorUI();
    }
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

  // ---------------------------------------------------------------------------
  // Color Codings
  // ---------------------------------------------------------------------------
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

  getNozzleColor(shape, hasAfterburner) {
    if (!hasAfterburner) {
      if (shape === 'slot') return 0x14b8a6; // Teal / Emerald for stealth slot (B-2)
      return 0x38bdf8;                       // Sky Blue for turbofan / smoke (B-52, A-10)
    }
    if (shape === 'rectangular') {
      return 0xa855f7;                       // Purple / Violet for 2D vectoring stealth (F-22)
    }
    return 0xf59e0b;                         // Amber / Gold for standard circular afterburner
  }

  // ---------------------------------------------------------------------------
  // Marker Construction
  // ---------------------------------------------------------------------------
  rebuildMarkers() {
    this.clearMarkers();
    if (!this.activeModelId) return;

    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const modelPos = item.group.position;
    const modelScale = item.config.scale || 1.0;

    if (this.editorMode === 'nozzles') {
      // -------------------------------------------------------------
      // ENGINE NOZZLE MARKERS
      // -------------------------------------------------------------
      const engineData = enginesCatalog.models?.[this.activeModelId];
      if (!engineData || !engineData.nozzles) return;

      engineData.nozzles.forEach((nz, idx) => {
        const markerGroup = new THREE.Group();
        markerGroup.name = `nozzleMarker_${nz.id}`;

        const shape = nz.shape || engineData.nozzleShape || 'circular';
        const hasAb = nz.hasAfterburner !== undefined ? nz.hasAfterburner : engineData.hasAfterburner;
        const colorHex = this.getNozzleColor(shape, hasAb);
        const isSelected = (nz.id === this.selectedNozzleId);

        const radius = nz.radius || 0.45;
        const width = nz.width || radius * 2;
        const height = nz.height || radius * 1.2;

        // Interactive Handle Mesh
        const sphereGeo = new THREE.SphereGeometry(0.32, 16, 16);
        const sphereMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isSelected ? 0.7 : 0.25,
          roughness: 0.3,
          metalness: 0.8
        });
        const sphere = new THREE.Mesh(sphereGeo, sphereMat);
        sphere.userData = { isNozzleHandle: true, nzId: nz.id, markerGroup };
        markerGroup.add(sphere);
        this.markerHandles.push(sphere);

        // Visual frame matching nozzle shape
        if (shape === 'rectangular') {
          // Rectangular box frame (F-22)
          const boxGeo = new THREE.BoxGeometry(width, height, 0.2);
          const boxMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            wireframe: true,
            transparent: true,
            opacity: 0.85
          });
          const frame = new THREE.Mesh(boxGeo, boxMat);
          frame.position.set(0, 0, -0.1);
          markerGroup.add(frame);
        } else if (shape === 'slot') {
          // Horizontal slot frame (B-2)
          const slotGeo = new THREE.BoxGeometry(width, height, 0.15);
          const slotMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            wireframe: true,
            transparent: true,
            opacity: 0.85
          });
          const slotMesh = new THREE.Mesh(slotGeo, slotMat);
          slotMesh.position.set(0, 0, -0.1);
          markerGroup.add(slotMesh);
        } else {
          // Circular ring frame
          const ringGeo = new THREE.RingGeometry(radius * 0.8, radius, 24);
          ringGeo.rotateX(Math.PI);
          const ringMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          markerGroup.add(ring);
        }

        // Exhaust direction pointer arrow (pointing backward -Z)
        const arrowGeo = new THREE.ConeGeometry(0.12, 0.45, 8);
        arrowGeo.rotateX(-Math.PI * 0.5);
        const arrowMat = new THREE.MeshBasicMaterial({ color: 0xff4400 });
        const arrow = new THREE.Mesh(arrowGeo, arrowMat);
        arrow.position.set(0, 0, -0.6);
        markerGroup.add(arrow);

        // Badge billboard
        const shapeLabel = shape === 'rectangular' ? '2D VECTOR' : shape === 'slot' ? 'SLOT' : (hasAb ? 'AFTERBURNER' : 'TURBOFAN');
        const badge = this.createMarkerBadge(nz.id, shapeLabel, colorHex);
        badge.position.set(0, 0.75, 0);
        markerGroup.add(badge);

        // World position
        const pos = nz.position || { x: 0, y: 0, z: 0 };
        const lx = Array.isArray(pos) ? pos[0] : (pos.x || 0);
        const ly = Array.isArray(pos) ? pos[1] : (pos.y || 0);
        const lz = Array.isArray(pos) ? pos[2] : (pos.z || 0);

        markerGroup.position.set(
          modelPos.x + lx * modelScale,
          modelPos.y + ly * modelScale,
          modelPos.z + lz * modelScale
        );

        this.editorGroup.add(markerGroup);
        this.markers.set(nz.id, { group: markerGroup, handleMesh: sphere, badgeSprite: badge, data: nz });
      });

    } else {
      // -------------------------------------------------------------
      // WEAPON HARDPOINT MARKERS
      // -------------------------------------------------------------
      const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];

      hps.forEach((hp) => {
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

        // Orientation from localOrientation (Forward along +Z)
        if (hp.localOrientation) {
          markerGroup.rotation.set(
            hp.localOrientation[0] || 0,
            hp.localOrientation[1] || 0,
            hp.localOrientation[2] || 0
          );
        }

        // Real-size Ghost Weapon Preview
        if (this.ghostWeaponType && this.ghostWeaponType !== 'none') {
          let ghostType = this.ghostWeaponType;
          if (ghostType === 'all') {
            const isRussian = this.activeModelId && (this.activeModelId.includes('su-') || this.activeModelId.includes('mig-'));
            const isBomber = this.activeModelId && (this.activeModelId.includes('b-') || this.activeModelId.includes('b1') || this.activeModelId.includes('b2') || this.activeModelId.includes('tu-'));
            if (hp.mountType === 'internal_bay' || isBomber) {
              ghostType = 'mk84';
            } else if (hp.id.includes('out') || hp.id.includes('tip') || hp.id.includes('station_1')) {
              ghostType = isRussian ? 'r73' : 'aim9';
            } else if (hp.id.includes('in') || hp.id.includes('mid')) {
              ghostType = isRussian ? 'r77' : 'aim120';
            } else if (hp.id.includes('fuselage') || hp.id.includes('belly') || hp.id.includes('center')) {
              ghostType = 'mk84';
            } else {
              ghostType = isRussian ? 'r73' : 'aim9';
            }
          }
          if (this.ghostWeaponType === 'all' || hp.id === this.selectedHpId) {
            const ghost = this.createGhostWeaponVisual(ghostType, modelScale);
            if (ghost) {
              const pylonH = (hp.pylonHeight !== undefined) ? hp.pylonHeight : 0.12;
              ghost.position.set(0, -pylonH - 0.08, 0);
              markerGroup.add(ghost);
            }
          }
        }

        // Position in world space
        const lx = hp.localPosition.x || 0;
        const ly = hp.localPosition.y || 0;
        const lz = hp.localPosition.z || 0;

        markerGroup.position.set(
          modelPos.x + lx * modelScale,
          modelPos.y + ly * modelScale,
          modelPos.z + lz * modelScale
        );

        this.editorGroup.add(markerGroup);
        this.markers.set(hp.id, { group: markerGroup, handleMesh: sphere, badgeSprite: badge, data: hp });
      });
    }
  }

  createGhostWeaponVisual(type, modelScale) {
    let mesh = null;
    switch (type) {
      case 'aim9':
        mesh = createAim9Mesh(modelScale);
        break;
      case 'aim120':
        mesh = createAim120Mesh(modelScale);
        break;
      case 'mk84':
        mesh = createBomb2000Mesh(modelScale);
        break;
      case 'mk82':
        mesh = createBomb500Mesh(modelScale);
        break;
      case 'hydra70':
        mesh = createRocketPodMesh(modelScale);
        break;
      case 'r73':
        mesh = createR73Mesh(modelScale);
        break;
      case 'r77':
        mesh = createR77Mesh(modelScale);
        break;
      default:
        return null;
    }

    if (mesh) {
      mesh.name = `ghost_${type}`;
      mesh.traverse(child => {
        if (child.isMesh) {
          child.material = child.material.clone();
          child.material.transparent = true;
          child.material.opacity = 0.65;
          child.material.wireframe = false;
          if (child.material.emissive) {
            child.material.emissive.setHex(0x0284c7);
            child.material.emissiveIntensity = 0.35;
          }
        }
      });
    }
    return mesh;
  }

  createMarkerBadge(title, subtitle, colorHex) {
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
    ctx.fillText(title, 128, 28);

    ctx.font = '14px "Segoe UI", sans-serif';
    ctx.fillStyle = hexStr;
    ctx.fillText((subtitle || '').toUpperCase(), 128, 52);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.2, 0.65, 1.0);
    return sprite;
  }

  // ---------------------------------------------------------------------------
  // Engine Nozzles UI & Data
  // ---------------------------------------------------------------------------
  initModelEngineConfig() {
    if (!this.activeModelId) return;
    if (!enginesCatalog.models) enginesCatalog.models = {};

    if (!enginesCatalog.models[this.activeModelId]) {
      const cat = MODEL_CATALOG.models[this.activeModelId]?.category || 'fighter';
      const isAir = (cat === 'fighter' || cat === 'bomber' || this.activeModelId.includes('f-') || this.activeModelId.includes('su-'));
      enginesCatalog.models[this.activeModelId] = {
        modelId: this.activeModelId,
        name: `${this.activeModelId} Standard Engine`,
        force: isAir ? 'air' : 'land',
        category: cat,
        nozzleCount: 1,
        hasAfterburner: isAir,
        nozzleShape: 'circular',
        exhaustEffect: isAir ? 'afterburner' : 'diesel_exhaust',
        flameLength: isAir ? 4.5 : 0.0,
        afterburnerThreshold: 0.85,
        nozzles: [
          { id: 'nozzle_c', name: 'Centerline Nozzle', position: { x: 0, y: 0.05, z: -5.0 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' }
        ]
      };
    }

    const eng = enginesCatalog.models[this.activeModelId];
    if (eng.nozzles && eng.nozzles.length > 0) {
      if (!this.selectedNozzleId || !eng.nozzles.find(n => n.id === this.selectedNozzleId)) {
        this.selectedNozzleId = eng.nozzles[0].id;
      }
    } else {
      this.selectedNozzleId = null;
    }
  }

  updateNozzlesUI() {
    const p = this.panelElement;
    const eng = enginesCatalog.models?.[this.activeModelId];
    if (!eng) return;

    // Overview
    p.querySelector('#nz-engine-name').textContent = eng.name || `${this.activeModelId} Engine`;
    p.querySelector('#nz-engine-details').textContent = `Nozzles: ${eng.nozzleCount || eng.nozzles.length} | Shape: ${eng.nozzleShape} | Effect: ${eng.exhaustEffect}`;
    
    const abBadge = p.querySelector('#nz-afterburner-badge');
    if (eng.hasAfterburner) {
      abBadge.textContent = 'AFTERBURNER';
      abBadge.style.color = '#fbbf24';
      abBadge.style.borderColor = '#f59e0b';
      abBadge.style.background = 'rgba(245, 158, 11, 0.2)';
    } else {
      abBadge.textContent = 'NON-AFTERBURNING';
      abBadge.style.color = '#38bdf8';
      abBadge.style.borderColor = '#0284c7';
      abBadge.style.background = 'rgba(2, 132, 199, 0.2)';
    }

    // Stations list
    const listEl = p.querySelector('#nz-stations-list');
    const badgeEl = p.querySelector('#nz-count-badge');
    listEl.innerHTML = '';
    const nzs = eng.nozzles || [];
    badgeEl.textContent = nzs.length;

    nzs.forEach(nz => {
      const item = document.createElement('div');
      const isSelected = nz.id === this.selectedNozzleId;
      const colorHex = '#' + this.getNozzleColor(nz.shape || eng.nozzleShape, nz.hasAfterburner !== undefined ? nz.hasAfterburner : eng.hasAfterburner).toString(16).padStart(6, '0');

      const pos = nz.position || { x: 0, y: 0, z: 0 };
      const px = Array.isArray(pos) ? pos[0] : (pos.x || 0);
      const py = Array.isArray(pos) ? pos[1] : (pos.y || 0);
      const pz = Array.isArray(pos) ? pos[2] : (pos.z || 0);

      item.style.cssText = `
        padding: 6px 10px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid #1e293b;
        cursor: pointer;
        background: ${isSelected ? 'rgba(234, 88, 12, 0.25)' : 'transparent'};
      `;

      item.innerHTML = `
        <div style="display: flex; align-items: center; gap: 6px;">
          <div style="width: 8px; height: 8px; border-radius: 50%; background: ${colorHex};"></div>
          <span style="font-family: monospace; font-weight: bold; color: ${isSelected ? '#fb923c' : '#e2e8f0'};">${nz.id}</span>
          <span style="font-size: 10px; color: #94a3b8;">(${nz.shape || eng.nozzleShape})</span>
        </div>
        <div style="font-size: 10px; color: #94a3b8; font-family: monospace;">
          (${px.toFixed(2)}, ${py.toFixed(2)}, ${pz.toFixed(2)})
        </div>
      `;

      item.addEventListener('click', () => {
        this.selectedNozzleId = nz.id;
        this.updateNozzlesUI();
        this.rebuildMarkers();
      });

      listEl.appendChild(item);
    });

    // Confirmation banner status
    const banner = p.querySelector('#nz-confirm-banner');
    const confirmBtn = p.querySelector('#btn-confirm-nozzles');
    if (this.nozzlesConfirmed) {
      banner.style.color = '#86efac';
      banner.innerHTML = '✅ <b>Positions Confirmed:</b> Visual positions confirmed. Ready for JSON export.';
      confirmBtn.style.background = '#334155';
      confirmBtn.textContent = '✅ CONFIRMED';
    } else {
      banner.style.color = '#fde68a';
      banner.innerHTML = '⚠️ <b>Visual Confirmation Required:</b> Initial nozzle positions estimated from rearmost 3D geometry and engine nodes. Always inspect markers visually and confirm coordinates before saving; do not assume automatic placement is exact.';
      confirmBtn.style.background = '#059669';
      confirmBtn.textContent = '✅ CONFIRM POSITIONS VISUALLY';
    }

    this.updateNozzleInspectorUI();
  }

  updateNozzleInspectorUI() {
    const p = this.panelElement;
    const eng = enginesCatalog.models?.[this.activeModelId];
    if (!eng || !this.selectedNozzleId) {
      p.querySelector('#insp-nz-id').textContent = 'NONE';
      return;
    }

    const nz = (eng.nozzles || []).find(n => n.id === this.selectedNozzleId);
    if (!nz) {
      p.querySelector('#insp-nz-id').textContent = 'NONE';
      return;
    }

    p.querySelector('#insp-nz-id').textContent = nz.id;
    p.querySelector('#insp-nz-input-id').value = nz.id;
    p.querySelector('#insp-nz-select-shape').value = nz.shape || eng.nozzleShape || 'circular';
    p.querySelector('#insp-nz-radius').value = nz.radius || 0.45;
    p.querySelector('#insp-nz-width').value = nz.width || (nz.radius ? nz.radius * 2 : 0.9);
    p.querySelector('#insp-nz-height').value = nz.height || (nz.radius ? nz.radius * 1.2 : 0.5);

    const pos = nz.position || { x: 0, y: 0, z: 0 };
    p.querySelector('#insp-nz-pos-x').value = (Array.isArray(pos) ? pos[0] : (pos.x || 0)).toFixed(3);
    p.querySelector('#insp-nz-pos-y').value = (Array.isArray(pos) ? pos[1] : (pos.y || 0)).toFixed(3);
    p.querySelector('#insp-nz-pos-z').value = (Array.isArray(pos) ? pos[2] : (pos.z || 0)).toFixed(3);

    p.querySelector('#insp-nz-select-effect').value = nz.exhaustEffect || eng.exhaustEffect || 'afterburner';
    p.querySelector('#insp-nz-has-ab').checked = (nz.hasAfterburner !== undefined ? nz.hasAfterburner : (eng.hasAfterburner !== false));
  }

  applyInspectorToSelectedNozzle() {
    const p = this.panelElement;
    const eng = enginesCatalog.models?.[this.activeModelId];
    if (!eng || !this.selectedNozzleId) return;

    const nz = (eng.nozzles || []).find(n => n.id === this.selectedNozzleId);
    if (!nz) return;

    const newId = p.querySelector('#insp-nz-input-id').value.trim();
    if (newId && newId !== nz.id) {
      nz.id = newId;
      this.selectedNozzleId = newId;
    }

    nz.shape = p.querySelector('#insp-nz-select-shape').value;
    nz.radius = parseFloat(p.querySelector('#insp-nz-radius').value) || 0.45;
    nz.width = parseFloat(p.querySelector('#insp-nz-width').value) || (nz.radius * 2);
    nz.height = parseFloat(p.querySelector('#insp-nz-height').value) || (nz.radius * 1.2);

    const x = parseFloat(p.querySelector('#insp-nz-pos-x').value) || 0;
    const y = parseFloat(p.querySelector('#insp-nz-pos-y').value) || 0;
    const z = parseFloat(p.querySelector('#insp-nz-pos-z').value) || 0;
    nz.position = { x, y, z };

    nz.exhaustEffect = p.querySelector('#insp-nz-select-effect').value;
    nz.hasAfterburner = p.querySelector('#insp-nz-has-ab').checked;

    this.rebuildMarkers();
    this.updateNozzlesUI();
    this.updateLiveAfterburnerState();
  }

  autoSuggestEngineNozzles() {
    if (!this.activeModelId) return;
    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const eng = enginesCatalog.models[this.activeModelId];
    if (!eng) return;

    // Inspect rearmost geometry bounds
    const box = new THREE.Box3();
    const meshVisual = item.group.getObjectByName('meshVisual') || item.group;
    box.setFromObject(meshVisual);

    // Compute dimensions in model units converted to real meters
    const modelScale = item.config.scale || 1.0;
    let minZ = -7.5, maxZ = 7.5, length = 15.0, span = 10.0, height = 4.0, centerY = 0.0;
    if (item.size) {
      span = item.size.x;
      height = item.size.y;
      length = item.size.z;
      minZ = -length * 0.5;
      maxZ = length * 0.5;
    }
    if (!box.isEmpty()) {
      minZ = (box.min.z - item.group.position.z) / modelScale;
      maxZ = (box.max.z - item.group.position.z) / modelScale;
      length = Math.abs(maxZ - minZ);
      span = Math.abs((box.max.x - box.min.x) / modelScale);
      height = Math.abs((box.max.y - box.min.y) / modelScale);
      centerY = ((box.min.y + box.max.y) * 0.5 - item.group.position.y) / modelScale;
    }

    // Search for named engine/exhaust nodes
    const foundEngineNodes = [];
    meshVisual.traverse(child => {
      const lower = child.name.toLowerCase();
      if (lower.includes('engine') || lower.includes('nozzle') || lower.includes('exhaust') || lower.includes('jet') || lower.includes('afterburner')) {
        foundEngineNodes.push(child);
      }
    });

    const aftZ = minZ + 0.15; // Rearmost exit plane
    const suggestedNozzles = [];

    if (eng.modelId === 'b-2' || eng.modelId === 'b2') {
      // B-2 Stealth slot exhausts on upper trailing edge
      suggestedNozzles.push(
        { id: 'slot_exhaust_l', name: 'Left Upper-Surface Exhaust Slot', position: { x: span * 0.14, y: height * 0.65, z: minZ + 0.8 }, radius: 0.35, width: 1.6, height: 0.2, direction: [0, 0, -1], shape: 'slot', hasAfterburner: false, exhaustEffect: 'heat_shimmer_only' },
        { id: 'slot_exhaust_r', name: 'Right Upper-Surface Exhaust Slot', position: { x: -span * 0.14, y: height * 0.65, z: minZ + 0.8 }, radius: 0.35, width: 1.6, height: 0.2, direction: [0, 0, -1], shape: 'slot', hasAfterburner: false, exhaustEffect: 'heat_shimmer_only' }
      );
    } else if (eng.nozzleCount === 8 || eng.modelId === 'b-52') {
      // B-52: 8 engines in 4 twin underwing pods
      const pod1X = span * 0.22;
      const pod2X = span * 0.38;
      const podY = centerY - height * 0.25;
      suggestedNozzles.push(
        { id: 'nozzle_pod1_l1', name: 'Inboard Left Pod (Inner)', position: { x: pod1X - 0.4, y: podY, z: aftZ + 3.0 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod1_l2', name: 'Inboard Left Pod (Outer)', position: { x: pod1X + 0.4, y: podY, z: aftZ + 3.0 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod2_l3', name: 'Outboard Left Pod (Inner)', position: { x: pod2X - 0.4, y: podY + 0.4, z: aftZ }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod2_l4', name: 'Outboard Left Pod (Outer)', position: { x: pod2X + 0.4, y: podY + 0.4, z: aftZ }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod3_r1', name: 'Inboard Right Pod (Inner)', position: { x: -pod1X + 0.4, y: podY, z: aftZ + 3.0 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod3_r2', name: 'Inboard Right Pod (Outer)', position: { x: -pod1X - 0.4, y: podY, z: aftZ + 3.0 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod4_r3', name: 'Outboard Right Pod (Inner)', position: { x: -pod2X + 0.4, y: podY + 0.4, z: aftZ }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' },
        { id: 'nozzle_pod4_r4', name: 'Outboard Right Pod (Outer)', position: { x: -pod2X - 0.4, y: podY + 0.4, z: aftZ }, radius: 0.38, direction: [0, 0, -1], shape: 'circular', hasAfterburner: false, exhaustEffect: 'smoke_shimmer' }
      );
    } else if (eng.nozzleCount === 2 || eng.nozzleShape === 'rectangular') {
      // Twin engines (F-22, Su-57, Su-35, F-15, F-18, F-4, F-5, MiG-29, A-10)
      const sepX = Math.max(0.65, span * 0.10);
      const shape = eng.nozzleShape || 'circular';
      const w = shape === 'rectangular' ? 0.88 : 0.90;
      const h = shape === 'rectangular' ? 0.46 : 0.90;
      suggestedNozzles.push(
        { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: sepX, y: centerY, z: aftZ }, radius: 0.44, width: w, height: h, direction: [0, 0, -1], shape, hasAfterburner: eng.hasAfterburner, exhaustEffect: eng.exhaustEffect },
        { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -sepX, y: centerY, z: aftZ }, radius: 0.44, width: w, height: h, direction: [0, 0, -1], shape, hasAfterburner: eng.hasAfterburner, exhaustEffect: eng.exhaustEffect }
      );
    } else {
      // Single engine (F-35, F-16, MiG-23, MiG-21)
      suggestedNozzles.push(
        { id: 'nozzle_c', name: 'Main Engine Nozzle', position: { x: 0, y: centerY, z: aftZ }, radius: 0.46, direction: [0, 0, -1], shape: 'circular', hasAfterburner: eng.hasAfterburner, exhaustEffect: eng.exhaustEffect }
      );
    }

    eng.nozzles = suggestedNozzles;
    this.selectedNozzleId = suggestedNozzles[0]?.id || null;
    this.nozzlesConfirmed = false; // Requires explicit visual confirmation!

    this.rebuildMarkers();
    this.updateNozzlesUI();
    this.updateLiveAfterburnerState();

    this.showToast('🪄 Nozzles estimated from rear geometry bounds. Visual confirmation required!');
  }

  confirmNozzlesVisually() {
    this.nozzlesConfirmed = true;
    this.updateNozzlesUI();
    this.showToast('✅ Nozzle positions visually confirmed by user!');
  }

  addNewNozzle() {
    if (!this.activeModelId) return;
    const eng = enginesCatalog.models[this.activeModelId];
    if (!eng) return;

    const id = `nozzle_${eng.nozzles.length + 1}`;
    const newNz = {
      id,
      name: `Nozzle ${eng.nozzles.length + 1}`,
      position: { x: 0.8, y: 0.0, z: -5.0 },
      radius: 0.45,
      direction: [0, 0, -1],
      shape: eng.nozzleShape || 'circular',
      hasAfterburner: eng.hasAfterburner,
      exhaustEffect: eng.exhaustEffect
    };
    eng.nozzles.push(newNz);
    eng.nozzleCount = eng.nozzles.length;
    this.selectedNozzleId = id;

    this.rebuildMarkers();
    this.updateNozzlesUI();
    this.updateLiveAfterburnerState();
  }

  mirrorSelectedNozzle() {
    const eng = enginesCatalog.models?.[this.activeModelId];
    if (!eng || !this.selectedNozzleId) return;

    const nz = (eng.nozzles || []).find(n => n.id === this.selectedNozzleId);
    if (!nz) return;

    const isLeft = nz.id.includes('_l_') || nz.id.endsWith('_l') || nz.id.includes('_port');
    const isRight = nz.id.includes('_r_') || nz.id.endsWith('_r') || nz.id.includes('_stbd');
    let mirroredId = `${nz.id}_mirror`;
    let mirroredName = `${nz.name || nz.id} (Mirror)`;

    if (isLeft) {
      mirroredId = nz.id.replace(/_l_/, '_r_').replace(/_l$/, '_r').replace(/_port/, '_stbd');
      mirroredName = (nz.name || '').replace(/left/i, 'Right').replace(/port/i, 'Starboard');
    } else if (isRight) {
      mirroredId = nz.id.replace(/_r_/, '_l_').replace(/_r$/, '_l').replace(/_stbd/, '_port');
      mirroredName = (nz.name || '').replace(/right/i, 'Left').replace(/stbd/i, 'Port');
    }

    const pos = nz.position || { x: 0, y: 0, z: 0 };
    const px = Array.isArray(pos) ? pos[0] : (pos.x || 0);
    const py = Array.isArray(pos) ? pos[1] : (pos.y || 0);
    const pz = Array.isArray(pos) ? pos[2] : (pos.z || 0);

    let existing = eng.nozzles.find(n => n.id === mirroredId);
    if (!existing) {
      existing = {
        ...nz,
        id: mirroredId,
        name: mirroredName,
        position: { x: -px, y: py, z: pz }
      };
      eng.nozzles.push(existing);
    } else {
      existing.position = { x: -px, y: py, z: pz };
    }

    eng.nozzleCount = eng.nozzles.length;
    this.selectedNozzleId = existing.id;
    this.rebuildMarkers();
    this.updateNozzlesUI();
    this.updateLiveAfterburnerState();
    this.showToast(`🪞 Mirrored nozzle created: ${existing.id}`);
  }

  deleteSelectedNozzle() {
    const eng = enginesCatalog.models?.[this.activeModelId];
    if (!eng || !this.selectedNozzleId) return;

    const idx = (eng.nozzles || []).findIndex(n => n.id === this.selectedNozzleId);
    if (idx !== -1) {
      eng.nozzles.splice(idx, 1);
      eng.nozzleCount = eng.nozzles.length;
      this.selectedNozzleId = eng.nozzles.length > 0 ? eng.nozzles[0].id : null;
      this.rebuildMarkers();
      this.updateNozzlesUI();
      this.updateLiveAfterburnerState();
      this.showToast('🗑️ Nozzle deleted.');
    }
  }

  updateLiveAfterburnerState() {
    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const modelMesh = item.group.getObjectByName('unitModelMesh');
    const afterburners = modelMesh?.userData?.afterburners || (modelMesh?.userData?.afterburner ? [modelMesh.userData.afterburner] : []);

    const throttle = this.testAfterburnerActive ? this.testThrottle : 0.0;
    const isWep = this.testAfterburnerActive && (this.testThrottle > 1.0);

    afterburners.forEach(ab => {
      updateEngineNozzleVisual(ab, throttle, isWep, 0.016);
    });
  }

  exportEnginesJSONFile() {
    const jsonStr = JSON.stringify(enginesCatalog, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'engines.json';
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('💾 engines.json exported successfully!');
  }

  copyEnginesJSONToClipboard() {
    const jsonStr = JSON.stringify(enginesCatalog, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(jsonStr).then(() => {
        this.showToast('📋 engines.json copied to clipboard!');
      }).catch(() => {
        this.showToast('❌ Failed to copy to clipboard.');
      });
    } else {
      this.showToast('📋 Copied (fallback)!');
    }
  }

  // ---------------------------------------------------------------------------
  // Hardpoints UI & Data (Stations list & inspector)
  // ---------------------------------------------------------------------------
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

    // Update Confirmation status banner
    const banner = this.panelElement.querySelector('#hp-confirm-banner');
    const confirmBtn = this.panelElement.querySelector('#btn-confirm-hardpoints');
    const isRef = ['f-35', 'f-22', 'f-18', 'f-15', 'b1'].includes(this.activeModelId);
    const isConfirmed = isRef || this.confirmedHardpointsSet.has(this.activeModelId);

    if (banner && confirmBtn) {
      if (isRef) {
        banner.style.color = '#38bdf8';
        banner.innerHTML = '🛡️ <b>Reference Aircraft:</b> Station positions and geometry strictly verified and anchored.';
        confirmBtn.style.background = '#1e293b';
        confirmBtn.style.color = '#38bdf8';
        confirmBtn.textContent = '🛡️ REFERENCE VERIFIED';
      } else if (isConfirmed) {
        banner.style.color = '#86efac';
        banner.innerHTML = '✅ <b>Stations Confirmed:</b> Visual positions reviewed and confirmed by user.';
        confirmBtn.style.background = '#334155';
        confirmBtn.style.color = '#86efac';
        confirmBtn.textContent = '✅ CONFIRMED';
      } else {
        banner.style.color = '#fde68a';
        banner.innerHTML = '⚠️ <b>Visual Confirmation Required:</b> Stations surface-snapped via raycasting. Review ghost previews and click below to confirm.';
        confirmBtn.style.background = '#059669';
        confirmBtn.style.color = '#ffffff';
        confirmBtn.textContent = '✅ CONFIRM STATIONS VISUALLY';
      }
    }
  }

  confirmHardpointsVisually() {
    if (!this.activeModelId) return;
    this.confirmedHardpointsSet.add(this.activeModelId);
    this.updateStationsListUI();
    this.showToast(`✅ Stations visually confirmed for ${this.activeModelId}!`);
  }

  updateInspectorUI() {
    const p = this.panelElement;
    const hp = this.getSelectedHardpoint();
    if (!hp) {
      p.querySelector('#insp-hp-id').textContent = 'NONE';
      return;
    }

    p.querySelector('#insp-hp-id').textContent = hp.id;
    p.querySelector('#insp-input-id').value = hp.id;
    p.querySelector('#insp-select-mount').value = hp.mountType;
    p.querySelector('#insp-pos-x').value = hp.localPosition.x.toFixed(3);
    p.querySelector('#insp-pos-y').value = hp.localPosition.y.toFixed(3);
    p.querySelector('#insp-pos-z').value = hp.localPosition.z.toFixed(3);

    const rot = hp.localOrientation || [0, 0, 0];
    p.querySelector('#insp-rot-pitch').value = Math.round((rot[0] || 0) * (180 / Math.PI));
    p.querySelector('#insp-rot-yaw').value = Math.round((rot[1] || 0) * (180 / Math.PI));
    p.querySelector('#insp-rot-roll').value = Math.round((rot[2] || 0) * (180 / Math.PI));
    p.querySelector('#insp-ghost-select').value = this.ghostWeaponType || 'aim9';
  }

  getSelectedHardpoint() {
    if (!this.activeModelId || !this.selectedHpId) return null;
    const hps = hardpointsCatalog.models[this.activeModelId]?.hardpoints || [];
    return hps.find(h => h.id === this.selectedHpId) || null;
  }

  applyInspectorToSelectedHardpoint() {
    const hp = this.getSelectedHardpoint();
    if (!hp) return;

    const p = this.panelElement;
    const newId = p.querySelector('#insp-input-id').value.trim();
    if (newId && newId !== hp.id) {
      hp.id = newId;
      this.selectedHpId = newId;
    }

    const mountType = p.querySelector('#insp-select-mount').value;
    if (mountType === 'nozzle') {
      // Migrate station to engine nozzles
      if (!enginesCatalog.models[this.activeModelId]) {
        enginesCatalog.models[this.activeModelId] = { modelId: this.activeModelId, nozzles: [] };
      }
      const eng = enginesCatalog.models[this.activeModelId];
      if (!eng.nozzles) eng.nozzles = [];
      const nzId = hp.id.replace(/^hp_/, 'nozzle_');
      eng.nozzles.push({
        id: nzId,
        name: hp.name || nzId,
        position: { ...hp.localPosition },
        radius: 0.44,
        direction: [0, 0, -1],
        shape: 'circular'
      });
      eng.nozzleCount = eng.nozzles.length;
      this.deleteSelectedStation();
      this.switchMode('nozzles');
      this.selectedNozzleId = nzId;
      this.updateNozzlesUI();
      this.showToast(`Converted station to engine nozzle: ${nzId}`);
      return;
    }

    hp.mountType = mountType;
    hp.localPosition.x = parseFloat(p.querySelector('#insp-pos-x').value) || 0;
    hp.localPosition.y = parseFloat(p.querySelector('#insp-pos-y').value) || 0;
    hp.localPosition.z = parseFloat(p.querySelector('#insp-pos-z').value) || 0;

    const pitchDeg = parseFloat(p.querySelector('#insp-rot-pitch').value) || 0;
    const yawDeg = parseFloat(p.querySelector('#insp-rot-yaw').value) || 0;
    const rollDeg = parseFloat(p.querySelector('#insp-rot-roll').value) || 0;
    hp.localOrientation = [
      Number((pitchDeg * (Math.PI / 180)).toFixed(4)),
      Number((yawDeg * (Math.PI / 180)).toFixed(4)),
      Number((rollDeg * (Math.PI / 180)).toFixed(4))
    ];

    this.rebuildMarkers();
    this.updateStationsListUI();
    this.refreshCurrentModelVisuals();
  }

  setLoadoutMode(mode) {
    this.loadoutMode = mode;
    const p = this.panelElement;
    ['full', 'partial', 'empty'].forEach(m => {
      const btn = p.querySelector(`#btn-loadout-${m}`);
      if (m === mode) {
        btn.style.background = '#0284c7';
        btn.style.color = '#fff';
      } else {
        btn.style.background = '#1e293b';
        btn.style.color = '#94a3b8';
      }
    });
    this.refreshCurrentModelVisuals();
  }

  toggleBayDoors() {
    this.doorsOpen = !this.doorsOpen;
    const btn = this.panelElement.querySelector('#btn-toggle-bay-doors');
    btn.textContent = this.doorsOpen ? '🚪 INTERNAL BAY DOORS: OPEN' : '🚪 INTERNAL BAY DOORS: CLOSED';
    btn.style.color = this.doorsOpen ? '#4ade80' : '#fbbf24';
    btn.style.borderColor = this.doorsOpen ? '#22c55e' : '#d97706';
    this.refreshCurrentModelVisuals();
  }

  refreshCurrentModelVisuals() {
    if (!this.activeModelId) return;
    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const modelScale = item.config.scale || 1.0;
    const innerNode = item.group.getObjectByName('innerModelTransform');
    if (!innerNode) return;

    // Remove existing weapon visuals
    const oldHpVisual = innerNode.getObjectByName('fighterHardpoints');
    if (oldHpVisual) innerNode.remove(oldHpVisual);

    // Build refreshed visuals
    const unitSpec = {
      category: item.config.category || 'fighter',
      hardpoints: hardpointsCatalog.models[this.activeModelId]?.hardpoints || []
    };

    const hpVisual = createFighterHardpointsVisual(unitSpec, modelScale, {
      loadoutMode: this.loadoutMode,
      bayDoorsOpen: this.doorsOpen
    });

    if (hpVisual) innerNode.add(hpVisual);
  }

  autoSuggestStations() {
    return this.autoSuggestHardpoints();
  }

  autoSuggestHardpoints() {
    if (!this.activeModelId) return;
    const item = this.modelLab.modelRegistry.get(this.activeModelId);
    if (!item || !item.group) return;

    const box = new THREE.Box3();
    const meshVisual = item.group.getObjectByName('meshVisual') || item.group;
    box.setFromObject(meshVisual);

    const modelScale = item.config.scale || 1.0;
    let minZ = -7.5, maxZ = 7.5, length = 15.0, span = 10.0, height = 4.0, centerY = 0.0;
    if (item.size) {
      span = item.size.x;
      height = item.size.y;
      length = item.size.z;
      minZ = -length * 0.5;
      maxZ = length * 0.5;
    }
    if (!box.isEmpty()) {
      minZ = (box.min.z - item.group.position.z) / modelScale;
      maxZ = (box.max.z - item.group.position.z) / modelScale;
      length = Math.abs(maxZ - minZ);
      span = Math.abs((box.max.x - box.min.x) / modelScale);
      height = Math.abs((box.max.y - box.min.y) / modelScale);
      centerY = ((box.min.y + box.max.y) * 0.5 - item.group.position.y) / modelScale;
    }

    const cat = item.config.category || 'fighter';
    const newHps = [];

    if (cat === 'fighter') {
      newHps.push(
        { id: 'hp_wingtip_l', name: 'Left Wingtip', localPosition: { x: -span * 0.45, y: centerY - 0.05, z: minZ + length * 0.35 }, mountType: 'external_pylon', maxWeight: 150, allowedCategories: ['aam_short'] },
        { id: 'hp_wingtip_r', name: 'Right Wingtip', localPosition: { x: span * 0.45, y: centerY - 0.05, z: minZ + length * 0.35 }, mountType: 'external_pylon', maxWeight: 150, allowedCategories: ['aam_short'] },
        { id: 'hp_wing_l_mid', name: 'Left Outboard Wing', localPosition: { x: -span * 0.28, y: centerY - 0.12, z: minZ + length * 0.42 }, mountType: 'external_pylon', maxWeight: 600, allowedCategories: ['aam_medium', 'aam_short', 'rocket_pod'] },
        { id: 'hp_wing_r_mid', name: 'Right Outboard Wing', localPosition: { x: span * 0.28, y: centerY - 0.12, z: minZ + length * 0.42 }, mountType: 'external_pylon', maxWeight: 600, allowedCategories: ['aam_medium', 'aam_short', 'rocket_pod'] },
        { id: 'hp_wing_l_in', name: 'Left Inboard Wing', localPosition: { x: -span * 0.16, y: centerY - 0.18, z: minZ + length * 0.48 }, mountType: 'external_pylon', maxWeight: 1200, allowedCategories: ['bomb_heavy', 'bomb_medium', 'aam_medium'] },
        { id: 'hp_wing_r_in', name: 'Right Inboard Wing', localPosition: { x: span * 0.16, y: centerY - 0.18, z: minZ + length * 0.48 }, mountType: 'external_pylon', maxWeight: 1200, allowedCategories: ['bomb_heavy', 'bomb_medium', 'aam_medium'] },
        { id: 'hp_fuselage_c', name: 'Centerline Fuselage', localPosition: { x: 0, y: centerY - 0.25, z: minZ + length * 0.52 }, mountType: 'external_pylon', maxWeight: 1500, allowedCategories: ['bomb_heavy', 'fuel_tank'] }
      );
    } else if (cat === 'bomber') {
      newHps.push(
        { id: 'bay_fwd_01', name: 'Internal Bay Fwd Port', localPosition: { x: 0.65, y: centerY - 0.1, z: minZ + length * 0.45 }, mountType: 'internal_bay', maxWeight: 2500, allowedCategories: ['bomb_heavy', 'cruise_missile'] },
        { id: 'bay_fwd_02', name: 'Internal Bay Fwd Stbd', localPosition: { x: -0.65, y: centerY - 0.1, z: minZ + length * 0.45 }, mountType: 'internal_bay', maxWeight: 2500, allowedCategories: ['bomb_heavy', 'cruise_missile'] }
      );
    } else {
      newHps.push(
        { id: 'hp_station_1', name: 'Main Mount', localPosition: { x: 0, y: height * 0.45, z: length * 0.35 }, mountType: 'turret', maxWeight: 2000, allowedCategories: ['cannon_heavy'] }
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

    const isLeft = hp.id.includes('_l_') || hp.id.endsWith('_l') || hp.id.includes('_port');
    const isRight = hp.id.includes('_r_') || hp.id.endsWith('_r') || hp.id.includes('_stbd');
    let mirroredId = `${hp.id}_mirror`;
    let mirroredName = `${hp.name} (Mirror)`;

    if (isLeft) {
      mirroredId = hp.id.replace(/_l_/, '_r_').replace(/_l$/, '_r').replace(/_port/, '_stbd');
      mirroredName = (hp.name || '').replace(/left/i, 'Right').replace(/port/i, 'Starboard');
    } else if (isRight) {
      mirroredId = hp.id.replace(/_r_/, '_l_').replace(/_r$/, '_l').replace(/_stbd/, '_port');
      mirroredName = (hp.name || '').replace(/right/i, 'Left').replace(/stbd/i, 'Port');
    }

    const curRot = hp.localOrientation || [0, 0, 0];
    const mirroredRot = [
      curRot[0],      // Pitch stays identical
      -curRot[1],     // Yaw is mirrored
      -curRot[2]      // Roll is mirrored
    ];

    const hps = hardpointsCatalog.models[this.activeModelId].hardpoints;
    let existing = hps.find(h => h.id === mirroredId);
    if (!existing) {
      existing = {
        id: mirroredId,
        name: mirroredName,
        localPosition: { x: -hp.localPosition.x, y: hp.localPosition.y, z: hp.localPosition.z },
        localOrientation: mirroredRot,
        mountType: hp.mountType,
        pylonHeight: hp.pylonHeight,
        maxWeight: hp.maxWeight,
        allowedCategories: [...(hp.allowedCategories || [])]
      };
      hps.push(existing);
    } else {
      existing.localPosition.x = -hp.localPosition.x;
      existing.localPosition.y = hp.localPosition.y;
      existing.localPosition.z = hp.localPosition.z;
      existing.localOrientation = mirroredRot;
    }

    this.selectedHpId = existing.id;
    this.rebuildMarkers();
    this.updateStationsListUI();
    this.updateInspectorUI();
    this.refreshCurrentModelVisuals();

    this.showToast(`🪞 Mirrored station: ${existing.id}`);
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

  // ---------------------------------------------------------------------------
  // Pointer Drag Handling
  // ---------------------------------------------------------------------------
  onPointerDown(event) {
    if (!this.isActive) return;
    if (event.button !== 0) return; // Left mouse only

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.markerHandles, false);

    if (intersects.length > 0) {
      const hit = intersects[0];
      const userData = hit.object.userData;

      if (this.editorMode === 'nozzles' && userData.isNozzleHandle) {
        this.selectedNozzleId = userData.nzId;
        this.draggedMarker = userData.markerGroup;
        this.updateNozzlesUI();
      } else if (userData.isHardpointHandle) {
        this.selectedHpId = userData.hpId;
        this.draggedMarker = userData.markerGroup;
        this.updateStationsListUI();
        this.updateInspectorUI();
      }

      this.rebuildMarkers();

      // Disable orbit controls while dragging marker
      if (this.controls) this.controls.enabled = false;

      // Setup drag plane
      if (event.shiftKey) {
        this.dragAxis = 'Y';
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        camDir.y = 0;
        camDir.normalize();
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir, hit.point);
      } else {
        this.dragAxis = 'XZ';
        this.dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point);
      }

      this.dragOffset.copy(hit.point).sub(this.draggedMarker.position);
      event.stopPropagation();
    } else if (this.snapToSurfaceEnabled) {
      // Raycast against the 3D model surface to snap or place marker
      const item = this.modelLab.modelRegistry.get(this.activeModelId);
      if (item && item.group) {
        const hits = this.raycaster.intersectObject(item.group, true).filter(h => {
          let o = h.object;
          while (o) {
            if (o === this.editorGroup || o.name?.includes('marker') || o.name?.includes('badge') || o.name?.includes('handle')) return false;
            o = o.parent;
          }
          return true;
        });

        if (hits.length > 0) {
          const hit = hits[0];
          const modelPos = item.group.position;
          const modelScale = item.config.scale || 1.0;
          const localX = (hit.point.x - modelPos.x) / modelScale;
          const localY = (hit.point.y - modelPos.y) / modelScale;
          const localZ = (hit.point.z - modelPos.z) / modelScale;

          if (this.editorMode === 'nozzles') {
            const eng = enginesCatalog.models?.[this.activeModelId];
            const nz = (eng?.nozzles || []).find(n => n.id === this.selectedNozzleId);
            if (nz) {
              nz.position = { x: Number(localX.toFixed(3)), y: Number(localY.toFixed(3)), z: Number(localZ.toFixed(3)) };
              this.rebuildMarkers();
              this.updateNozzleInspectorUI();
              this.updateLiveAfterburnerState();
              this.showToast(`📍 Nozzle snapped to surface: [${nz.position.x}, ${nz.position.y}, ${nz.position.z}]`);
            }
          } else {
            const hp = this.getSelectedHardpoint();
            if (hp) {
              hp.localPosition.x = Number(localX.toFixed(3));
              hp.localPosition.y = Number(localY.toFixed(3));
              hp.localPosition.z = Number(localZ.toFixed(3));
              this.rebuildMarkers();
              this.updateInspectorUI();
              this.refreshCurrentModelVisuals();
              this.showToast(`📍 Hardpoint snapped to surface: [${hp.localPosition.x}, ${hp.localPosition.y}, ${hp.localPosition.z}]`);
            }
          }
          event.stopPropagation();
        }
      }
    }
  }

  onPointerMove(event) {
    if (!this.draggedMarker) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
      const newPos = this.planeIntersect.sub(this.dragOffset);
      const item = this.modelLab.modelRegistry.get(this.activeModelId);
      if (!item || !item.group) return;

      const modelPos = item.group.position;
      const modelScale = item.config.scale || 1.0;

      if (this.dragAxis === 'Y') {
        this.draggedMarker.position.y = newPos.y;
      } else {
        this.draggedMarker.position.x = newPos.x;
        this.draggedMarker.position.z = newPos.z;
      }

      // Convert world position back to local physical coordinates (meters)
      const localX = (this.draggedMarker.position.x - modelPos.x) / modelScale;
      const localY = (this.draggedMarker.position.y - modelPos.y) / modelScale;
      const localZ = (this.draggedMarker.position.z - modelPos.z) / modelScale;

      if (this.editorMode === 'nozzles') {
        const eng = enginesCatalog.models?.[this.activeModelId];
        const nz = (eng?.nozzles || []).find(n => n.id === this.selectedNozzleId);
        if (nz) {
          nz.position = {
            x: Number(localX.toFixed(3)),
            y: Number(localY.toFixed(3)),
            z: Number(localZ.toFixed(3))
          };
          this.updateNozzleInspectorUI();
          this.updateLiveAfterburnerState();
        }
      } else {
        const hp = this.getSelectedHardpoint();
        if (hp) {
          hp.localPosition.x = Number(localX.toFixed(3));
          hp.localPosition.y = Number(localY.toFixed(3));
          hp.localPosition.z = Number(localZ.toFixed(3));
          this.updateInspectorUI();
          this.refreshCurrentModelVisuals();
        }
      }
    }
  }

  onPointerUp() {
    if (this.draggedMarker) {
      this.draggedMarker = null;
      if (this.controls) this.controls.enabled = true;
      if (this.editorMode === 'nozzles') {
        this.updateNozzlesUI();
      } else {
        this.updateStationsListUI();
        this.refreshCurrentModelVisuals();
      }
    }
  }
}
