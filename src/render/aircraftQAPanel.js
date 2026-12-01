/**
 * Iron Horizon — Aircraft QA panel for the Model Lab (?lab=1)
 *
 * One place to check afterburners and weapon mounting on every fighter and
 * aircraft: the shared validator result per airframe, an AB off/on capture grid
 * (side / rear / top) taken from the REAL lab renderer, and a queue of anything
 * that still needs a human placement decision.
 *
 * The grid never creates a second WebGL context (Chromium blocks that): it draws
 * the lab scene with the lab renderer and reads the pixels back through
 * gl.readPixels, so every tile is the same GPU output the lab shows on screen.
 */

import * as THREE from 'three';
import unitsCatalogJson from '../../data/units.json';
import modelsCatalogJson from '../../data/models.json';
import hardpointsCatalogJson from '../../data/hardpoints.json';
import enginesCatalogJson from '../../data/engines.json';
import weaponsCatalogJson from '../../data/weapons.json';
import weaponDimensionsCatalogJson from '../../data/weapon_dimensions.json';
import { modelLoader } from './modelLoader.js';
import { updateEngineNozzleVisual } from './engineVisuals.js';
import { validateAllAircraft } from './aircraftQA.mjs';

const TILE_W = 480;
const TILE_H = 300;
const VIEWS = [
  { key: 'side', label: 'SIDE', dir: [1, 0.16, 0], up: [0, 1, 0] },
  { key: 'rear', label: 'REAR', dir: [0, 0.2, -1], up: [0, 1, 0] },
  { key: 'top', label: 'TOP', dir: [0, 1, 0.0001], up: [0, 0, 1] }
];

export class AircraftQAPanel {
  constructor(lab) {
    this.lab = lab;
    this.isOpen = false;
    this.activeId = 'f-16';
    this.qaCamera = null;
    this.tiles = [];

    this.catalogs = {
      models: modelsCatalogJson.models,
      units: unitsCatalogJson.units,
      hardpoints: hardpointsCatalogJson.models,
      engines: enginesCatalogJson.models,
      weapons: weaponsCatalogJson.weapons,
      weaponDimensions: weaponDimensionsCatalogJson
    };
    this.results = validateAllAircraft(this.catalogs);
  }

  get failing() {
    return this.results.filter((r) => !r.pass);
  }

