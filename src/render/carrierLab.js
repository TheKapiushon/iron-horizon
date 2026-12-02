import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { modelLoader } from './modelLoader.js';
import { createCarrierDeckAircraft, DECK_FIGHTER_URL } from './carrierOptimizer.js';
import deckSlotsConfig from '../../data/deck_slots.json' assert { type: 'json' };
import carrierHullData from '../../data/carrier_hull.json' assert { type: 'json' };
import carrierBuild from '../../data/carrier_build.json' assert { type: 'json' };

const CARRIER_KEY = 'uss_nimitz_cvn-68_aircraft_carrier';

/**
 * Carrier Lab for Iron Horizon (?carrierlab=1)
 *
 * Inspection environment for the rebuilt carrier asset:
 *  (a) top view of the flight deck and the parking layout,
 *  (b) side view with the waterline (Y = 0) marked,
 *  (c) a deck grid with the 24 parking slots,
 *  (d) the low-poly F/A-18 deck proxy instanced on those slots.
 */
export class CarrierLab {
  constructor(container) {
    this.container = container;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.carrierGroup = new THREE.Group();
    this.gridGroup = new THREE.Group();
    this.slotGroup = new THREE.Group();
    this.waterline = null;
    this.currentView = 'top';
    this.init();
  }

  async init() {
    this.container.innerHTML = '';
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b12);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 1, 4000);
    // Logarithmic depth keeps the 6 cm deck plate clear of the hull top at
    // inspection distances (~900 m) where 24-bit depth would z-fight.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // Inspection view: no shadow pass (a 2048 px map over a 400 m
    // orthographic range produces heavy acne on the flight deck).
    this.renderer.shadowMap.enabled = false;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 20, 0);

    this.scene.add(new THREE.HemisphereLight(0xddeeff, 0x334455, 2.1));
    const sun = new THREE.DirectionalLight(0xfff6e8, 2.2);
    sun.position.set(280, 420, 160);
    this.scene.add(sun);
    // Opposite fill so the side view is never a black silhouette.
    const fill = new THREE.DirectionalLight(0xcfe4ff, 1.1);
    fill.position.set(-320, 180, -260);
    this.scene.add(fill);

    this.scene.add(this.carrierGroup, this.gridGroup, this.slotGroup);

    this.buildUI();
    await this.loadCarrier();
    this.setView('top');

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
    window.carrierLab = this;
  }

  async loadCarrier() {
    const template = await modelLoader.loadModel(CARRIER_KEY);
    if (!template) {
      console.warn('[CarrierLab] carrier model failed to load');
      return;
    }
    const instance = modelLoader.createInstance(CARRIER_KEY, 'player');
    if (!instance) return;
    this.carrierGroup.add(instance);
    this.carrier = instance;

    const deckY = deckSlotsConfig.flightDeckY;
    // Waterline at Y = 0 (the asset's origin sits on the waterline). Drawn as an
    // outline instead of a filled plane so the draft below it stays visible.
    const waterPts = [
      new THREE.Vector3(-78, 0, -188),
      new THREE.Vector3(78, 0, -188),
      new THREE.Vector3(78, 0, 192),
      new THREE.Vector3(-78, 0, 192)
    ];
    this.waterline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(waterPts),
      new THREE.LineBasicMaterial({ color: 0x2fa8ff })
    );
    this.waterline.name = 'waterline';
    this.scene.add(this.waterline);

    // Deck grid at the measured deck height (5 m cells).
    const material = new THREE.LineBasicMaterial({ color: 0x39ff88, transparent: true, opacity: 0.35 });
    // Lift the grid 10 cm above the deck plate so it does not z-fight with it.
    const gridY = deckY + 0.1;
    const points = [];
    for (let x = -48; x <= 48; x += 5) points.push(new THREE.Vector3(x, gridY, -170), new THREE.Vector3(x, gridY, 175));
    for (let z = -170; z <= 175; z += 5) points.push(new THREE.Vector3(-48, gridY, z), new THREE.Vector3(48, gridY, z));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    this.gridGroup.add(new THREE.LineSegments(geometry, material));

    // Real parking slots as crosses on the deck.
    const slotMaterial = new THREE.LineBasicMaterial({ color: 0xffd54f });
    for (const slot of deckSlotsConfig.slots || []) {
      const [x, y, z] = slot.position;
      const cy = y + 0.12;
      const cross = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x - 4, cy, z), new THREE.Vector3(x + 4, cy, z),
        new THREE.Vector3(x, cy, z - 4), new THREE.Vector3(x, cy, z + 4)
      ]);
      this.slotGroup.add(new THREE.LineSegments(cross, slotMaterial));
    }

    // Instanced F/A-18 deck proxy on the same slots.
    try {
      const fighter = await modelLoader.loadGLB(DECK_FIGHTER_URL);
      const deckAircraft = createCarrierDeckAircraft(fighter.scene);
      if (deckAircraft) {
        this.carrierGroup.add(deckAircraft);
        this.carrier.userData.deckAircraft = deckAircraft;
      }
    } catch (error) {
      console.warn('[CarrierLab] deck fighter proxy failed:', error);
    }

    // Hull outline projected at the deck plane for reference.
    const outline = carrierHullData.outline || [];
    if (outline.length > 2) {
      const pts = outline.map(([x, z]) => new THREE.Vector3(x, deckY + 0.05, z));
      pts.push(pts[0].clone());
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x4fc3f7 })
      );
      this.gridGroup.add(line);
    }

    this.updateInfo();
  }

  buildUI() {
    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;top:16px;left:16px;z-index:50;background:rgba(8,14,22,0.88);border:1px solid #2c3e50;border-radius:8px;padding:12px 14px;color:#cfe3f2;font:13px/1.5 "Segoe UI",Tahoma,sans-serif;min-width:250px;';
    panel.innerHTML = `
      <div style="font-weight:700;letter-spacing:.5px;margin-bottom:8px;color:#7fd1ff;">CARRIER LAB — USS Nimitz (CVN-68)</div>
      <div style="display:flex;gap:6px;margin-bottom:8px;">
        <button data-view="top" style="flex:1;background:#12324a;color:#cfe3f2;border:1px solid #2c5a7a;border-radius:5px;padding:5px 0;cursor:pointer;">Top</button>
        <button data-view="side" style="flex:1;background:#12324a;color:#cfe3f2;border:1px solid #2c5a7a;border-radius:5px;padding:5px 0;cursor:pointer;">Side</button>
        <button data-view="bow" style="flex:1;background:#12324a;color:#cfe3f2;border:1px solid #2c5a7a;border-radius:5px;padding:5px 0;cursor:pointer;">Bow</button>
      </div>
      <div id="carrier-lab-info"></div>
    `;
    this.container.appendChild(panel);
    this.info = panel.querySelector('#carrier-lab-info');
    panel.querySelectorAll('button[data-view]').forEach((button) => {
      button.addEventListener('click', () => this.setView(button.dataset.view));
    });
  }

  updateInfo() {
    if (!this.info) return;
    const { draft, deckHeight, length, width } = carrierBuild.realDimensions;
    const deckY = deckSlotsConfig.flightDeckY;
    const slots = (deckSlotsConfig.slots || []).length;
    const tri = carrierBuild.triangles;
    const fmt = (n) => n.toLocaleString('en-US').replace(/,/g, ' ');
    this.info.innerHTML = `
      <div style="color:#9fb6c8;">L ${length.toFixed(1)} m × W ${width.toFixed(1)} m × H ${carrierBuild.realDimensions.height.toFixed(1)} m</div>
      <div style="color:#9fb6c8;">waterline Y 0 · hull bottom −${draft.toFixed(2)} m · waterline beam ${carrierHullData.beam.toFixed(1)} m</div>
      <div style="color:#9fb6c8;">deck Y ${deckY.toFixed(2)} m (measured ${deckHeight.toFixed(2)} m) · ${slots} parking slots (min ${deckSlotsConfig.minSeparation} m)</div>
      <div style="color:#7cf29a;">LOD0 ${fmt(tri.lod0)} tris · LOD1 ${fmt(tri.lod1)} · LOD2 ${fmt(tri.lod2)} · ${carrierBuild.outputSizeMB} MB</div>
      <div style="color:#7a8fa2;font-size:11px;margin-top:4px;">drag to orbit · scroll to zoom</div>
    `;
  }

  setView(view) {
    this.currentView = view;
    const { length, height, draft } = carrierBuild.realDimensions;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const minHalf = Math.min(halfTan, halfTan * (this.camera.aspect || 1));
    const frameDistance = (extent) => (extent / 2 / minHalf) * 1.08;
    if (view === 'top') {
      this.camera.position.set(0, frameDistance(length), -0.01);
      this.controls.target.set(0, 20, 0);
    } else if (view === 'side') {
      this.camera.position.set(frameDistance(length), draft * 0.6, 0);
      this.controls.target.set(0, draft * 0.6, 0);
    } else {
      this.camera.position.set(0, height * 0.42, frameDistance(width));
      this.controls.target.set(0, height * 0.22, 0);
    }
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    if (this.waterline) this.waterline.visible = view !== 'top';
  }

  animate() {
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

/** Global entry point to initialize Carrier Lab when ?carrierlab=1 is present. */
export function initCarrierLab(container) {
  return new CarrierLab(container);
}
