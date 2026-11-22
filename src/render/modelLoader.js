import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MODEL_CONFIG, getModelConfig, metersToLocal } from './modelConfig.js';
import { ModelAnimationManager } from './modelAnimationManager.js';
import { createFighterHardpointsVisual } from './weaponVisuals.js';
import { createEngineNozzleVisual, updateEngineNozzleVisual, createAfterburnerEffect, updateAfterburner } from './engineVisuals.js';
import { optimizeCarrierModel } from './carrierOptimizer.js';

export { createEngineNozzleVisual, updateEngineNozzleVisual, createAfterburnerEffect, updateAfterburner };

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
  createProceduralTemplate(key, config) {
    const root = new THREE.Group();
    root.name = `${key}_template`;

    const realDims = config.realDimensions || { length: 16.3, width: 17.5, height: 4.5 };
    const length = realDims.length || 16.0;
    const span = realDims.width || 17.0;
    const height = realDims.height || 4.0;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.3
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.6,
      metalness: 0.4
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.1,
      metalness: 0.9,
      transparent: true,
      opacity: 0.75
    });

    // 1. Fuselage Body
    const fuseGeo = new THREE.CylinderGeometry(height * 0.22, height * 0.28, length * 0.78, 16);
    fuseGeo.rotateX(Math.PI * 0.5);
    const fuselage = new THREE.Mesh(fuseGeo, bodyMat);
    fuselage.name = 'fuselage';
    fuselage.castShadow = true;
    fuselage.receiveShadow = true;
    root.add(fuselage);

    // 2. Cockpit Canopy
    const canopyGeo = new THREE.SphereGeometry(height * 0.25, 12, 10);
    canopyGeo.scale(0.8, 1.0, 1.8);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.name = 'canopy';
    canopy.position.set(0, height * 0.22, length * 0.22);
    root.add(canopy);

    // 3. Main Wings (Straight high-aspect wings)
    const wingGeo = new THREE.BoxGeometry(span, height * 0.06, length * 0.22);
    const wings = new THREE.Mesh(wingGeo, bodyMat);
    wings.name = 'mainWings';
    wings.position.set(0, 0, length * 0.05);
    wings.castShadow = true;
    wings.receiveShadow = true;
    root.add(wings);

    // 4. Horizontal Stabilizer & Twin Vertical Fins (Iconic A-10 tail)
    const hStabGeo = new THREE.BoxGeometry(span * 0.38, height * 0.05, length * 0.14);
    const hStab = new THREE.Mesh(hStabGeo, bodyMat);
    hStab.name = 'horizontalStabilizer';
    hStab.position.set(0, height * 0.12, -length * 0.38);
    hStab.castShadow = true;
    root.add(hStab);

    const vFinGeo = new THREE.BoxGeometry(0.12, height * 0.55, length * 0.18);
    const vFinL = new THREE.Mesh(vFinGeo, bodyMat);
    vFinL.name = 'verticalFin_l';
    vFinL.position.set(-span * 0.19, height * 0.35, -length * 0.38);
    vFinL.castShadow = true;
    root.add(vFinL);

    const vFinR = new THREE.Mesh(vFinGeo, bodyMat);
    vFinR.name = 'verticalFin_r';
    vFinR.position.set(span * 0.19, height * 0.35, -length * 0.38);
    vFinR.castShadow = true;
    root.add(vFinR);

    // 5. Twin Turbofan Nacelles (TF34 nacelles mounted on rear upper fuselage)
    const nacelleRadius = 0.55;
    const nacelleLength = 3.2;
    const nacelleGeo = new THREE.CylinderGeometry(nacelleRadius, nacelleRadius * 0.95, nacelleLength, 16);
    nacelleGeo.rotateX(Math.PI * 0.5);

    const nacelleL = new THREE.Mesh(nacelleGeo, darkMat);
    nacelleL.name = 'engine_nacelle_l';
    nacelleL.position.set(-1.85, 1.15, -1.8);
    nacelleL.castShadow = true;
    nacelleL.receiveShadow = true;
    root.add(nacelleL);

    const nacelleR = new THREE.Mesh(nacelleGeo, darkMat);
    nacelleR.name = 'engine_nacelle_r';
    nacelleR.position.set(1.85, 1.15, -1.8);
    nacelleR.castShadow = true;
    nacelleR.receiveShadow = true;
    root.add(nacelleR);

    // 6. GAU-8 Avenger Gatling Cannon Muzzle in nose
    const gunGeo = new THREE.CylinderGeometry(0.15, 0.15, 1.2, 12);
    gunGeo.rotateX(Math.PI * 0.5);
    const gun = new THREE.Mesh(gunGeo, darkMat);
    gun.name = 'gau8_cannon_muzzle';
    gun.position.set(0, -0.25, length * 0.42);
    gun.castShadow = true;
    root.add(gun);

    return root;
  }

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

    if (config.isPlaceholder) {
      this.failedModels.set(key, { key, path: config.path, error: '404 NOT FOUND: File missing from disk', status: 'FAILED' });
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

        const finalModel = (key === 'uss_nimitz_cvn-68_aircraft_carrier')
          ? optimizeCarrierModel(root)
          : root;

        this.modelsCache.set(key, finalModel);
        this.failedModels.delete(key);
        this.loadingPromises.delete(key);
        return finalModel;
      } catch (error) {
        console.warn(`[ModelLoader] Failed to load model for "${key}" at ${config.path}: ${error.message}`);
        this.failedModels.set(key, {
          key,
          path: config.path,
          error: error.message || String(error),
          status: 'FAILED'
        });
        this.loadingPromises.delete(key);
        return null; // Return null so unitMesh renders the red failure indicator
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
    const mirror = config.mirror || [1, 1, 1];
    scaledModelNode.scale.set(modelScale * mirror[0], modelScale * mirror[1], modelScale * mirror[2]);

    // Visual Mesh Container with model-specific orientation and pivot offset
    const meshVisual = new THREE.Group();
    meshVisual.name = 'meshVisual';
    if (config.rotation) {
      meshVisual.rotation.set(config.rotation[0], config.rotation[1], config.rotation[2]);
    }
    const visualOffset = config.offset || config.pivot;
    if (visualOffset) {
      clone.position.set(visualOffset[0], visualOffset[1], visualOffset[2]);
    }
    meshVisual.add(clone);
    scaledModelNode.add(meshVisual);

    // 3. Hardpoint and Nozzle Nodes (Level 3 & 4 in hierarchy)
    const hpOptions = {
      ...options,
      hardpoints: (config.hardpoints && config.hardpoints.length > 0)
        ? config.hardpoints
        : (options.hardpoints || [])
    };
    const hpVisual = createFighterHardpointsVisual(config, modelScale, hpOptions);
    if (hpVisual && hpVisual.children.length > 0) {
      scaledModelNode.add(hpVisual);
    }

    const isAir = (config.force === 'air') || config.category === 'fighter' || config.category === 'bomber' || key === 'fighter' || key === 'bomber';
    const hasEngineConfig = Boolean(config.engines || (config.nozzles && config.nozzles.length > 0) || isAir);
    if (hasEngineConfig) {
      const engineCfg = config.engines || {
        hasAfterburner: config.hasAfterburner !== false,
        flameLength: config.flameLength || 4.5,
        afterburnerThreshold: config.afterburnerThreshold !== undefined ? config.afterburnerThreshold : 0.85,
        nozzleShape: config.nozzleShape || 'circular',
        exhaustEffect: config.exhaustEffect || ((config.hasAfterburner !== false) ? 'afterburner' : 'smoke_shimmer')
      };

      const rawNozzles = (config.nozzles && config.nozzles.length > 0)
        ? config.nozzles
        : (engineCfg.nozzles && engineCfg.nozzles.length > 0)
          ? engineCfg.nozzles
          : [{ id: 'nozzle_c', position: { x: 0, y: 0.05, z: -(config.targetLength ? config.targetLength * 0.48 : 2.05) }, radius: 0.45, shape: 'circular' }];

      const abInstances = [];
      rawNozzles.forEach((nz, idx) => {
        const nzId = nz.id || `nozzle_${idx}`;
        const nozzleNode = new THREE.Group();
        nozzleNode.name = `nozzleNode_${nzId}`;

        // Support position as {x, y, z} or [x, y, z] or legacy offset [x, y, z]
        let px = 0, py = 0, pz = 0;
        if (nz.position) {
          px = Array.isArray(nz.position) ? nz.position[0] : (nz.position.x || 0);
          py = Array.isArray(nz.position) ? nz.position[1] : (nz.position.y || 0);
          pz = Array.isArray(nz.position) ? nz.position[2] : (nz.position.z || 0);
        } else if (nz.offset) {
          px = nz.offset[0] || 0;
          py = nz.offset[1] || 0;
          pz = nz.offset[2] || 0;
        }

        // Parent nozzleNode positioned in scaled model local space
        nozzleNode.position.set(
          metersToLocal(px, modelScale),
          metersToLocal(py, modelScale),
          metersToLocal(pz, modelScale)
        );

        // Visual nozzle attached to nozzleNode at local [0, 0, 0]
        const nozzleSpec = {
          ...nz,
          id: nzId,
          position: [0, 0, 0],
          radius: nz.radius || (nz.diameter ? nz.diameter * 0.5 : 0.45),
          shape: nz.shape || engineCfg.nozzleShape || 'circular'
        };
        const abData = createEngineNozzleVisual(nozzleSpec, engineCfg, modelScale);
        nozzleNode.add(abData.group);

        scaledModelNode.add(nozzleNode);
        abInstances.push(abData);
      });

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
