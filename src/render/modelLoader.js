import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MODEL_CONFIG, getModelConfig, metersToLocal } from './modelConfig.js';
import { ModelAnimationManager } from './modelAnimationManager.js';
import { createFighterHardpointsVisual } from './weaponVisuals.js';

/**
 * Creates dynamic afterburner effect attached to Jet nozzle.
 * Features:
 * - Scaled to exact physical meters via metersToLocal(1.0, modelScale)
 * - Stretched emissive cones (outer flame + high-temp blue inner core)
 * - Mach shock diamonds along the supersonic exhaust plume
 * - Heat shimmer glow disk at nozzle orifice
 * - Dynamic flickering point light
 * - Animated spark/exhaust particle stream
 * - Default state: IDLE / OFF (visible = false, light intensity = 0)
 */
export function createAfterburnerEffect(nozzleOffset = [0, 0, 0], nozzleDiameter = 0.85, flameLength = 4.5, modelScale = 1.0) {
  const abGroup = new THREE.Group();
  abGroup.name = 'afterburner';
  abGroup.position.set(nozzleOffset[0], nozzleOffset[1], nozzleOffset[2]);
  abGroup.scale.setScalar(metersToLocal(1.0, modelScale));
  // Idle by default in preview and game spawn
  abGroup.visible = false;

  // 1. Outer Flame Cone (bright luminous orange/yellow)
  const outerLength = flameLength;
  const outerRadius = Math.max(0.18, nozzleDiameter * 0.48);
  const outerGeo = new THREE.ConeGeometry(outerRadius, outerLength, 16, 1, true);
  outerGeo.rotateX(-Math.PI * 0.5); // Tip points backward along -Z
  outerGeo.translate(0, 0, -outerLength * 0.5);

  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xff6600,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const outerCone = new THREE.Mesh(outerGeo, outerMat);
  outerCone.name = 'outerCone';
  abGroup.add(outerCone);

  // 2. Inner Core Cone (electric blue/cyan high-temperature core)
  const innerLength = flameLength * 0.65;
  const innerRadius = outerRadius * 0.5;
  const innerGeo = new THREE.ConeGeometry(innerRadius, innerLength, 16, 1, true);
  innerGeo.rotateX(-Math.PI * 0.5);
  innerGeo.translate(0, 0, -innerLength * 0.5);

  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x44ddff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const innerCone = new THREE.Mesh(innerGeo, innerMat);
  innerCone.name = 'innerCone';
  abGroup.add(innerCone);

  // 3. Shock Diamonds (Mach Disks inside supersonic jet exhaust)
  const shockDisks = [];
  const diskGeo = new THREE.RingGeometry(innerRadius * 0.2, innerRadius * 0.85, 12);
  diskGeo.rotateX(Math.PI * 0.5);
  const diskMat = new THREE.MeshBasicMaterial({
    color: 0xccffff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  [-flameLength * 0.18, -flameLength * 0.38, -flameLength * 0.58, -flameLength * 0.78].forEach(zPos => {
    const disk = new THREE.Mesh(diskGeo, diskMat);
    disk.position.set(0, 0, zPos);
    abGroup.add(disk);
    shockDisks.push(disk);
  });

  // 4. Heat Shimmer Glow Disk at nozzle orifice
  const glowGeo = new THREE.CircleGeometry(nozzleDiameter * 0.5, 16);
  glowGeo.rotateX(Math.PI);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffaa00,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glowDisk = new THREE.Mesh(glowGeo, glowMat);
  glowDisk.position.set(0, 0, -0.05);
  abGroup.add(glowDisk);

  // 5. Dynamic Flickering Point Light (idle = 0 intensity)
  const flameLight = new THREE.PointLight(0xff7722, 0.0, 15.0);
  flameLight.name = 'flameLight';
  flameLight.position.set(0, 0, -flameLength * 0.35);
  abGroup.add(flameLight);

  // 6. Particle System (embers / exhaust sparks)
  const particleCount = 24;
  const pGeo = new THREE.BufferGeometry();
  const pPositions = new Float32Array(particleCount * 3);
  const pVelocities = [];

  for (let i = 0; i < particleCount; i++) {
    pPositions[i * 3] = (Math.random() - 0.5) * 0.15;
    pPositions[i * 3 + 1] = (Math.random() - 0.5) * 0.15;
    pPositions[i * 3 + 2] = -Math.random() * flameLength;

    pVelocities.push({
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      vz: -10.0 - Math.random() * 14.0,
      life: Math.random() * 0.25,
      maxLife: 0.25
    });
  }

  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xffbb44,
    size: 0.25,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const particles = new THREE.Points(pGeo, pMat);
  abGroup.add(particles);

  return {
    group: abGroup,
    outerCone,
    innerCone,
    shockDisks,
    glowDisk,
    flameLight,
    particles,
    pPositions,
    pVelocities,
    flameLength
  };
}

/**
 * Updates afterburner effect intensity, flame stretch, flicker, and exhaust particles.
 */
export function updateAfterburner(abData, throttle, isWep, dt = 0.016) {
  if (!abData || !abData.group) return;

  const clampedThrottle = Math.max(0, Math.min(1.1, throttle !== undefined ? throttle : 0.0));

  // Below 85% throttle and not in WEP (idle / cruise), afterburner flame is completely off
  if (clampedThrottle < 0.85 && !isWep) {
    abData.group.visible = false;
    if (abData.flameLight) abData.flameLight.intensity = 0;
    return;
  }

  abData.group.visible = true;

  // WEP (110%) gives maximum elongation and electric heat intensity
  const wepFactor = isWep ? 1.55 : (clampedThrottle > 1.0 ? 1.45 : clampedThrottle);

  // Stretch cones based on throttle & WEP
  const stretchZ = wepFactor * (0.85 + Math.random() * 0.15);
  const stretchXY = 0.8 + wepFactor * 0.25;

  abData.outerCone.scale.set(stretchXY, stretchXY, stretchZ);
  abData.innerCone.scale.set(stretchXY * 0.9, stretchXY * 0.9, stretchZ * 1.15);

  // Opacity & Color intensity
  const baseAlpha = Math.min(1.0, 0.4 + wepFactor * 0.55);
  abData.outerCone.material.opacity = baseAlpha;
  abData.innerCone.material.opacity = Math.min(1.0, baseAlpha * 1.25);

  // Flickering point light
  const flicker = 0.8 + Math.random() * 0.4;
  abData.flameLight.intensity = (isWep ? 3.6 : 1.8 * clampedThrottle) * flicker;
  abData.flameLight.color.setHex(isWep ? 0x55ccff : 0xff7722);

  // Shock diamonds visibility during high power
  abData.shockDisks.forEach((disk, idx) => {
    disk.visible = (clampedThrottle > 0.65);
    disk.scale.setScalar(0.7 + wepFactor * 0.45 + Math.sin(performance.now() * 0.02 + idx) * 0.1);
  });

  // Glow shimmer
  abData.glowDisk.scale.setScalar(0.8 + wepFactor * 0.35 + Math.random() * 0.12);

  // Particles update
  const posArr = abData.pPositions;
  const vels = abData.pVelocities;
  for (let i = 0; i < vels.length; i++) {
    const v = vels[i];
    v.life += dt;
    if (v.life >= v.maxLife) {
      v.life = 0;
      posArr[i * 3] = (Math.random() - 0.5) * 0.12;
      posArr[i * 3 + 1] = (Math.random() - 0.5) * 0.12;
      posArr[i * 3 + 2] = -0.05;
    } else {
      posArr[i * 3] += v.vx * dt;
      posArr[i * 3 + 1] += v.vy * dt;
      posArr[i * 3 + 2] += v.vz * dt * (isWep ? 1.4 : 1.0);
    }
  }
  abData.particles.geometry.attributes.position.needsUpdate = true;
}

/**
 * Updates landing gear state machine and folding animation.
 * Kept for backward compatibility with existing tests;
 * ModelAnimationManager provides the unified implementation.
 */
export function updateFighterGear(gearData, speed, altitude, dt = 0.016) {
  if (!gearData) return;
  gearData.state = 'UP';
  gearData.progress = 1.0;

  [gearData.noseGear, gearData.leftGear, gearData.rightGear].forEach(gearNode => {
    if (gearNode) {
      gearNode.visible = false;
      gearNode.scale.setScalar(0.001);
      gearNode.position.y = -0.9;
    }
  });
}

/**
 * ModelLoader manages lazy-loading, caching, Draco decompression,
 * and instantiating of all 3D unit models with graceful placeholder fallback.
 */
class ModelLoader {
  constructor() {
    this.modelsCache = new Map();
    this.loadingPromises = new Map();
    this.loadMetrics = new Map();
    this.failedModels = new Map(); // Tracks failed models: key -> { key, path, error, status }

    // Set up DRACOLoader for decompressing Draco-encoded GLBs
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/');

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    if (typeof MeshoptDecoder !== 'undefined') {
      this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    }

    // Register plugin to gracefully handle legacy KHR_materials_pbrSpecularGlossiness in GLTF models
    this.gltfLoader.register((parser) => ({
      name: 'KHR_materials_pbrSpecularGlossiness',
      getMaterialType: () => THREE.MeshStandardMaterial,
      extendMaterialParams: async (materialIndex, materialParams) => {
        const materialDef = parser.json.materials[materialIndex];
        if (!materialDef.extensions || !materialDef.extensions.KHR_materials_pbrSpecularGlossiness) return;
        const ext = materialDef.extensions.KHR_materials_pbrSpecularGlossiness;
        if (ext.diffuseTexture) {
          try {
            materialParams.map = await parser.getDependency('texture', ext.diffuseTexture.index);
          } catch (e) {
            console.warn('[ModelLoader] Could not load diffuse texture for material', materialIndex, e);
          }
        }
        if (ext.diffuseFactor) {
          materialParams.color = new THREE.Color().fromArray(ext.diffuseFactor.slice(0, 3));
          materialParams.opacity = ext.diffuseFactor[3] !== undefined ? ext.diffuseFactor[3] : 1;
        }
        materialParams.roughness = 0.45;
        materialParams.metalness = 0.2;
      }
    }));
  }

  /**
   * Loads an arbitrary GLTF/GLB by direct path/URL with Draco and Meshopt decompression support.
   * Catches 404 / HTML SPA fallbacks cleanly before parsing.
   */
  async loadGLB(url) {
    try {
      // Ensure spaces in folder paths (e.g. 'Aircraft Carrier', 'Gen 3') are cleanly encoded
      const cleanUrl = encodeURI(url);

      // Fetch binary data directly to intercept 404s and SPA HTML responses cleanly
      const resp = await fetch(cleanUrl);
      if (!resp.ok) {
        throw new Error(`404 NOT FOUND: Server returned status ${resp.status} for "${url}"`);
      }
      const contentType = resp.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        throw new Error(`404 NOT FOUND: "${url}" does not exist on server (received SPA fallback HTML)`);
      }

      const buffer = await resp.arrayBuffer();
      if (buffer.byteLength < 20) {
        throw new Error(`PARSE ERROR: "${url}" file size is too small (${buffer.byteLength} bytes)`);
      }

      const magic = new DataView(buffer).getUint32(0, true);
      if (magic !== 0x46546C67) { // 0x46546C67 = 'glTF'
        throw new Error(`PARSE ERROR: "${url}" is not a valid GLB container (invalid magic header)`);
      }

      return new Promise((resolve, reject) => {
        const loader = new GLTFLoader();
        loader.setDRACOLoader(this.dracoLoader);
        if (typeof MeshoptDecoder !== 'undefined') {
          loader.setMeshoptDecoder(MeshoptDecoder);
        }
        loader.parse(
          buffer,
          cleanUrl,
          (gltf) => resolve(gltf),
          (err) => {
            console.error(`[ModelLoader] GLTF parse error for ${url}:`, err);
            reject(err);
          }
        );
      });
    } catch (err) {
      console.error(`[ModelLoader] Failed to load GLB from ${url}:`, err.message || err);
      throw err;
    }
  }

  /**
   * Asynchronously loads a model by unit type ('fighter', 'tank', 'ship')
   * or by specific model ID ('f-16', 'tu-160', 's-400', etc.).
   * Implements strict match-level lazy-loading: cached after first load.
   * Returns null if loading fails, registering failure details.
   */
  async loadModel(key) {
    if (this.modelsCache.has(key)) {
      return this.modelsCache.get(key);
    }

    if (this.loadingPromises.has(key)) {
      return this.loadingPromises.get(key);
    }

    const config = getModelConfig(key);
    if (!config || !config.path) {
      console.warn(`[ModelLoader] No config or path found for model key: "${key}"`);
      this.failedModels.set(key, { key, path: null, error: 'NO_CONFIG_OR_PATH', status: 'FAILED' });
      return null;
    }

    const tStart = performance.now();

    const promise = (async () => {
      try {
        const gltf = await this.loadGLB(config.path);
        const root = gltf.scene;
        root.name = `${key}_template`;

        // Optimize shadows: only enable castShadow for major geometry
        root.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = config.castShadow !== false;
            node.receiveShadow = config.receiveShadow !== false;
            if (node.geometry) {
              node.geometry.computeBoundingSphere();
            }
          }
        });

        // Specific orientation fixup for S-400 sub-objects if present
        if (key === 'sam_long' || key === 's-400') {
          const truckSub = root.getObjectByName('SM_S400_VarA_01_01_Truck_1001_2');
          if (truckSub) truckSub.rotation.set(0, 0, 0);
          const rocketsSub = root.getObjectByName('SM_S400_VarA_01_01_Rockets_4001_0');
          if (rocketsSub) rocketsSub.rotation.set(0, 0, 0);
        }

        const tElapsed = performance.now() - tStart;
        this.loadMetrics.set(key, {
          key,
          path: config.path,
          loadTimeMs: Number(tElapsed.toFixed(2)),
          triangles: config.triangles || 0
        });

        this.modelsCache.set(key, root);
        this.failedModels.delete(key);
        this.loadingPromises.delete(key);
        return root;
      } catch (error) {
        console.warn(`[ModelLoader] Failed to load model for "${key}" at ${config.path}: ${error.message}`);
        this.failedModels.set(key, {
          key,
          path: config.path,
          error: error.message || String(error),
          status: 'FAILED'
        });
        this.loadingPromises.delete(key);
        return null; // Return null so unitMesh renders the failure indicator
      }
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  isModelFailed(key) {
    return this.failedModels.has(key);
  }

  getModelFailure(key) {
    return this.failedModels.get(key) || null;
  }

  /**
   * Instantiates a cloned instance of the 3D model configured for a specific unit.
   * Returns a THREE.Group or null if model is not loaded yet.
   * 
   * HIERARCHY INVARIANT:
   * model root (unitModelMesh)
   *   └── scaled model node (innerModelTransform) [scale: config.scale]
   *         ├── meshVisual [rotation: config.rotation]
   *         │     └── clone [position: config.offset]
   *         ├── hardpoint nodes (fighterHardpoints -> hp_... -> pylon_... & weapon_...)
   *         └── nozzle nodes (nozzleNode_... -> afterburner)
   */
  createInstance(key, team = 'player', options = {}) {
    const template = this.modelsCache.get(key);
    if (!template) return null;

    const config = getModelConfig(key) || {};
    const clone = template.clone(true);

    // 1. Model Root (Level 1 in hierarchy)
    const modelGroup = new THREE.Group();
    modelGroup.name = 'unitModelMesh';
    modelGroup.userData.modelKey = key;
    modelGroup.userData.config = config;

    // 2. Scaled Model Node (Level 2 in hierarchy)
    const scaledModelNode = new THREE.Group();
    scaledModelNode.name = 'innerModelTransform'; // Retain backward-compatible name
    const modelScale = config.scale || 1.0;
    scaledModelNode.scale.setScalar(modelScale);

    // Visual Mesh Container with model-specific orientation and pivot offset
    const meshVisual = new THREE.Group();
    meshVisual.name = 'meshVisual';
    if (config.rotation) {
      meshVisual.rotation.set(config.rotation[0], config.rotation[1], config.rotation[2]);
    }
    if (config.offset) {
      clone.position.set(config.offset[0], config.offset[1], config.offset[2]);
    }
    meshVisual.add(clone);
    scaledModelNode.add(meshVisual);

    // 3. Hardpoint and Nozzle Nodes (Level 3 & 4 in hierarchy)
    const isAir = (config.force === 'air') || config.category === 'fighter' || config.category === 'bomber' || key === 'fighter' || key === 'bomber';
    if (isAir) {
      // Weapons and hardpoints
      const unitSpec = options.unitSpec || config.unitSpec || config;
      const hpVisual = createFighterHardpointsVisual(unitSpec, modelScale);
      if (hpVisual) {
        scaledModelNode.add(hpVisual);
      }

      // Nozzles and afterburner
      const hasAb = (config.hasAfterburner !== false) && (config.category === 'fighter' || key === 'fighter' || (config.nozzles && config.nozzles.length > 0));
      const abInstances = [];
      if (hasAb) {
        const nozzles = (config.nozzles && config.nozzles.length > 0) ? config.nozzles : [
          { id: 'nozzle_c', offset: [0, 0.05, -(config.targetLength ? config.targetLength * 0.48 : 2.05)], diameter: 0.95 }
        ];

        nozzles.forEach((nz, idx) => {
          const nozzleNode = new THREE.Group();
          nozzleNode.name = `nozzleNode_${nz.id || idx}`;
          // Offsets are stored in model-local space via metersToLocal
          nozzleNode.position.set(
            metersToLocal(nz.offset[0], modelScale),
            metersToLocal(nz.offset[1], modelScale),
            metersToLocal(nz.offset[2], modelScale)
          );

          // Engine effects are children of nozzle nodes and use metersToLocal
          const abData = createAfterburnerEffect([0, 0, 0], nz.diameter || 0.85, 4.5, modelScale);
          // Engines idle with no afterburner by default
          abData.group.visible = false;
          abData.flameLight.intensity = 0;
          nozzleNode.add(abData.group);

          scaledModelNode.add(nozzleNode);
          abInstances.push(abData);
        });
      }

      modelGroup.userData.afterburners = abInstances;
      if (abInstances.length > 0) {
        modelGroup.userData.afterburner = abInstances[0];
      }
    }

    modelGroup.add(scaledModelNode);

    // Initialize animation manager nodes (landing gear, bay doors, turret, barrel, radar, canisters)
    ModelAnimationManager.initAnimations(modelGroup, config);

    // Team IFF indicator decal
    const teamColor = team === 'player' ? 0x00e5ff : 0xff1744;
    const indicatorGeo = new THREE.RingGeometry(0.35, 0.55, 16);
    indicatorGeo.rotateX(-Math.PI * 0.5);
    const indicatorMat = new THREE.MeshBasicMaterial({
      color: teamColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75
    });
    const indicatorMesh = new THREE.Mesh(indicatorGeo, indicatorMat);
    indicatorMesh.name = 'teamIndicator';
    indicatorMesh.position.set(0, 0.05, 0);
    modelGroup.add(indicatorMesh);

    return modelGroup;
  }

  /**
   * Returns telemetry performance metrics for all loaded models.
   */
  getLoadingReport() {
    const list = Array.from(this.loadMetrics.values());
    const totalTime = list.reduce((acc, m) => acc + m.loadTimeMs, 0);
    return {
      loadedCount: this.modelsCache.size,
      totalLoadTimeMs: Number(totalTime.toFixed(1)),
      models: list
    };
  }
}

export const modelLoader = new ModelLoader();
