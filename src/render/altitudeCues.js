import * as THREE from 'three';
import { getPhysicsConfig } from '../core/physicsConfig.js';

/**
 * Creates procedural soft cloud puff texture with radial falloff and organic noise.
 */
function createCloudTexture() {
  if (typeof document === 'undefined') {
    return new THREE.Texture();
  }
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.35, 'rgba(240, 245, 255, 0.70)');
  grad.addColorStop(0.70, 'rgba(220, 235, 250, 0.28)');
  grad.addColorStop(1, 'rgba(210, 225, 245, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Organic fluffy cutouts
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = 40 + Math.random() * 55;
    const x = size / 2 + Math.cos(angle) * r;
    const y = size / 2 + Math.sin(angle) * r;
    const radGrad = ctx.createRadialGradient(x, y, 4, x, y, 24 + Math.random() * 18);
    radGrad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
    radGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = radGrad;
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Stage 7E - Advanced Layered Altitude & Volumetric Cloud System:
 * - Multi-tier layered cloud decks (Low, Mid, High) scaled dynamically to map bounds
 * - In-cloud detection with reduced visibility and soft gray mist tint for flying through clouds
 * - Drifting cloud shadows on terrain for High graphics quality
 * - High-speed supersonic motion blur streaks
 */
export class AltitudeCues {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.name = 'altitudeCues';
    this.scene.add(this.group);

    this.cloudTexture = createCloudTexture();
    this.deckMeshes = [];
    this.cloudPuffPositions = []; // Array of { x, y, z, radius } for in-cloud detection
    this.currentMapId = 'procedural_island';
    this.inCloudFactor = 0.0;
    this.cloudCover = 0.35;
    this.windSpeed = 1.0;
    this.windDirection = [0.707, 0.707];

    // Camera in-cloud mist overlay quad (smoothly fades in when inside a cloud)
    this._initInCloudMistOverlay();

    // High-speed flight streaks
    this._initSpeedStreaks();

    // Build default island clouds
    this.buildCloudDecks('procedural_island');
  }

  _initInCloudMistOverlay() {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.mistMat = new THREE.MeshBasicMaterial({
      color: 0xdde4ec,
      transparent: true,
      opacity: 0.0,
      depthTest: false,
      depthWrite: false
    });
    this.mistQuad = new THREE.Mesh(geo, this.mistMat);
    this.mistQuad.position.set(0, 0, -0.6);
    this.mistQuad.renderOrder = 999;
    this.mistQuad.visible = false;
    this.camera.add(this.mistQuad);
  }

  buildCloudDecks(mapId = 'desert_outpost') {
    this.currentMapId = mapId;
    this.cloudPuffPositions = [];

    // Clear existing decks
    let clearIter = 0;
    while (this.deckMeshes.length > 0 && clearIter++ < 100) {
      const m = this.deckMeshes.pop();
      this.group.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    }

    const isGlb = (mapId === 'desert_outpost');
    const extent = isGlb ? 1200 : 130;

    if (isGlb) {
      // 1. Sinai Gulf Desert Decks:
      // Deck A (Low Cumulus): y = 95m - 120m (above mountain peaks)
      this._createDeckLayer(105.0, 52, 190.0, extent, 0.55);
      // Deck B (Mid Stratus): y = 175m - 200m
      this._createDeckLayer(185.0, 44, 260.0, extent * 1.15, 0.60);
      // Deck C (High Cirrus): y = 265m - 295m (near flight ceiling 320m)
      this._createDeckLayer(280.0, 32, 340.0, extent * 1.25, 0.48);
    } else {
      // Procedural Island Decks:
      this._createDeckLayer(32.0, 36, 22.0, extent, 0.55);
      this._createDeckLayer(68.0, 28, 38.0, extent * 1.1, 0.50);
    }
  }

  _createDeckLayer(altitude, count, scaleBase, extent, baseOpacity) {
    const deckIdx = this.deckMeshes.length;
    const cloudMat = new THREE.MeshBasicMaterial({
      map: this.cloudTexture,
      transparent: true,
      opacity: baseOpacity * Math.min(1.2, this.cloudCover * 1.8),
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide
    });

    const puffGeo = new THREE.PlaneGeometry(1, 1);
    const instMesh = new THREE.InstancedMesh(puffGeo, cloudMat, count);
    instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instMesh.userData = { altitude, count, scaleBase, baseOpacity, deckIndex: deckIdx };

    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
      const radius = (0.2 + Math.random() * 0.8) * extent;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = altitude + (Math.random() - 0.5) * (altitude * 0.12);

      const scale = scaleBase * (0.75 + Math.random() * 0.65);

      dummy.position.set(x, y, z);
      dummy.rotation.x = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.25;
      dummy.rotation.z = Math.random() * Math.PI * 2;
      dummy.scale.set(scale, scale * 0.88, 1);
      dummy.updateMatrix();

      instMesh.setMatrixAt(i, dummy.matrix);

      // Register puff for in-cloud proximity checks
      this.cloudPuffPositions.push({
        x, y, z,
        radius: scale * 0.45,
        deckIndex: deckIdx,
        active: true
      });
    }

    instMesh.instanceMatrix.needsUpdate = true;
    this.deckMeshes.push(instMesh);
    this.group.add(instMesh);
  }

  _initSpeedStreaks() {
    this.streakGroup = new THREE.Group();
    this.streakGroup.name = 'speedStreaks';
    this.camera.add(this.streakGroup);

    const streakCount = 42;
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    // Thin, subtle, aerodynamic speed line geometry
    const lineGeo = new THREE.CylinderGeometry(0.003, 0.007, 1.3, 4);
    lineGeo.rotateX(Math.PI * 0.5);

    this.streakMeshes = [];
    for (let i = 0; i < streakCount; i++) {
      const mesh = new THREE.Mesh(lineGeo, streakMat.clone());
      const theta = Math.random() * Math.PI * 2;
      // Peripheral distribution: bias toward screen edges and corners (center left clear)
      const r = 1.35 + Math.random() * 1.35;
      const z = -2.0 - Math.random() * 2.2;

      mesh.position.set(Math.cos(theta) * r, Math.sin(theta) * r, z);
      mesh.userData = {
        baseZ: z,
        speed: 18 + Math.random() * 14,
        theta,
        r
      };
      this.streakGroup.add(mesh);
      this.streakMeshes.push(mesh);
    }
  }

  setWeather(weatherConfig) {
    if (!weatherConfig) return;
    this.cloudCover = weatherConfig.cloudCover !== undefined ? weatherConfig.cloudCover : 0.35;
    this.windSpeed = weatherConfig.windSpeed !== undefined ? weatherConfig.windSpeed : 1.0;
    this.windDirection = weatherConfig.windDirection || [0.707, 0.707];

    const isClear = Boolean(weatherConfig.sparseCloudsOnly || this.cloudCover <= 0.1 || weatherConfig.id === 'clear');
    const isPartly = !isClear && (this.cloudCover > 0.1 && this.cloudCover <= 0.45);
    const isStormy = (weatherConfig.id === 'storm' || weatherConfig.id === 'rain');

    // Adjust deck visibility, opacity and color based on cloud cover & weather
    for (let idx = 0; idx < this.deckMeshes.length; idx++) {
      const mesh = this.deckMeshes[idx];
      if (!mesh || !mesh.userData || !mesh.material) continue;

      if (isClear) {
        // Clear: only the lowest deck has a few sparse wisps, upper dense decks hidden
        mesh.visible = (idx === 0);
        mesh.material.opacity = Math.max(0.04, mesh.userData.baseOpacity * 0.18);
        mesh.material.color.setHex(0xffffff);
      } else if (isPartly) {
        // Partly cloudy: low & mid decks active with crisp white cumulus
        mesh.visible = (idx < 2);
        mesh.material.opacity = mesh.userData.baseOpacity * 0.70;
        mesh.material.color.setHex(0xf8fafc);
      } else {
        // Overcast / Rain / Fog / Storm: all decks visible
        mesh.visible = true;
        const opacMult = weatherConfig.cloudOpacityMult || 0.90;
        mesh.material.opacity = Math.min(0.92, mesh.userData.baseOpacity * opacMult * 1.3);
        if (isStormy) {
          mesh.material.color.setHex(0x788490); // Dark stormy underbellies
        } else if (weatherConfig.id === 'overcast') {
          mesh.material.color.setHex(0xa8b4c0); // Cool overcast gray
        } else {
          mesh.material.color.setHex(0xe2e8f0);
        }
      }
    }

    // Update active status for all cloud puffs based on deck visibility
    for (let i = 0; i < this.cloudPuffPositions.length; i++) {
      const p = this.cloudPuffPositions[i];
      const deckMesh = this.deckMeshes[p.deckIndex];
      p.active = Boolean(deckMesh && deckMesh.visible);
    }

    // Clear weather guarantees ZERO in-cloud mist overlay on camera
    if (isClear) {
      this.inCloudFactor = 0.0;
      if (this.mistQuad) this.mistQuad.visible = false;
      if (this.mistMat) this.mistMat.opacity = 0.0;
    }
  }

  setQuality(level) {
    const isLow = (level === 'low');
    this.group.visible = !isLow;
  }

  update(dt, activeUnit) {
    // 1. Cloud Deck Wind Drift
    const driftSpeed = 3.5 * this.windSpeed * dt;
    this.group.position.x += this.windDirection[0] * driftSpeed;
    this.group.position.z += this.windDirection[1] * driftSpeed;

    // 2. In-Cloud Detection & Cockpit Visibility Reduction
    const isClear = Boolean(this.weatherConfig?.sparseCloudsOnly || this.cloudCover <= 0.1 || this.weatherConfig?.id === 'clear');
    let insidePuff = false;
    let closestDistSq = Infinity;

    if (!isClear) {
      const testPos = (activeUnit && activeUnit.domain === 'air') ? activeUnit.position : this.camera.position;

      // Check proximity only to cloud puffs in active visible decks
      const localX = testPos.x - this.group.position.x;
      const localZ = testPos.z - this.group.position.z;
      const localY = testPos.y;

      for (let i = 0; i < this.cloudPuffPositions.length; i++) {
        const p = this.cloudPuffPositions[i];
        if (!p.active) continue; // Only check puffs from currently active decks
        const dy = Math.abs(localY - p.y);
        if (dy < p.radius * 0.65) {
          const dx = localX - p.x;
          const dz = localZ - p.z;
          const dSq = dx * dx + dz * dz;
          const rSq = p.radius * p.radius;
          if (dSq < rSq) {
            insidePuff = true;
            const distNorm = Math.sqrt(dSq) / p.radius;
            if (distNorm < closestDistSq) closestDistSq = distNorm;
          }
        }
      }
    }

    const targetFactor = insidePuff ? Math.max(0.35, 1.0 - closestDistSq) : 0.0;
    this.inCloudFactor += (targetFactor - this.inCloudFactor) * Math.min(1.0, dt * 4.5);

    if (this.mistMat && this.mistQuad) {
      this.mistQuad.visible = (this.inCloudFactor > 0.02);
      this.mistMat.opacity = this.inCloudFactor * 0.78;
    }

    // 3. Update speed streaks based on active unit's velocity (Aircraft high speed smoothstep)
    const isAirUnit = activeUnit && (activeUnit.type === 'fighter' || activeUnit.type === 'bomber' || activeUnit.domain === 'air');
    if (!isAirUnit || this.streakMeshes.length === 0) {
      if (this.currentStreakIntensity > 0) {
        this.currentStreakIntensity = Math.max(0, this.currentStreakIntensity - dt * 8.0);
        for (const mesh of this.streakMeshes) {
          mesh.material.opacity = 0.0;
        }
      }
      return;
    }

    const phys = getPhysicsConfig('aircraft') || {};
    const slCfg = phys.speedLines || {};
    const minRatio = slCfg.minSpeedRatio !== undefined ? slCfg.minSpeedRatio : 0.70;
    const maxRatio = slCfg.maxSpeedRatio !== undefined ? slCfg.maxSpeedRatio : 1.05;
    const maxOpacity = slCfg.maxOpacity !== undefined ? slCfg.maxOpacity : 0.28;
    const boostAmount = slCfg.afterburnerBoost !== undefined ? slCfg.afterburnerBoost : 0.35;

    const maxSpd = (phys.maxSpeed || 48.0) * (activeUnit.worldSpeedScale || 1.4);
    const currentSpeed = Math.abs(activeUnit.speed || 0);
    const speedRatio = currentSpeed / Math.max(1.0, maxSpd);

    // Smoothstep: zero below 70% of max speed, smooth curve to full intensity at maxSpeed/WEP
    let baseIntensity = 0;
    if (speedRatio > minRatio) {
      const x = Math.max(0.0, Math.min(1.0, (speedRatio - minRatio) / (maxRatio - minRatio)));
      baseIntensity = x * x * (3.0 - 2.0 * x);
    }

    // Afterburner boost: adds distinct extra speed line intensity when WEP is engaged
    const isAfterburning = Boolean(activeUnit.isWepActive || (activeUnit.throttlePercent > 100));
    if (isAfterburning) {
      this.afterburnerBoostFactor = Math.min(1.0, (this.afterburnerBoostFactor || 0) + 4.5 * dt);
    } else {
      this.afterburnerBoostFactor = Math.max(0.0, (this.afterburnerBoostFactor || 0) - 2.5 * dt);
    }

    const targetIntensity = Math.min(1.0, baseIntensity + (this.afterburnerBoostFactor || 0) * boostAmount);

    // Smooth temporal damping to avoid abrupt flashing
    this.currentStreakIntensity = this.currentStreakIntensity || 0;
    this.currentStreakIntensity += (targetIntensity - this.currentStreakIntensity) * Math.min(1.0, dt * 7.0);

    const activeOpacity = this.currentStreakIntensity * maxOpacity;

    for (const mesh of this.streakMeshes) {
      mesh.material.opacity = activeOpacity;
      if (activeOpacity > 0.001) {
        mesh.position.z += mesh.userData.speed * dt * Math.max(1.0, currentSpeed / 25.0);
        if (mesh.position.z > -0.6) {
          mesh.position.z = mesh.userData.baseZ - 1.5;
        }
      }
    }
  }
}

function clamp01(v) {
  return Math.max(0.0, Math.min(1.0, v));
}
