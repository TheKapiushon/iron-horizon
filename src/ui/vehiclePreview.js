import * as THREE from 'three';
import { createUnitMesh } from '../render/unitMesh.js';
import { updateAfterburner } from '../render/modelLoader.js';
import { ModelAnimationManager } from '../render/modelAnimationManager.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };

/**
 * VehiclePreview - Interactive War Thunder-style 3D vehicle model viewer.
 * Provides 360-degree orbit rotation, mouse wheel zoom, tactical turntable grid,
 * and automatic bounding-box centering for any vehicle in Iron Horizon.
 */
export class VehiclePreview {
  /**
   * @param {HTMLElement} container - DOM container element where canvas will be mounted
   */
  constructor(container) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'vehicle-preview-3d-canvas';
    this.canvas.style.cssText = 'width: 100%; height: 100%; display: block; outline: none; cursor: grab;';
    this.container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Tactical Hangar Studio Lighting
    const ambientLight = new THREE.AmbientLight(0x334155, 1.4);
    this.scene.add(ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.keyLight.position.set(12, 16, 14);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    this.fillLight.position.set(-14, 8, -10);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xf59e0b, 0.85);
    this.rimLight.position.set(0, -4, -16);
    this.scene.add(this.rimLight);

    // Tactical Turntable Base Platform
    this.turntable = this._createTurntable();
    this.scene.add(this.turntable);

    this.currentMesh = null;
    this.currentVehicleKey = null;
    this.animId = null;
    this.isRunning = false;

    // Orbit parameters
    this.orbitAzimuth = -Math.PI * 0.25;
    this.orbitPitch = 0.28;
    this.baseDistance = 14;
    this.orbitDistance = 14;
    this.targetAzimuth = this.orbitAzimuth;
    this.targetPitch = this.orbitPitch;
    this.targetDistance = this.orbitDistance;

    this.isDragging = false;
    this.previousMouse = { x: 0, y: 0 };
    this.autoRotate = true;
    this.afterburnerActive = false;
    this.bayDoorsOpen = false;