  buildButton() {
    const btn = document.createElement('button');
    btn.id = 'btn-aircraft-qa';
    btn.textContent = '🧪 Aircraft QA';
    btn.style.cssText = 'cursor:pointer;background:#7c2d12;color:#ffffff;border:1px solid #ea580c;padding:6px 14px;border-radius:6px;font-weight:bold;font-size:13px;display:flex;align-items:center;gap:4px;';
    btn.addEventListener('click', () => this.toggle());
    return btn;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    const failed = this.failing;
    const pass = this.results.length - failed.length;

    const panel = document.createElement('div');
    panel.id = 'aircraft-qa-panel';
    panel.style.cssText = 'position:absolute;top:86px;left:16px;bottom:20px;width:min(660px,calc(100vw - 32px));box-sizing:border-box;pointer-events:auto;overflow-y:auto;overflow-x:hidden;background:rgba(9,13,20,0.96);border:1px solid #ea580c;border-radius:12px;padding:14px 16px;color:#e2e8f0;font-family:"Segoe UI",system-ui,sans-serif;font-size:13px;box-shadow:0 12px 48px rgba(0,0,0,0.7);z-index:1200;';

    const rows = this.results.map((r) => {
      const bad = r.checks.filter((c) => !c.ok && !c.warn);
      const warn = r.checks.filter((c) => !c.ok && c.warn);
      const badge = r.pass
        ? '<span style="background:#065f46;color:#d1fae5;padding:1px 7px;border-radius:5px;font-weight:700;">PASS</span>'
        : '<span style="background:#7f1d1d;color:#fee2e2;padding:1px 7px;border-radius:5px;font-weight:700;">MANUAL</span>';
      const detail = bad.length
        ? `<div style="color:#fca5a5;">${bad.map((c) => `${c.check}: ${c.note}`).join('<br>')}</div>`
        : (warn.length ? `<div style="color:#fcd34d;">warn: ${warn.map((c) => `${c.check}: ${c.note}`).join('; ')}</div>` : '');
      return `<tr data-qa-row="${r.id}" style="border-bottom:1px solid #1e293b;">
        <td style="padding:5px 6px;font-family:monospace;color:#f8fafc;white-space:nowrap;">${r.id}</td>
        <td style="padding:5px 6px;">${badge}</td>
        <td style="padding:5px 6px;overflow-wrap:anywhere;">${detail}</td>
        <td style="padding:5px 6px;text-align:right;">
          <button data-qa-show="${r.id}" style="cursor:pointer;background:#0284c7;color:#fff;border:0;padding:3px 9px;border-radius:5px;font-size:12px;">Grid</button>
        </td></tr>`;
    }).join('');

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div style="font-size:15px;font-weight:800;color:#fed7aa;letter-spacing:0.6px;">AIRCRAFT QA — AFTERBURNERS &amp; WEAPONS</div>
        <button id="qa-close" style="cursor:pointer;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:2px 10px;">✕</button>
      </div>
      <div style="font-family:monospace;color:#94a3b8;margin-bottom:10px;">
        ${this.results.length} aircraft &nbsp;|&nbsp; <span style="color:#4ade80;">PASS ${pass}</span> &nbsp;|&nbsp;
        <span style="color:${failed.length ? '#f87171' : '#4ade80'};">MANUAL ${failed.length}</span>
      </div>
      <div style="background:rgba(120,53,15,0.35);border:1px solid #78350f;border-radius:8px;padding:8px 10px;margin-bottom:12px;color:#fdba74;">
        <b>Placement Wizard queue:</b> ${failed.length ? failed.map((r) => r.id).join(', ') : 'empty — no aircraft needs manual placement'}
      </div>
      <table style="width:100%;border-collapse:collapse;table-layout:fixed;">
        <colgroup><col style="width:88px;"><col style="width:74px;"><col><col style="width:56px;"></colgroup>
        ${rows}
      </table>
      <div id="qa-grid-host" style="margin-top:14px;">
        <div style="color:#94a3b8;font-family:monospace;">Select an aircraft → “Grid” for side / rear / top with full loadout, afterburner off and on.</div>
      </div>
    `;

    this.lab.container.appendChild(panel);
    this.panelEl = panel;
    this.isOpen = true;

    panel.querySelector('#qa-close').addEventListener('click', () => this.close());
    panel.querySelectorAll('[data-qa-show]').forEach((btn) => {
      btn.addEventListener('click', () => this.captureGrid(btn.getAttribute('data-qa-show')));
    });
  }

  close() {
    if (this.panelEl && this.panelEl.parentNode) this.panelEl.parentNode.removeChild(this.panelEl);
    this.panelEl = null;
    this.isOpen = false;
  }

  /** Reads the current WebGL buffer into a PNG data URL via a 2D canvas. */
  readTile(renderer) {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(w, h);
    // WebGL rows are bottom-up; flip them for the image.
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w * 4;
      image.data.set(pixels.subarray(src, src + w * 4), y * w * 4);
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  /**
   * Captures the 6-tile grid for one aircraft: side, rear and top with full
   * loadout, once with the afterburner off and once at full WEP.
   */
  async captureGrid(id) {
    const host = this.panelEl?.querySelector('#qa-grid-host');
    if (!host) return;
    host.innerHTML = `<div style="color:#fbbf24;font-family:monospace;">Rendering ${id} …</div>`;

    await modelLoader.loadModel(id);
    const entry = this.lab.modelRegistry.get(id);
    // Prefer the instance the lab already placed; otherwise build a fresh one.
    const group = (entry && entry.modelInstance) || modelLoader.createInstance(id, 'player', { loadoutMode: 'full' });
    if (!group) {
      host.innerHTML = `<div style="color:#f87171;font-family:monospace;">${id}: not placed in the lab.</div>`;
      return;
    }

    const renderer = this.lab.renderer;
    const labCamera = this.lab.camera;
    const prevSize = renderer.getSize(new THREE.Vector2());
    const prevAspect = labCamera.aspect;

    if (!this.qaCamera) this.qaCamera = new THREE.PerspectiveCamera(32, TILE_W / TILE_H, 0.25, 6000);

    const tiles = [];
    const failedModel = Boolean(modelLoader.getModelFailure(id));
    const nozzles = group.userData.afterburners || [];

    // Render at tile resolution through the real renderer, then restore.
    renderer.setSize(TILE_W, TILE_H, false);
    this.qaCamera.aspect = TILE_W / TILE_H;

    for (const abOn of [false, true]) {
      for (const nozzle of nozzles) updateEngineNozzleVisual(nozzle, abOn ? 1.1 : 0.05, abOn, 0.016);

      this.lab.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const radius = Math.max(size.x, size.y, size.z) * 0.5 || 4;

      for (const view of VIEWS) {
        const dir = new THREE.Vector3(...view.dir).normalize();
        this.qaCamera.up.set(...view.up);
        this.qaCamera.position.copy(center).add(dir.multiplyScalar(radius * 2.6));
        this.qaCamera.lookAt(center);
        this.qaCamera.updateProjectionMatrix();

        renderer.render(this.lab.scene, this.qaCamera);
        tiles.push({
          url: this.readTile(renderer),
          caption: `${id.toUpperCase()} · ${view.label} · LOADOUT FULL · AB ${abOn ? 'WEP' : 'OFF'}`,
          abOn
        });
      }
    }

    renderer.setSize(prevSize.x, prevSize.y, false);
    labCamera.aspect = prevAspect;
    labCamera.updateProjectionMatrix();
    // Leave the airframe at idle, exactly as the lab shows it by default.
    for (const nozzle of nozzles) updateEngineNozzleVisual(nozzle, 0.05, false, 0.016);
    renderer.render(this.lab.scene, labCamera);

    this.tiles = tiles;
    this.activeId = id;

    const result = this.results.find((r) => r.id === id);
    const bad = (result?.checks || []).filter((c) => !c.ok && !c.warn);
    const warn = (result?.checks || []).filter((c) => !c.ok && c.warn);

    host.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin:4px 0 8px;">
        <div style="font-weight:800;color:#fed7aa;">${id.toUpperCase()} — QA GRID</div>
        <div style="font-family:monospace;color:${result?.pass ? '#4ade80' : '#f87171'};">
          ${result?.pass ? 'PASS' : `MANUAL: ${bad.map((c) => c.check).join(', ')}`}
          ${failedModel ? ' · placeholder model (GLB missing)' : ''}
        </div>
      </div>
      ${bad.length ? `<div style="color:#fca5a5;font-family:monospace;margin-bottom:8px;">${bad.map((c) => `${c.check}: ${c.note}`).join('<br>')}</div>` : ''}
      ${warn.length ? `<div style="color:#fcd34d;font-family:monospace;margin-bottom:8px;">${warn.map((c) => `${c.check}: ${c.note}`).join('<br>')}</div>` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        ${tiles.map((t) => `<figure style="margin:0;background:#0f172a;border:1px solid #1e293b;border-radius:8px;padding:4px;">
          <img src="${t.url}" style="width:100%;display:block;border-radius:5px;" alt="${t.caption}">
          <figcaption style="font-family:monospace;font-size:10px;color:${t.abOn ? '#fbbf24' : '#94a3b8'};margin-top:3px;">${t.caption}</figcaption>
        </figure>`).join('')}
      </div>`;
  }
}

export default AircraftQAPanel;