    this._bindInteractions();
    this.resize();
  }

  _createTurntable() {
    const group = new THREE.Group();
    group.name = 'turntablePlatform';

    // 1. Concentric tactical grid circles
    const radii = [2.5, 5.0, 7.5, 10.0];
    const ringMat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.5
    });

    radii.forEach(r => {
      const pts = [];
      const segments = 64;
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const ring = new THREE.Line(geo, ringMat);
      group.add(ring);
    });

    // 2. Cardinal crosshair axes
    const axisMat = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.65
    });
    const axisPts = [
      new THREE.Vector3(-11, 0, 0), new THREE.Vector3(11, 0, 0),
      new THREE.Vector3(0, 0, -11), new THREE.Vector3(0, 0, 11)
    ];
    const axisGeo = new THREE.BufferGeometry().setFromPoints(axisPts);
    const axes = new THREE.LineSegments(axisGeo, axisMat);
    group.add(axes);

    // 3. Central glowing phosphor reticle
    const reticleGeo = new THREE.RingGeometry(0.8, 0.9, 32);
    reticleGeo.rotateX(-Math.PI * 0.5);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x3dd68c,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide
    });
    const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
    reticleMesh.position.y = 0.01;
    group.add(reticleMesh);

    return group;
  }

  _bindInteractions() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.autoRotate = false;
      this.previousMouse = { x: e.clientX, y: e.clientY };
      this.canvas.style.cursor = 'grabbing';
      if (this.canvas.setPointerCapture) {
        this.canvas.setPointerCapture(e.pointerId);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.previousMouse.x;
      const dy = e.clientY - this.previousMouse.y;
      this.previousMouse = { x: e.clientX, y: e.clientY };

      this.targetAzimuth -= dx * 0.01;
      this.targetPitch += dy * 0.01;
      // Clamp pitch between -10 deg and 65 deg
      this.targetPitch = Math.max(-0.15, Math.min(1.15, this.targetPitch));
    });

    const stopDrag = (e) => {
      if (this.isDragging) {
        this.isDragging = false;
        this.canvas.style.cursor = 'grab';
        try {
          if (this.canvas.releasePointerCapture && e.pointerId) {
            this.canvas.releasePointerCapture(e.pointerId);
          }
        } catch (_) {}
      }
    };

    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomDelta = e.deltaY * 0.01;
      const minD = Math.max(2, this.baseDistance * 0.45);
      const maxD = this.baseDistance * 2.6;
      this.targetDistance = Math.max(minD, Math.min(maxD, this.targetDistance + zoomDelta));
    }, { passive: false });
  }

  /**
   * Set vehicle model to display
   * @param {string} vehicleKey
   * @param {string} [faction='usa']
   */
  setVehicle(vehicleKey, faction = 'usa') {
    if (!vehicleKey) return;
    this.currentVehicleKey = vehicleKey;

    // Clean up previous mesh
    if (this.currentMesh) {
      this.scene.remove(this.currentMesh);
      this.currentMesh = null;
    }

    const allUnits = unitsConfig.units || {};
    const unitSpec = allUnits[vehicleKey] || allUnits.fighter || {};

    const mockUnit = {
      id: 'preview_' + vehicleKey,
      type: unitSpec.baseClass || vehicleKey,
      variant: vehicleKey,
      modelId: unitSpec.modelId || vehicleKey,
      team: faction === 'russia' ? 'enemy' : 'player',
      faction: faction || 'usa',
      domain: unitSpec.domain || 'land',
      baseClass: unitSpec.baseClass || (unitSpec.domain === 'air' ? 'fighter' : (unitSpec.domain === 'sea' ? 'ship' : 'tank')),
      health: unitSpec.hp || 100,
      maxHp: unitSpec.hp || 100,
      speed: 0,
      gearState: 'DOWN',
      gearProgress: 0.0
    };

    const mesh = createUnitMesh(mockUnit);
    this.currentMesh = mesh;

    // Hide gameplay HUD elements and floating health bars attached to mesh
    mesh.traverse((child) => {
      if (child.name && (
        child.name.toLowerCase().includes('healthbar') ||
        child.name === 'selectionCircle' ||
        child.name === 'teamIndicator' ||
        child.name === 'failedModelIndicator'
      )) {
        child.visible = false;
      }
    });

    // Compute bounding box and center model
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const maxDim = Math.max(size.x, size.y, size.z, 2.5);
    this.baseDistance = maxDim * 1.85;
    this.targetDistance = this.baseDistance;
    this.orbitDistance = this.baseDistance;

    // Center model at origin with bottom aligned to Y=0
    mesh.position.set(-center.x, -box.min.y, -center.z);
    this.scene.add(mesh);

    // Scale turntable to encompass vehicle
    const tableScale = Math.max(1.0, maxDim / 6.0);
    this.turntable.scale.set(tableScale, 1, tableScale);

    // Engines idle with no afterburner by default
    this.afterburnerActive = false;
    this.bayDoorsOpen = false;
    this._modelCentered = false;
    this.updateAfterburnerState();
    this.updateBayDoorsState();

    this.render();
  }

  toggleAfterburner() {
    this.afterburnerActive = !this.afterburnerActive;
    this.updateAfterburnerState();
    return this.afterburnerActive;
  }

  isAfterburnerActive() {
    return this.afterburnerActive;
  }

  updateAfterburnerState() {
    if (!this.currentMesh) return;
    const modelMesh = this.currentMesh.getObjectByName('unitModelMesh');
    const afterburners = modelMesh?.userData?.afterburners || (modelMesh?.userData?.afterburner ? [modelMesh.userData.afterburner] : []);

    afterburners.forEach(ab => {
      if (this.afterburnerActive) {
        updateAfterburner(ab, 1.1, true, 0.016);
      } else {
        updateAfterburner(ab, 0.0, false, 0.016);
      }
    });
  }

  toggleBayDoors() {
    this.bayDoorsOpen = !this.bayDoorsOpen;
    this.updateBayDoorsState();
    return this.bayDoorsOpen;
  }

  isBayDoorsOpen() {
    return this.bayDoorsOpen;
  }

  updateBayDoorsState() {
    if (!this.currentMesh) return;
    const modelMesh = this.currentMesh.getObjectByName('unitModelMesh');
    if (modelMesh) {
      ModelAnimationManager.update(modelMesh, {
        bayDoorOpen: this.bayDoorsOpen,
        bayDoorFactor: this.bayDoorsOpen ? 1.0 : 0.0,
        speed: 0
      }, 0.016);
      modelMesh.traverse(node => {
        if (node.userData && node.userData.isInternalBay) {
          node.visible = this.bayDoorsOpen;
        }
      });
    }
  }

  resize() {
    if (!this.container || !this.renderer) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(100, rect.width || this.container.clientWidth || 400);
    const height = Math.max(100, rect.height || this.container.clientHeight || 300);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.render();
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    const loop = () => {
      if (!this.isRunning) return;
      this.update();
      this.render();
      this.animId = requestAnimationFrame(loop);
    };
    this.animId = requestAnimationFrame(loop);
  }

  stop() {
    this.isRunning = false;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  update() {
    if (this.autoRotate && !this.isDragging) {
      this.targetAzimuth += 0.005;
    }

    // Check if model finished loading asynchronously to center real geometry
    if (this.currentMesh && !this._modelCentered) {
      const modelMesh = this.currentMesh.getObjectByName('unitModelMesh');
      if (modelMesh) {
        this.currentMesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(this.currentMesh);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 2.5);
        this.baseDistance = maxDim * 1.85;
        this.targetDistance = this.baseDistance;
        this.orbitDistance = this.baseDistance;
        this.currentMesh.position.set(-center.x, -box.min.y, -center.z);
        const tableScale = Math.max(1.0, maxDim / 6.0);
        this.turntable.scale.set(tableScale, 1, tableScale);
        this._modelCentered = true;
      }
    }

    // Keep afterburner flames strictly synchronized with preview toggle
    this.updateAfterburnerState();

    // Smooth spherical orbit interpolation
    this.orbitAzimuth += (this.targetAzimuth - this.orbitAzimuth) * 0.1;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * 0.1;
    this.orbitDistance += (this.targetDistance - this.orbitDistance) * 0.12;

    const cosPitch = Math.cos(this.orbitPitch);
    const sinPitch = Math.sin(this.orbitPitch);
    const x = Math.sin(this.orbitAzimuth) * cosPitch * this.orbitDistance;
    const y = Math.max(0.8, sinPitch * this.orbitDistance);
    const z = Math.cos(this.orbitAzimuth) * cosPitch * this.orbitDistance;

    const targetCenter = new THREE.Vector3(0, this.orbitDistance * 0.08, 0);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(targetCenter);

    if (this.afterburnerActive) {
      this.updateAfterburnerState();
    }
  }

  render() {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.stop();
    if (this.currentMesh) {
      this.scene.remove(this.currentMesh);
      this.currentMesh = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }
}
