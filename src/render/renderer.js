import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { createPhysicalSky } from './sky.js';
import { setupAtmosphericHeightFog } from './atmosphericFog.js';
import { createTerrainMesh } from './terrainMesh.js';
import { createChunkedTerrain } from './chunkedTerrain.js';
import { createInstancedProps } from './propsMesh.js';
import { Sea } from './seaMesh.js';
import { AltitudeCues } from './altitudeCues.js';
import { WeatherSystem } from './weather.js';
import { createUnitMesh } from './unitMesh.js';
import { ChaseCamera } from './chaseCamera.js';
import { updateFighterGear, updateAfterburner, modelLoader } from './modelLoader.js';
import { ModelAnimationManager } from './modelAnimationManager.js';
import { ExplosionSystem } from './explosionSystem.js';
import { getTerrainHeight, getWaterHeight, getActiveTerrainMap, getTerrainAt, setTerrainWeather } from '../core/terrain.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import mapsConfig from '../../data/maps.json' assert { type: 'json' };
import { WEATHER_PRESETS, TIME_OF_DAY_PRESETS } from '../core/environmentConfig.js';
import { ProceduralEnvMapManager } from './proceduralEnvMap.js';

// Install Three-Mesh-BVH accelerated raycasting extensions globally
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

// Install exponential height fog and blue haze shaders globally
setupAtmosphericHeightFog();

/**
 * GameRenderer - Handles Three.js visualization for Iron Horizon
 * ARCHITECTURE RULE: Render reads the game state and displays it. Core simulation runs independently.
 */
function cleanTerrainGeometry(geometry) {
  if (!geometry || !geometry.attributes.position) return;
  const pos = geometry.attributes.position;
  const idx = geometry.index;
  if (!idx) return;

  const indices = idx.array;
  const newIndices = [];
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cross = new THREE.Vector3();

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];

    if (a === b || b === c || a === c) continue;

    pA.fromBufferAttribute(pos, a);
    pB.fromBufferAttribute(pos, b);
    pC.fromBufferAttribute(pos, c);

    if (!isFinite(pA.x) || !isFinite(pA.y) || !isFinite(pA.z) ||
        !isFinite(pB.x) || !isFinite(pB.y) || !isFinite(pB.z) ||
        !isFinite(pC.x) || !isFinite(pC.y) || !isFinite(pC.z)) {
      continue;
    }

    ab.subVectors(pB, pA);
    ac.subVectors(pC, pA);
    cross.crossVectors(ab, ac);
    const area = cross.length() * 0.5;

    if (area < 1e-7) continue;

    const d1 = ab.length();
    const d2 = ac.length();
    const d3 = pB.distanceTo(pC);
    const maxEdge = Math.max(d1, d2, d3);
    const minEdge = Math.min(d1, d2, d3);

    // Filter extreme needle/spike triangles that stretch across coordinates
    if (minEdge > 0 && (maxEdge / minEdge) > 80.0 && maxEdge > 35.0) {
      continue;
    }

    newIndices.push(a, b, c);
  }

  if (newIndices.length !== indices.length) {
    const ArrayType = pos.count > 65535 ? Uint32Array : Uint16Array;
    geometry.setIndex(new THREE.BufferAttribute(new ArrayType(newIndices), 1));
  }
}

export class GameRenderer {
  constructor(canvasContainer) {
    this.container = canvasContainer;

    // 1. Scene setup with atmospheric height fog
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xa6c2dc, 0.00035);

    // 2. Camera setup with extended 8000m far plane covering endless horizon
    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 8000);
    this.camera.position.set(0, 55, 65);
    this.scene.add(this.camera);

    // 3. WebGL Renderer with Shadow Map
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    // Performance & Power Management: Cap maximum pixel ratio at 1.5 to prevent laptop overheating
    this.targetFps = 60;
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.drsScale = 1.0;
    this.isAutoQuality = false;
    this.recentFrameTimes = [];
    this.lastDrsAdjustTime = performance.now();
    this.lastAutoQualityTime = performance.now();
    this.lastRenderInfo = { calls: 0, triangles: 0, geometries: 0, textures: 0 };

    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.basePixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // Procedural PBR Environment Map Manager
    this.envMapManager = new ProceduralEnvMapManager(this.renderer);

    this.container.appendChild(this.renderer.domElement);

    // 4. Orbit Camera Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 250;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.target.set(10, 5, 5); // Focus near starting player units
    this.controls.update();

    // 5. Lighting & Shadows
    this._initLighting();

    // 6. Ocean
    this.sea = new Sea();
    this.scene.add(this.sea.mesh);
    this.sea.setSunDirection(this.sunLight.position, this.sunLight.color);

    // 7. Physically-Plausible Sky Model
    this.skyObject = createPhysicalSky(this.sunLight.position);
    this.scene.add(this.skyObject.mesh);

    // 8. Terrain
    this.terrainMesh = createTerrainMesh();
    this.scene.add(this.terrainMesh);

    // 9. Environmental Props (Instanced Trees & Rocks)
    this.propsGroup = createInstancedProps();
    this.scene.add(this.propsGroup);

    // 10. Altitude Cues: Cloud Decks & High-Speed Streaks
    this.altitudeCues = new AltitudeCues(this.scene, this.camera);

    // 10b. Weather FX System (Stage 7E): Rain, Thunder, Lightning, Wet Darkening
    this.weatherSystem = new WeatherSystem(this.scene, this.camera, this.renderer);
    this.currentTimeOfDay = 'noon';
    this.currentWeather = 'clear';

    // 9. Unit Mesh Storage & Tracking
    this.unitMeshes = new Map(); // id -> THREE.Group
    this.unitGroup = new THREE.Group();
    this.unitGroup.name = 'units';
    this.scene.add(this.unitGroup);

    // 10. Projectile Visuals Group
    this.projectileMeshes = new Map(); // id -> THREE.Mesh
    this.projectileGroup = new THREE.Group();
    this.projectileGroup.name = 'projectiles';
    this.scene.add(this.projectileGroup);

    // 10b. Cruise missile smoke ribbons (the full boost -> cruise -> dive trajectory)
    this.cruiseTrails = new Map(); // projectile id -> { line, positions, count, last, puffTimer }
    this.cruiseTrailGroup = new THREE.Group();
    this.cruiseTrailGroup.name = 'cruiseTrails';
    this.scene.add(this.cruiseTrailGroup);

    // 11. Explosions Group
    this.explosions = [];
    this.explosionGroup = new THREE.Group();
    this.explosionGroup.name = 'explosions';
    this.scene.add(this.explosionGroup);

    // 11b. Tank Track Dust Group
    this.dustParticles = [];
    this.dustGroup = new THREE.Group();
    this.dustGroup.name = 'trackDust';
    this.scene.add(this.dustGroup);

    // 11c. Countermeasures Flares Group (Stage 5B)
    this.flareMeshes = new Map();
    this.flareGroup = new THREE.Group();
    this.flareGroup.name = 'flares';
    this.scene.add(this.flareGroup);

    // 11d. Bomb Crater Decals Group (Stage 5B)
    this.craterDecals = [];
    this.craterGroup = new THREE.Group();
    this.craterGroup.name = 'craters';
    this.scene.add(this.craterGroup);

    // 11e. Persistent Battlefield Wrecks Group (Stage 5D)
    this.wreckMeshes = new Map();
    this.wreckGroup = new THREE.Group();
    this.wreckGroup.name = 'wrecks';
    this.scene.add(this.wreckGroup);

    // 11f. Smoke Screens Group (Stage 5D)
    this.smokeScreenMeshes = new Map();
    this.smokeScreenGroup = new THREE.Group();
    this.smokeScreenGroup.name = 'smokeScreens';
    this.scene.add(this.smokeScreenGroup);

    // 11g. Floating 3D Damage Numbers Group (Stage 5D)
    this.floatingNumbers = [];
    this.floatingNumbersGroup = new THREE.Group();
    this.floatingNumbersGroup.name = 'floatingNumbers';
    this.scene.add(this.floatingNumbersGroup);

    // 11h. Unit Damage Smoke and Fire Puffs (Stage 5D)
    this.damagePuffs = [];
    this.damagePuffsGroup = new THREE.Group();
    this.damagePuffsGroup.name = 'damagePuffs';
    this.scene.add(this.damagePuffsGroup);

    // 12. Raycasting
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.gameStateRef = null;

    // 13. Third-Person Chase & Cockpit Camera
    this.chaseCamera = new ChaseCamera(this.camera, this.scene);
    this.scene.userData.chaseCamera = this.chaseCamera;
    this.lastRenderTime = performance.now();
    this.latestAimInfo = null;

    // 13b. Layered Realistic Explosion & Particle Engine
    this.explosionSystem = new ExplosionSystem(this.scene, this.camera, getTerrainHeight, getWaterHeight);

    // 14. Post-Processing Pipeline (Bloom & Tone Mapping)
    this.usePostprocessing = true;
    this.composer = null;
    this.bloomPass = null;
    this._initPostprocessing();
    this._initHighSpeedBlur();

    this._initResizeHandler();

    this.activeTerrainObject = this.terrainMesh;

    // 15. Surface & Terrain Debug Overlay (F3)
    this.debugOverlayEnabled = false;
    this.debugGroup = new THREE.Group();
    this.debugGroup.name = 'debugGroup';
    this.scene.add(this.debugGroup);

    window.addEventListener('keydown', (e) => {
      if (e.key === 'F3') {
        e.preventDefault();
        this.toggleDebugOverlay();
      }
    });

    // Initialize Shared Geometries, Materials & Mesh Pools to eliminate runtime allocations
    this._initSharedResources();

    this.setQuality(localStorage.getItem('iron_horizon_gfx') || 'high');
    this.loadMap('desert_outpost');
  }

  async loadMap(mapId) {
    const tStart = performance.now();
    this.currentMapId = mapId;
    const activeMap = getActiveTerrainMap() || {};

    if (!this.mapGroups) {
      this.mapGroups = {};
    }

    // Hide all cached GLB map groups
    for (const gid of Object.keys(this.mapGroups)) {
      if (this.mapGroups[gid]) this.mapGroups[gid].visible = false;
    }

    const isChunked = activeMap.type === 'chunked' || mapId === 'desert_outpost';
    const isGlb = !isChunked && activeMap.type === 'glb';

    if (isChunked) {
      if (this.terrainMesh) this.terrainMesh.visible = false;
      if (this.propsGroup) this.propsGroup.visible = false;

      if (!this.mapGroups[mapId]) {
        try {
          const chunkedGroup = createChunkedTerrain(activeMap);
          this.scene.add(chunkedGroup);
          this.mapGroups[mapId] = chunkedGroup;
        } catch (e) {
          console.error(`[GameRenderer] Failed to build chunked terrain (${mapId}):`, e);
        }
      }

      if (this.mapGroups[mapId]) {
        this.mapGroups[mapId].visible = true;
        this.activeTerrainObject = this.mapGroups[mapId];
      }

      this.camera.far = 16000;
      this.camera.updateProjectionMatrix();
      if (this.scene.fog) {
        this.scene.fog.density = 0.00012;
      }
      if (this.sea && this.sea.setMap) {
        this.sea.setMap(activeMap);
      }
    } else if (isGlb) {
      if (this.terrainMesh) this.terrainMesh.visible = false;
      if (this.propsGroup) this.propsGroup.visible = false;

      const glbUrl = activeMap.glbPath || (mapId === 'desert_outpost' ? '/models/desert_map.glb' : null);

      if (glbUrl) {
        if (!this.mapGroups[mapId]) {
          const mapGroup = new THREE.Group();
          mapGroup.name = `map_${mapId}`;

          try {
            const gltf = await modelLoader.loadGLB(glbUrl);
            const model = gltf.scene;
            const scl = activeMap.scale || 1.0;
            model.scale.set(scl, scl, scl);
            if (activeMap.originOffset) {
              model.position.set(activeMap.originOffset.x || 0, activeMap.originOffset.y || 0, activeMap.originOffset.z || 0);
            }

            model.traverse((node) => {
              if (node.isMesh) {
                node.receiveShadow = true;
                if (node.geometry) {
                  // Strip degenerate triangles and stretched needle spikes from raw GLB
                  cleanTerrainGeometry(node.geometry);

                  // Merge duplicate/seam vertices so vertex normals smoothly blend across faces
                  if (BufferGeometryUtils && BufferGeometryUtils.mergeVertices) {
                    try {
                      node.geometry = BufferGeometryUtils.mergeVertices(node.geometry, 1e-4);
                    } catch (_) {}
                  }
                  // Ensure smooth vertex normals across terrain meshes to eliminate faceted polygon shading
                  node.geometry.computeVertexNormals();
                  node.geometry.computeBoundingBox();
                  node.geometry.computeBoundingSphere();
                  node.geometry.computeBoundsTree();
                }
                node.frustumCulled = true;

                const bSphere = node.geometry?.boundingSphere;
                const radius = bSphere ? bSphere.radius * scl : 50;
                node.castShadow = radius > 15;

                // Cache bounds metadata for dynamic distance culling and chunking LOD
                node.userData.worldRadius = radius;
                node.userData.isLargeTerrain = radius > 80;
                node.userData.isMediumStructure = radius > 20 && radius <= 80;
                node.userData.isSmallProp = radius <= 20;

                if (node.material) {
                  node.material.flatShading = false;
                  node.material.roughness = 0.88;
                  node.material.metalness = 0.04;
                  if (node.material.map) {
                    node.material.map.anisotropy = 16;
                    node.material.map.wrapS = THREE.RepeatWrapping;
                    node.material.map.wrapT = THREE.RepeatWrapping;
                    node.material.map.minFilter = THREE.LinearMipmapLinearFilter;
                    node.material.map.magFilter = THREE.LinearFilter;
                    node.material.map.needsUpdate = true;
                  }
                  if (node.material.normalMap) {
                    node.material.normalMap.anisotropy = 16;
                    node.material.normalMap.wrapS = THREE.RepeatWrapping;
                    node.material.normalMap.wrapT = THREE.RepeatWrapping;
                    node.material.normalScale.set(0.65, 0.65);
                    node.material.normalMap.needsUpdate = true;
                  }
                }
              }
            });
            mapGroup.add(model);

            // Add seamless underwater seabed skirt extending into endless ocean for all water maps
            if (activeMap.seaLevel !== undefined) {
              const boundsR = activeMap.playableBounds?.radius || 3200;
              // Start inner skirt well within the terrain boundary to ensure overlap with ZERO gap
              const innerR = boundsR * 0.88;
              const outerR = boundsR * 2.5;
              const skirtGeo = new THREE.RingGeometry(innerR, outerR, 64, 8);
              skirtGeo.rotateX(-Math.PI * 0.5);
              const skirtPos = skirtGeo.attributes.position;
              const seaLvl = activeMap.seaLevel !== undefined ? activeMap.seaLevel : 0.0;
              for (let i = 0; i < skirtPos.count; i++) {
                const r = Math.hypot(skirtPos.getX(i), skirtPos.getZ(i));
                const t = Math.max(0.0, Math.min(1.0, (r - innerR) / (outerR - innerR)));
                // Inner rim sits at seaLevel - 15m (submerged under terrain seabed), sloping down to seaLevel - 80m
                skirtPos.setY(i, (seaLvl - 15.0) - t * 65.0);
              }
              skirtGeo.computeVertexNormals();

              const skirtMat = new THREE.MeshStandardMaterial({
                color: 0x05121b,
                roughness: 0.96,
                metalness: 0.04
              });
              const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
              skirtMesh.receiveShadow = true;
              mapGroup.add(skirtMesh);
            }

            this.scene.add(mapGroup);
            this.mapGroups[mapId] = mapGroup;
          } catch (e) {
            console.error(`[GameRenderer] Failed to load map GLB (${glbUrl}):`, e);
          }
        }

        if (this.mapGroups[mapId]) {
          this.mapGroups[mapId].visible = true;
          this.activeTerrainObject = this.mapGroups[mapId];
          if (this.terrainMesh) this.terrainMesh.visible = false;
        }
      }

      this.camera.far = 16000;
      this.camera.updateProjectionMatrix();
      if (this.scene.fog) {
        this.scene.fog.density = 0.00012;
      }
      if (this.sea && this.sea.setMap) {
        this.sea.setMap(activeMap);
      }
    } else {
      if (this.terrainMesh) this.terrainMesh.visible = true;
      if (this.propsGroup) this.propsGroup.visible = true;
      this.activeTerrainObject = this.terrainMesh;
      this.camera.far = 3000;
      this.camera.updateProjectionMatrix();
      if (this.scene.fog) {
        this.scene.fog.density = 0.0042;
      }
      if (this.sea && this.sea.setMap) {
        this.sea.setMap(activeMap);
      }
    }

    if (this.altitudeCues && this.altitudeCues.buildCloudDecks) {
      this.altitudeCues.buildCloudDecks(mapId);
    }
    this.setEnvironment(this.currentTimeOfDay || 'noon', this.currentWeather || 'clear');

    const loadTimeMs = (performance.now() - tStart).toFixed(1);
    this.lastMapStats = {
      mapId,
      name: activeMap.name || mapId,
      loadTimeMs: parseFloat(loadTimeMs),
      assetSize: activeMap.assetSize || '0.00 MB'
    };
    console.log(`[MapLoader] Map: "${activeMap.name || mapId}" (${mapId}) | Load Time: ${loadTimeMs}ms | Asset Footprint: ${activeMap.assetSize || '0.00 MB'}`);
  }

  /**
   * High-precision three-mesh-bvh downward raycast query against active terrain
   */
  getBvhTerrainHeight(x, z) {
    if (!this.bvhRaycaster) {
      this.bvhRaycaster = new THREE.Raycaster();
      this.bvhRaycaster.firstHitOnly = true;
    }
    this.bvhRaycaster.set(new THREE.Vector3(x, 400, z), new THREE.Vector3(0, -1, 0));
    if (this.desertMapGroup) {
      const hits = this.bvhRaycaster.intersectObject(this.desertMapGroup, true);
      if (hits.length > 0) {
        return hits[0].point.y;
      }
    }
    return getTerrainHeight(x, z);
  }

  resetMatch() {
    // 1. Remove & recycle projectile meshes
    if (this.projectileMeshes) {
      for (const [id, pMesh] of this.projectileMeshes.entries()) {
        if (pMesh.parent) pMesh.parent.remove(pMesh);
        if (this.effectsManager && this.effectsManager.recycleProjectileMesh) {
          this.effectsManager.recycleProjectileMesh(pMesh);
        }
      }
      this.projectileMeshes.clear();
    }

    // 2. Clear unit meshes
    if (this.unitMeshes) {
      for (const [id, mesh] of this.unitMeshes.entries()) {
        if (mesh.parent) mesh.parent.remove(mesh);
        mesh.userData.isDisposed = true;
      }
      this.unitMeshes.clear();
    }

    // 3. Clear explosions
    if (this.explosions) {
      for (const exp of this.explosions) {
        if (exp.mesh && exp.mesh.parent) exp.mesh.parent.remove(exp.mesh);
        if (exp.light && exp.light.parent) exp.light.parent.remove(exp.light);
      }
      this.explosions = [];
    }

    // 4. Clear particles, dust, flares, craters, damage puffs, floating numbers
    if (this.dustParticles) {
      for (const d of this.dustParticles) {
        if (d.mesh && d.mesh.parent) d.mesh.parent.remove(d.mesh);
      }
      this.dustParticles = [];
    }
    if (this.flareMeshes) {
      for (const [id, fMesh] of this.flareMeshes.entries()) {
        if (fMesh.parent) fMesh.parent.remove(fMesh);
      }
      this.flareMeshes.clear();
    }
    if (this.craterDecals) {
      for (const c of this.craterDecals) {
        if (c.parent) c.parent.remove(c);
      }
      this.craterDecals = [];
    }
    if (this.wreckMeshes) {
      for (const [id, wMesh] of this.wreckMeshes.entries()) {
        if (wMesh.parent) wMesh.parent.remove(wMesh);
      }
      this.wreckMeshes.clear();
    }
    if (this.smokeScreenMeshes) {
      for (const [id, sMesh] of this.smokeScreenMeshes.entries()) {
        if (sMesh.parent) sMesh.parent.remove(sMesh);
      }
      this.smokeScreenMeshes.clear();
    }
    if (this.damagePuffs) {
      for (const p of this.damagePuffs) {
        if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
      }
      this.damagePuffs = [];
    }
    if (this.floatingNumbers) {
      for (const fn of this.floatingNumbers) {
        if (fn.sprite && fn.sprite.parent) fn.sprite.parent.remove(fn.sprite);
      }
      this.floatingNumbers = [];
    }

    // 5. Reset camera
    if (this.chaseCamera && typeof this.chaseCamera.reset === 'function') {
      this.chaseCamera.reset();
    }
  }

  setEffectsQuality(level) {
    this.effectsQuality = level;
    this.setQuality(level);
  }

  setQuality(level) {
    if (level === 'auto') {
      this.isAutoQuality = true;
      this.targetFps = 60;
      this.quality = 'auto';
      level = 'high'; // Default auto starting point
    } else {
      this.isAutoQuality = false;
      this.quality = level;
    }

    this.effectsQuality = level;
    try {
      localStorage.setItem('iron_horizon_gfx', this.quality);
    } catch (e) {}

    if (this.explosionSystem) this.explosionSystem.setQuality(level);
    if (this.sea) this.sea.setQuality(level);
    if (this.altitudeCues) this.altitudeCues.setQuality(level);
    if (this.weatherSystem) this.weatherSystem.setQuality(level);

    if (level === 'battery') {
      // BATTERY-SAVER: Strictly caps loop at 30 FPS, disables shadows and postprocessing, reduces DPR to 0.85
      this.targetFps = 30;
      this.usePostprocessing = false;
      this.speedBlurAllowed = false;
      this.basePixelRatio = 0.85;
      this.renderer.setPixelRatio(0.85 * this.drsScale);
      this.renderer.shadowMap.enabled = false;
      if (this.sunLight) this.sunLight.castShadow = false;
      if (this.propsGroup) this.propsGroup.visible = false;
      if (this.terrainMesh && this.terrainMesh.material && this.terrainMesh.material.normalScale) {
        this.terrainMesh.material.normalScale.set(0, 0);
      }
    } else if (level === 'low') {
      // LOW: Disable expensive shadow maps, postprocessing bloom, instanced props, clouds, rain particles, and normal relief
      this.targetFps = 60;
      this.usePostprocessing = false;
      this.speedBlurAllowed = false;
      this.basePixelRatio = 0.85;
      this.renderer.setPixelRatio(0.85 * this.drsScale);
      this.renderer.shadowMap.enabled = false;
      if (this.sunLight) this.sunLight.castShadow = false;
      if (this.propsGroup) this.propsGroup.visible = false;
      if (this.terrainMesh && this.terrainMesh.material && this.terrainMesh.material.normalScale) {
        this.terrainMesh.material.normalScale.set(0, 0);
      }
    } else if (level === 'medium') {
      // MEDIUM: 1024 PCF shadows, subtle bloom pass, visible props and clouds, reduced rain streaks
      this.targetFps = 60;
      this.usePostprocessing = Boolean(this.composer);
      this.speedBlurAllowed = true;
      if (this.bloomPass) this.bloomPass.strength = 0.16;
      this.basePixelRatio = 1.0;
      this.renderer.setPixelRatio(1.0 * this.drsScale);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 1024;
        this.sunLight.shadow.mapSize.height = 1024;
      }
      if (this.propsGroup) this.propsGroup.visible = true;
      if (this.terrainMesh && this.terrainMesh.material && this.terrainMesh.material.normalScale) {
        this.terrainMesh.material.normalScale.set(0.5, 0.5);
      }
    } else {
      // HIGH: Full PCFSoftShadowMap (1536 max), multi-pass bloom, props, capped 1.5 DPR max
      this.targetFps = 60;
      this.usePostprocessing = Boolean(this.composer);
      if (this.bloomPass) this.bloomPass.strength = 0.22;
      this.basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      this.renderer.setPixelRatio(this.basePixelRatio * this.drsScale);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 1536;
        this.sunLight.shadow.mapSize.height = 1536;
      }
      if (this.propsGroup) this.propsGroup.visible = true;
      if (this.terrainMesh && this.terrainMesh.material && this.terrainMesh.material.normalScale) {
        this.terrainMesh.material.normalScale.set(0.85, 0.85);
      }
    }

    if (this.composer) {
      this.composer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  /**
   * Stage 7E - Unified Atmospheric Environment & Weather System
   * Controls Time of Day (dawn, noon, dusk, night) and Weather (clear, overcast, light_fog, rain, storm).
   */
  setEnvironment(timeOfDayKey = 'noon', weatherKey = 'clear') {
    // Normalize aliases (e.g. 'light_fog' -> 'fog')
    const normalizedWeather = (weatherKey === 'light_fog') ? 'fog' : (weatherKey || 'clear');
    const normalizedTod = timeOfDayKey || 'noon';

    this.currentTimeOfDay = normalizedTod;
    this.currentWeather = normalizedWeather;

    const tod = (mapsConfig.timeOfDayPresets && mapsConfig.timeOfDayPresets[normalizedTod]) ||
                TIME_OF_DAY_PRESETS[normalizedTod] ||
                TIME_OF_DAY_PRESETS.noon;

    const weather = (mapsConfig.weatherPresets && mapsConfig.weatherPresets[normalizedWeather]) ||
                    WEATHER_PRESETS[normalizedWeather] ||
                    WEATHER_PRESETS.clear;

    // 0. Update Ambient Base Light
    if (this.ambientLight) {
      const ambHex = tod.ambientColor ? parseInt(tod.ambientColor) : 0x809cb8;
      this.ambientLight.color.setHex(ambHex);
      const ambIntensity = (tod.ambientIntensity !== undefined ? tod.ambientIntensity : 0.45) *
                           (weather.hemiIntensityMult || weather.sunIntensityMult || 1.0);
      this.ambientLight.intensity = ambIntensity;
    }

    // 0b. Procedural IBL Environment Map (for PBR metallic reflection on B-52, tanks, ships)
    if (this.envMapManager) {
      this.scene.environment = this.envMapManager.getEnvMap(normalizedTod, normalizedWeather, tod, weather);
    }

    // 1. Sun light & soft directional shadows
    if (!this.sunOffset) this.sunOffset = new THREE.Vector3();
    this.sunOffset.set(tod.sunOffset.x, tod.sunOffset.y, tod.sunOffset.z);

    const baseIntensity = tod.sunIntensity * weather.sunIntensityMult;
    if (this.sunLight) {
      this.sunLight.color.setHex(parseInt(tod.sunColor));
      this.sunLight.intensity = baseIntensity;
      this.sunLight.position.copy(this.sunOffset);
    }

    // 2. Hemisphere ambient fill light
    if (this.hemiLight) {
      this.hemiLight.color.setHex(parseInt(tod.hemiSkyColor));
      this.hemiLight.groundColor.setHex(parseInt(tod.hemiGroundColor));
      this.hemiLight.intensity = tod.hemiIntensity * Math.max(0.35, (weather.hemiIntensityMult || weather.sunIntensityMult || 1.0));
    }

    // 3. ACES Filmic Tone Mapping Exposure
    this.renderer.toneMappingExposure = tod.exposure;

    // 4. Exponential Height Fog
    if (this.scene.fog) {
      const fogHex = (weather.fogColorHex !== undefined) ? weather.fogColorHex : parseInt(tod.fogColor);
      this.scene.fog.color.setHex(fogHex);
      const isSmallMap = (this.currentMapId === 'procedural_island');
      let targetDensity = weather.fogDensityBase;
      if (normalizedWeather === 'clear') {
        // Crystal clear: mountain ranges and horizon 15km away are sharp and crisp (no milky blanket)
        targetDensity = isSmallMap ? 0.00005 : 0.00002;
      } else if (normalizedWeather === 'partly_cloudy') {
        targetDensity = isSmallMap ? 0.00015 : 0.00007;
      } else if (isSmallMap) {
        targetDensity *= 2.2;
      }
      this.scene.fog.density = targetDensity;
    }

    // 5. Preetham Sky Model, Sun Disk Glare, and Night Stars
    if (this.skyObject) {
      if (this.skyObject.applyAtmosphere) {
        this.skyObject.applyAtmosphere(tod, weather);
      } else if (this.skyObject.applyTimeOfDay) {
        this.skyObject.applyTimeOfDay(tod);
      }
      const skySunPos = (normalizedTod === 'night')
        ? new THREE.Vector3(this.sunOffset.x, -Math.abs(this.sunOffset.y) * 0.35, this.sunOffset.z)
        : this.sunOffset;
      if (this.skyObject.updateSun) this.skyObject.updateSun(skySunPos);
    }

    // 6. Water Shader, Wave Multiplier, Shoreline & Fresnel Reflections
    if (this.sea) {
      if (this.sea.setSunDirection) this.sea.setSunDirection(this.sunOffset, this.sunLight.color);
      if (this.sea.setSkyColor) this.sea.setSkyColor(this.hemiLight.color);
      if (this.sea.setWeather) this.sea.setWeather(weather);
    }

    // 7. Core Terrain Simulation Wave Synchronization
    setTerrainWeather(weather);

    // 8. Layered Clouds & Wind Drift
    if (this.altitudeCues) {
      this.altitudeCues.setWeather(weather);
    }

    // 9. Weather FX System (Rain particles, Thunder/Lightning, Audio)
    if (this.weatherSystem) {
      this.weatherSystem.setWeather(normalizedWeather, weather);
      this.weatherSystem.setBaseAtmosphere(baseIntensity, this.scene.fog.color);
    }

    // 10. Wet Surface Darkening on Terrain & Beach
    this._applyTerrainWetDarkening(weather.wetDarkening);
  }

  _applyTerrainWetDarkening(wetFactor = 1.0) {
    if (this.terrainMesh && this.terrainMesh.material) {
      if (!this.terrainMesh.userData.origColor) {
        this.terrainMesh.userData.origColor = this.terrainMesh.material.color.clone();
      }
      this.terrainMesh.material.color.copy(this.terrainMesh.userData.origColor).multiplyScalar(wetFactor);
      this.terrainMesh.material.roughness = Math.max(0.4, 0.85 * wetFactor);
    }

    if (this.desertMapGroup) {
      this.desertMapGroup.traverse((node) => {
        if (node.isMesh && node.material) {
          if (!node.userData.origColor) {
            node.userData.origColor = node.material.color ? node.material.color.clone() : new THREE.Color(0xffffff);
          }
          if (node.material.color) {
            node.material.color.copy(node.userData.origColor).multiplyScalar(wetFactor);
          }
          node.material.roughness = Math.max(0.35, 0.88 * wetFactor);
        }
      });
    }
  }

  setAtmosphereMode(mode = 'day') {
    this.atmosphereMode = mode;
    if (mode === 'dusk') {
      this.setEnvironment('dusk', 'clear');
    } else if (mode === 'dawn') {
      this.setEnvironment('dawn', 'clear');
    } else if (mode === 'night') {
      this.setEnvironment('night', 'clear');
    } else {
      this.setEnvironment('noon', 'clear');
    }
  }

  _initSharedResources() {
    this._sharedGeos = {
      sphereFlash: new THREE.SphereGeometry(0.65, 8, 8),
      samHeavyFuselage: new THREE.CylinderGeometry(0.22, 0.22, 3.8, 8).rotateX(Math.PI * 0.5),
      samMediumFuselage: new THREE.CylinderGeometry(0.16, 0.16, 2.9, 8).rotateX(Math.PI * 0.5),
      samHeavyNose: new THREE.ConeGeometry(0.22, 0.85, 8).rotateX(Math.PI * 0.5),
      samMediumNose: new THREE.ConeGeometry(0.16, 0.65, 8).rotateX(Math.PI * 0.5),
      finHeavyX: new THREE.BoxGeometry(0.55, 0.02, 0.38),
      finHeavyY: new THREE.BoxGeometry(0.02, 0.55, 0.38),
      finMedX: new THREE.BoxGeometry(0.42, 0.02, 0.38),
      finMedY: new THREE.BoxGeometry(0.02, 0.42, 0.38),
      flameHeavy: new THREE.ConeGeometry(0.22 * 1.25, 1.4, 8).rotateX(-Math.PI * 0.5),
      flameInnerHeavy: new THREE.ConeGeometry(0.22 * 0.65, 0.8, 6).rotateX(-Math.PI * 0.5),
      flameMedium: new THREE.ConeGeometry(0.16 * 1.25, 1.0, 8).rotateX(-Math.PI * 0.5),
      flameInnerMedium: new THREE.ConeGeometry(0.16 * 0.65, 0.6, 6).rotateX(-Math.PI * 0.5),
      missileCore: new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8).rotateX(Math.PI * 0.5),
      missileFlame: new THREE.ConeGeometry(0.16, 0.6, 6).rotateX(-Math.PI * 0.5),
      bombCore: new THREE.SphereGeometry(0.4, 8, 8).scale(1.0, 1.0, 1.8),
      rocketCore: new THREE.CylinderGeometry(0.09, 0.09, 1.8, 6).rotateX(Math.PI * 0.5),
      bulletTracer: new THREE.CylinderGeometry(0.08, 0.08, 2.0, 6).rotateX(Math.PI * 0.5),
      shellTank: new THREE.CylinderGeometry(0.16, 0.16, 2.6, 8).rotateX(Math.PI * 0.5),
      shellNaval: new THREE.CylinderGeometry(0.22, 0.22, 2.6, 8).rotateX(Math.PI * 0.5),
      flareCore: new THREE.SphereGeometry(0.25, 8, 8),
      flareHalo: new THREE.SphereGeometry(0.65, 8, 8),
      explosionCore: new THREE.SphereGeometry(1.4, 10, 10),
      explosionDebris: new THREE.BoxGeometry(0.3, 0.3, 0.3),
      dustGeo: new THREE.SphereGeometry(0.35, 6, 6),
      smokePuffGeo: new THREE.SphereGeometry(0.4, 6, 6),
      firePuffGeo: new THREE.SphereGeometry(0.35, 6, 6),
      damagePuffWreck: new THREE.SphereGeometry(0.5, 6, 6)
    };

    this._sharedMats = {
      flashMat: new THREE.MeshBasicMaterial({ color: 0xffea00, transparent: true, opacity: 0.95 }),
      samHeavyMat: new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.35, metalness: 0.25 }),
      samMediumMat: new THREE.MeshStandardMaterial({ color: 0xdde3ea, roughness: 0.35, metalness: 0.25 }),
      samNoseMat: new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.2, metalness: 0.8 }),
      finMat: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 }),
      flameOrangeMat: new THREE.MeshBasicMaterial({ color: 0xff6600 }),
      flameWhiteMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      flameMissileMat: new THREE.MeshBasicMaterial({ color: 0xff5500 }),
      missileMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      bombMat: new THREE.MeshBasicMaterial({ color: 0x3e4a2d }),
      rocketMat: new THREE.MeshBasicMaterial({ color: 0xffa000 }),
      bulletMat: new THREE.MeshBasicMaterial({ color: 0xfff066 }),
      shellTankMat: new THREE.MeshBasicMaterial({ color: 0xff5722 }),
      shellNavalMat: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
      flareCoreMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      flareHaloMat: new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0.8, depthWrite: false }),
      explosionCoreMat: new THREE.MeshBasicMaterial({ color: 0xff6d00, transparent: true, opacity: 0.95 }),
      explosionDebrisMat: new THREE.MeshBasicMaterial({ color: 0x424242 }),
      dustMat: new THREE.MeshBasicMaterial({ color: 0xbaa47f, transparent: true, opacity: 0.45, depthWrite: false }),
      smokeMat: new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.7, depthWrite: false }),
      fireMat: new THREE.MeshBasicMaterial({ color: 0xff4500, transparent: true, opacity: 0.9 }),
      wreckSmokeMat: new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.75, depthWrite: false })
    };

    this._meshPools = {
      flash: [],
      bullet: [],
      shell: [],
      shellNaval: [],
      missile: [],
      sam_heavy: [],
      sam_medium: [],
      bomb: [],
      rocket: [],
      flare: [],
      explosion: [],
      dust: [],
      damagePuff: []
    };
  }

  _registerExplosion(exp) {
    if (!this.explosions) this.explosions = [];
    if (this.explosions.length >= 35) {
      const oldest = this.explosions.shift();
      if (oldest && oldest.group) {
        this.explosionGroup.remove(oldest.group);
        this._recycleExplosion(oldest);
      }
    }
    this.explosionGroup.add(exp.group);
    this.explosions.push(exp);
  }

  _recycleExplosion(exp) {
    if (!exp) return;
    exp.group.visible = false;
    if (exp.isFlash) {
      if (this._meshPools.flash.length < 30) this._meshPools.flash.push(exp.coreMesh);
    } else {
      if (this._meshPools.explosion.length < 35) this._meshPools.explosion.push(exp);
    }
  }

  spawnMuzzleFlash(x, y, z, dirX = 0, dirY = 0, dirZ = 1) {
    if (this.effectsQuality === 'low') return;
    let flashMesh = this._meshPools.flash.pop();
    if (!flashMesh) {
      flashMesh = new THREE.Mesh(this._sharedGeos.sphereFlash, this._sharedMats.flashMat.clone());
    }
    flashMesh.visible = true;
    flashMesh.scale.set(1, 1, 1);
    flashMesh.material.opacity = 0.95;
    flashMesh.position.set(x + dirX * 0.9, y + dirY * 0.9, z + dirZ * 0.9);
    this._registerExplosion({
      group: flashMesh,
      coreMesh: flashMesh,
      isFlash: true,
      particles: [],
      life: 0,
      maxLife: 0.08
    });
  }

  _getProjPoolKey(proj) {
    if (proj.isSam || proj.vfxKey === 'vfx_sam_heavy' || proj.sourceType === 'sam_long') return 'sam_heavy';
    if (proj.vfxKey === 'vfx_sam_medium' || proj.sourceType === 'sam_medium') return 'sam_medium';
    const type = proj.projectileType || (proj.sourceType === 'fighter' ? 'bullet' : proj.sourceType === 'tank' ? 'shell' : 'missile');
    if (type === 'shell' && (proj.sourceType === 'ship' || (proj.damage && proj.damage > 40))) return 'shellNaval';
    return type;
  }

  _instantiateProjectileMesh(key, proj) {
    const group = new THREE.Group();
    const isLow = (this.effectsQuality === 'low');

    if (key === 'sam_heavy' || key === 'sam_medium') {
      const isHeavy = (key === 'sam_heavy');
      const length = isHeavy ? 3.8 : 2.9;

      const coreMesh = new THREE.Mesh(
        isHeavy ? this._sharedGeos.samHeavyFuselage : this._sharedGeos.samMediumFuselage,
        isHeavy ? this._sharedMats.samHeavyMat : this._sharedMats.samMediumMat
      );
      group.add(coreMesh);

      const noseMesh = new THREE.Mesh(
        isHeavy ? this._sharedGeos.samHeavyNose : this._sharedGeos.samMediumNose,
        this._sharedMats.samNoseMat
      );
      noseMesh.position.set(0, 0, length * 0.5 + (isHeavy ? 0.42 : 0.32));
      group.add(noseMesh);

      const f1 = new THREE.Mesh(isHeavy ? this._sharedGeos.finHeavyX : this._sharedGeos.finMedX, this._sharedMats.finMat);
      f1.position.set(0, 0, -length * 0.38);
      group.add(f1);

      const f2 = new THREE.Mesh(isHeavy ? this._sharedGeos.finHeavyY : this._sharedGeos.finMedY, this._sharedMats.finMat);
      f2.position.set(0, 0, -length * 0.38);
      group.add(f2);

      const flameMesh = new THREE.Mesh(isHeavy ? this._sharedGeos.flameHeavy : this._sharedGeos.flameMedium, this._sharedMats.flameOrangeMat);
      flameMesh.position.set(0, 0, -length * 0.5 - (isHeavy ? 0.7 : 0.5));
      group.add(flameMesh);

      const innerFlameMesh = new THREE.Mesh(isHeavy ? this._sharedGeos.flameInnerHeavy : this._sharedGeos.flameInnerMedium, this._sharedMats.flameWhiteMat);
      innerFlameMesh.position.set(0, 0, -length * 0.5 - (isHeavy ? 0.4 : 0.3));
      group.add(innerFlameMesh);
    } else if (key === 'missile') {
      const coreMesh = new THREE.Mesh(this._sharedGeos.missileCore, this._sharedMats.missileMat);
      group.add(coreMesh);
      const flameMesh = new THREE.Mesh(this._sharedGeos.missileFlame, this._sharedMats.flameMissileMat);
      flameMesh.position.set(0, 0, -1.2);
      group.add(flameMesh);
    } else if (key === 'bomb') {
      const coreMesh = new THREE.Mesh(this._sharedGeos.bombCore, this._sharedMats.bombMat);
      group.add(coreMesh);
    } else if (key === 'rocket') {
      const coreMesh = new THREE.Mesh(this._sharedGeos.rocketCore, this._sharedMats.rocketMat);
      group.add(coreMesh);
    } else if (key === 'bullet') {
      const coreMesh = new THREE.Mesh(this._sharedGeos.bulletTracer, this._sharedMats.bulletMat);
      group.add(coreMesh);
    } else if (key === 'shellNaval') {
      const coreMesh = new THREE.Mesh(this._sharedGeos.shellNaval, this._sharedMats.shellNavalMat);
      group.add(coreMesh);
    } else {
      const coreMesh = new THREE.Mesh(this._sharedGeos.shellTank, this._sharedMats.shellTankMat);
      group.add(coreMesh);
    }

    return group;
  }

  _createProjectileMesh(proj) {
    const key = this._getProjPoolKey(proj);
    const pool = this._meshPools[key];
    if (pool && pool.length > 0) {
      const mesh = pool.pop();
      mesh.visible = true;
      mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
      mesh.userData.poolKey = key;
      return mesh;
    }
    const group = this._instantiateProjectileMesh(key, proj);
    group.userData.poolKey = key;
    group.position.set(proj.position.x, proj.position.y, proj.position.z);
    return group;
  }

  _recycleProjectileMesh(mesh) {
    if (!mesh) return;
    mesh.visible = false;
    const key = mesh.userData.poolKey || 'bullet';
    if (!this._meshPools[key]) this._meshPools[key] = [];
    if (this._meshPools[key].length < 60) {
      this._meshPools[key].push(mesh);
    }
  }

  _createFlareMesh(flare) {
    const group = new THREE.Group();
    const coreMesh = new THREE.Mesh(this._sharedGeos.flareCore, this._sharedMats.flareCoreMat);
    group.add(coreMesh);
    const haloMesh = new THREE.Mesh(this._sharedGeos.flareHalo, this._sharedMats.flareHaloMat);
    group.add(haloMesh);
    group.position.set(flare.position.x, flare.position.y, flare.position.z);
    return group;
  }

  _instantiateExplosionMesh() {
    const group = new THREE.Group();
    const coreMat = this._sharedMats.explosionCoreMat.clone();
    const coreMesh = new THREE.Mesh(this._sharedGeos.explosionCore, coreMat);
    group.add(coreMesh);

    const particles = [];
    const particleCount = 12;
    for (let i = 0; i < particleCount; i++) {
      const p = new THREE.Mesh(this._sharedGeos.explosionDebris, this._sharedMats.explosionDebrisMat);
      p.userData = { vx: 0, vy: 0, vz: 0 };
      group.add(p);
      particles.push(p);
    }

    return {
      group,
      coreMesh,
      particles,
      life: 0,
      maxLife: 0.85
    };
  }

  spawnExplosion(x, y, z, unitType = 'tank', surface = 'land') {
    if (this.explosionSystem) {
      this.explosionSystem.triggerExplosion({
        x, y, z,
        type: 'vehicle_death',
        surface
      });
      this.explosionSystem.triggerWreckFire({
        x, y, z,
        vehicleType: unitType,
        surface
      });
      return;
    }
    let expObj = this._meshPools.explosion.pop();
    if (!expObj) {
      expObj = this._instantiateExplosionMesh();
    }
    expObj.group.visible = true;
    expObj.group.position.set(x, y, z);
    expObj.coreMesh.scale.set(1, 1, 1);
    expObj.coreMesh.material.opacity = 0.95;
    expObj.life = 0;
    expObj.maxLife = 0.85;

    for (const p of expObj.particles) {
      p.position.set(0, 0, 0);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      const speed = 4 + Math.random() * 8;
      p.userData.vx = Math.cos(theta) * Math.cos(phi) * speed;
      p.userData.vy = (Math.sin(phi) + 1.2) * speed * 0.8;
      p.userData.vz = Math.sin(theta) * Math.cos(phi) * speed;
    }

    this._registerExplosion(expObj);
  }

  async prewarmEffects(gameState) {
    console.log('[GameRenderer] Pre-warming shaders and effect pools...');
    const testTypes = ['bullet', 'shell', 'missile', 'sam_heavy', 'sam_medium', 'bomb', 'rocket'];
    const tempMeshes = [];
    for (const t of testTypes) {
      const p = this._createProjectileMesh({
        position: { x: 0, y: 10, z: 0 },
        projectileType: t,
        sourceType: t.startsWith('sam') ? t : 'fighter'
      });
      tempMeshes.push(p);
      this.projectileGroup.add(p);
    }

    this.spawnMuzzleFlash(0, 10, 0);
    this.spawnExplosion(0, 10, 0, 'fighter');
    this._spawnSingleDamagePuff(0, 10, 0, 'smoke');
    this._spawnSingleDamagePuff(0, 10, 0, 'fire');

    try {
      if (this.renderer.compileAsync) {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch (e) {
      console.warn('[GameRenderer] Pre-warm compile warning:', e);
    }

    for (const p of tempMeshes) {
      this.projectileGroup.remove(p);
      this._recycleProjectileMesh(p);
    }

    console.log('[GameRenderer] Pre-warm complete.');
  }

  spawnImpactEffect(x, y, z, surfaceType = 'land', hitDetails = null) {
    if (this.explosionSystem) {
      const vfxKey = hitDetails ? (hitDetails.vfxKey || hitDetails.projectileType || 'shell') : 'shell';
      const isBomb = Boolean(hitDetails && (hitDetails.isBomb || (hitDetails.blastRadius && hitDetails.blastRadius >= 6.0)));
      this.explosionSystem.triggerExplosion({
        x, y, z,
        type: vfxKey,
        surface: surfaceType,
        isBomb,
        blastRadius: hitDetails ? (hitDetails.blastRadius || 0) : 0,
        warheadWeight: hitDetails ? (hitDetails.warheadWeight || 0) : 0,
        weaponId: hitDetails ? hitDetails.weaponId : null,
        hitUnitId: hitDetails ? hitDetails.hitUnitId : null
      });
      return;
    }
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const isSea = surfaceType === 'sea';
    const isDetonation = hitDetails && hitDetails.hasDetonated;
    const isBomb = Boolean(hitDetails && (hitDetails.isBomb || (hitDetails.blastRadius && hitDetails.blastRadius >= 6.0)));

    if (isSea) {
      // Naval Water Splash (tall upward spray + surface foam ring)
      const splashMat = new THREE.MeshBasicMaterial({
        color: 0xe0f7fa,
        transparent: true,
        opacity: 0.92
      });
      const foamMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });

      const particleCount = isBomb ? 48 : 20;
      const particles = [];
      const sprayGeo = new THREE.BoxGeometry(isBomb ? 0.6 : 0.35, isBomb ? 1.4 : 0.75, isBomb ? 0.6 : 0.35);

      for (let i = 0; i < particleCount; i++) {
        const p = new THREE.Mesh(sprayGeo, splashMat);
        const theta = Math.random() * Math.PI * 2;
        const radialSpeed = (isBomb ? 2.5 : 1.0) + Math.random() * (isBomb ? 5.5 : 2.8);
        p.userData = {
          vx: Math.cos(theta) * radialSpeed,
          vy: (isBomb ? 12.0 : 6.0) + Math.random() * (isBomb ? 14.0 : 7.5), // tall geyser
          vz: Math.sin(theta) * radialSpeed
        };
        group.add(p);
        particles.push(p);
      }

      // Foam ring at sea level
      const foamRadius = isBomb ? 3.6 : 1.2;
      const foamGeo = new THREE.RingGeometry(foamRadius * 0.3, foamRadius, 20);
      foamGeo.rotateX(-Math.PI * 0.5);
      const foamRing = new THREE.Mesh(foamGeo, foamMat);
      foamRing.position.y = 0.05;
      group.add(foamRing);

      this._registerExplosion({
        group,
        coreMesh: foamRing,
        particles,
        life: 0,
        maxLife: isBomb ? 1.6 : 1.1
      });
      return;
    }

    // Land dust or bomb crater explosion
    if (isBomb) {
      // Spawn persistent charred crater decal on terrain
      const craterRadius = hitDetails.blastRadius ? Math.min(6.5, hitDetails.blastRadius * 0.35) : 3.0;
      const craterGeo = new THREE.CircleGeometry(craterRadius, 16);
      craterGeo.rotateX(-Math.PI * 0.5);
      const craterMat = new THREE.MeshBasicMaterial({
        color: 0x14100c,
        transparent: true,
        opacity: 0.82,
        depthWrite: false
      });
      const craterMesh = new THREE.Mesh(craterGeo, craterMat);
      craterMesh.position.set(x, y + 0.04, z);
      this.craterGroup.add(craterMesh);
      this.craterDecals.push({
        mesh: craterMesh,
        life: 0,
        maxLife: 25.0
      });
    }

    const dustMat = new THREE.MeshBasicMaterial({
      color: (isDetonation || isBomb) ? 0xff4500 : 0x6d4c41,
      transparent: true,
      opacity: 0.9
    });

    const particleCount = isBomb ? 42 : (isDetonation ? 28 : 14);
    const particles = [];
    const geo = new THREE.BoxGeometry(isBomb ? 0.7 : 0.4, isBomb ? 0.7 : 0.4, isBomb ? 0.7 : 0.4);

    for (let i = 0; i < particleCount; i++) {
      const p = new THREE.Mesh(geo, dustMat);
      const theta = Math.random() * Math.PI * 2;
      const speed = (isBomb ? 4.0 : 2.0) + Math.random() * (isBomb ? 8.0 : 5.0);
      p.userData = {
        vx: Math.cos(theta) * speed,
        vy: (isBomb ? 5.0 : 2.5) + Math.random() * (isBomb ? 8.0 : 4.5),
        vz: Math.sin(theta) * speed
      };
      group.add(p);
      particles.push(p);
    }

    this._registerExplosion({
      group,
      coreMesh: null,
      particles,
      life: 0,
      maxLife: isBomb ? 1.8 : (isDetonation ? 1.4 : 0.75)
    });
  }

  _spawnTankTrackDust(unit) {
    if (!this.dustGroup) return;
    const speed = Math.abs(unit.speed || 0);
    if (speed < 0.6) return;

    // Track rear positions in world space
    const heading = unit.heading || 0;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);

    const offsets = [
      { lx: -0.85, lz: -1.35 },
      { lx: 0.85, lz: -1.35 }
    ];

    for (const off of offsets) {
      if (Math.random() > 0.40) continue; // Rate control

      const wx = unit.position.x + (off.lx * cosH + off.lz * sinH);
      const wz = unit.position.z + (-off.lx * sinH + off.lz * cosH);
      const wy = unit.position.y + 0.15;

      let p = this._meshPools.dust.pop();
      if (!p) {
        p = new THREE.Mesh(this._sharedGeos.dustGeo, this._sharedMats.dustMat.clone());
      }
      p.visible = true;
      p.scale.set(1, 1, 1);
      p.material.opacity = 0.42;
      p.position.set(wx, wy, wz);

      p.userData = {
        vx: (Math.random() - 0.5) * 0.4 - sinH * 0.4,
        vy: 0.4 + Math.random() * 0.6,
        vz: (Math.random() - 0.5) * 0.4 - cosH * 0.4,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
        growth: 1.8 + Math.random() * 1.2
      };
      if (this.dustParticles.length >= 60) {
        const oldest = this.dustParticles.shift();
        if (oldest) {
          this.dustGroup.remove(oldest);
          this._recycleDust(oldest);
        }
      }
      this.dustGroup.add(p);
      this.dustParticles.push(p);
    }
  }

  _recycleDust(p) {
    if (!p) return;
    p.visible = false;
    if (this._meshPools.dust.length < 60) {
      this._meshPools.dust.push(p);
    }
  }

  _updateTrackDust(dt) {
    if (!this.dustParticles) return;
    for (let i = this.dustParticles.length - 1; i >= 0; i--) {
      const p = this.dustParticles[i];
      const d = p.userData;
      d.life += dt;
      const progress = d.life / d.maxLife;

      p.position.x += d.vx * dt;
      p.position.y += d.vy * dt;
      p.position.z += d.vz * dt;

      p.scale.addScalar(d.growth * dt);
      p.material.opacity = Math.max(0, 0.42 * (1.0 - progress));

      if (d.life >= d.maxLife) {
        this.dustGroup.remove(p);
        this._recycleDust(p);
        this.dustParticles.splice(i, 1);
      }
    }
  }

  _updateShipWake(unit, mesh) {
    const shipLen = unit.length || (unit.spec && unit.spec.length) || 155.0;
    const shipWid = unit.width || (unit.spec && unit.spec.width) || 20.0;
    let wakeGroup = mesh.getObjectByName('shipWakeEffect');
    if (!wakeGroup) {
      wakeGroup = new THREE.Group();
      wakeGroup.name = 'shipWakeEffect';

      // Bow wave (V-shape foam plane near water level at bow)
      const bowGeo = new THREE.PlaneGeometry(shipWid * 1.5, shipLen * 0.22);
      bowGeo.rotateX(-Math.PI * 0.5);
      const bowMat = new THREE.MeshBasicMaterial({
        color: 0xebf7fc,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const bowMesh = new THREE.Mesh(bowGeo, bowMat);
      bowMesh.name = 'bowWaveMesh';
      const wOff = -(unit.waterlineOffset || 0);
      bowMesh.position.set(0, wOff + 0.05, shipLen * 0.48);
      wakeGroup.add(bowMesh);

      // Stern wake (expanding foam wake behind stern)
      const sternWakeLen = shipLen * 0.75;
      const sternGeo = new THREE.PlaneGeometry(shipWid * 1.3, sternWakeLen);
      sternGeo.rotateX(-Math.PI * 0.5);
      sternGeo.translate(0, 0, -sternWakeLen * 0.5);
      const sternMat = new THREE.MeshBasicMaterial({
        color: 0xdff0f8,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const sternMesh = new THREE.Mesh(sternGeo, sternMat);
      sternMesh.name = 'sternWakeMesh';
      sternMesh.position.set(0, wOff + 0.02, -shipLen * 0.48);
      wakeGroup.add(sternMesh);

      mesh.add(wakeGroup);
    }

    const wOff = -(unit.waterlineOffset || 0);
    const speed = Math.abs(unit.speed || 0);
    const maxSpeed = (unit.maxSpeed || 9.5);
    const speedRatio = Math.min(1.5, speed / Math.max(1, maxSpeed));
    const bowMesh = wakeGroup.getObjectByName('bowWaveMesh');
    const sternMesh = wakeGroup.getObjectByName('sternWakeMesh');

    const wakeScale = unit.wakeScale || 1.2;
    const bowWaveScale = unit.bowWaveScale || 1.0;

    if (bowMesh) {
      bowMesh.position.y = wOff + 0.05;
      const bowIntensity = Math.max(0, (speedRatio - 0.1) * 1.1) * bowWaveScale;
      bowMesh.visible = bowIntensity > 0.02;
      bowMesh.scale.set(1.0 + bowIntensity * 1.3, 1.0, 1.0 + bowIntensity * 1.5);
      bowMesh.material.opacity = Math.min(0.75, bowIntensity * 0.65);
    }

    if (sternMesh) {
      sternMesh.position.y = wOff + 0.02;
      const sternIntensity = speedRatio * wakeScale;
      sternMesh.visible = sternIntensity > 0.02;
      sternMesh.scale.set(1.0 + sternIntensity * 1.2, 1.0, 1.0 + sternIntensity * 1.6);
      sternMesh.material.opacity = Math.min(0.70, sternIntensity * 0.55);
    }
  }

  _initLighting() {
    // Soft atmospheric fill
    this.ambientLight = new THREE.AmbientLight(0x88a8d0, 0.55);
    this.scene.add(this.ambientLight);

    // Physically-balanced hemisphere fill light (sky blue + earth ground bounce)
    this.hemiLight = new THREE.HemisphereLight(0x4ea0f8, 0x3c4c34, 1.05);
    this.hemiLight.position.set(0, 100, 0);
    this.scene.add(this.hemiLight);

    // Single Directional Sun light with focused shadow map following the active unit
    this.sunLight = new THREE.DirectionalLight(0xfffaee, 2.95);
    this.sunOffset = new THREE.Vector3(42, 110, 34);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = true;

    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sunTarget);
    this.sunLight.target = this.sunTarget;

    // Focused shadow frustum (~220m box directly around active unit, covering B-52 56m wings & naval vessels)
    const d = 110;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 450;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.bias = -0.0001;
    this.sunLight.shadow.normalBias = 0.035;

    this.scene.add(this.sunLight);
  }

  _initPostprocessing() {
    if (typeof window === 'undefined') return;
    try {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.22, // strength
        0.25, // radius
        0.94  // threshold
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    } catch (e) {
      console.warn('[GameRenderer] Post-processing setup warning:', e);
      this.composer = null;
      this.usePostprocessing = false;
    }
  }

  _initHighSpeedBlur() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    try {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.5);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
      grad.addColorStop(0.65, 'rgba(210, 230, 255, 0.16)');
      grad.addColorStop(1.0, 'rgba(180, 210, 255, 0.72)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      const tex = new THREE.CanvasTexture(canvas);
      const geo = new THREE.PlaneGeometry(2, 2);
      this.speedBlurMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      this.speedBlurQuad = new THREE.Mesh(geo, this.speedBlurMat);
      this.speedBlurQuad.position.set(0, 0, -0.48);
      this.speedBlurQuad.renderOrder = 998;
      this.speedBlurQuad.visible = false;
      this.camera.add(this.speedBlurQuad);
    } catch (e) {
      console.warn('[GameRenderer] High-speed blur init error:', e);
    }
  }

  _initResizeHandler() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.composer) {
        this.composer.setSize(window.innerWidth, window.innerHeight);
      }
    });
  }

  render(gameState) {
    this.gameStateRef = gameState;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.lastRenderTime || now)) / 1000);
    this.lastRenderTime = now;

    // 1. Synchronize Unit Meshes with GameState
    if (gameState) {
      const units = gameState.getUnits ? gameState.getUnits() : [];
      const activeIds = new Set();

      for (const unit of units) {
        activeIds.add(unit.id);
        let mesh = this.unitMeshes.get(unit.id);

        if (!mesh) {
          mesh = createUnitMesh(unit);
          this.unitGroup.add(mesh);
          this.unitMeshes.set(unit.id, mesh);
        }

        // Update spatial transform & recoil dynamics
        if (unit.barrelRecoil > 0) {
          unit.barrelRecoil = Math.max(0, unit.barrelRecoil - dt * 2.5);
        }
        if (unit.hullRecoilPitch) {
          unit.hullRecoilPitch *= Math.max(0, 1 - dt * 5.0);
        }
        if (unit.hullRecoilRoll) {
          unit.hullRecoilRoll *= Math.max(0, 1 - dt * 5.0);
        }

        mesh.position.set(unit.position.x, unit.position.y, unit.position.z);
        const isAirVehicle = (unit.domain === 'air' || unit.baseClass === 'fighter' || unit.baseClass === 'bomber' || unit.type === 'fighter' || unit.type === 'bomber');
        if (isAirVehicle && unit.quaternion) {
          mesh.quaternion.set(unit.quaternion.x, unit.quaternion.y, unit.quaternion.z, unit.quaternion.w);
        } else {
          mesh.rotation.order = 'YXZ';
          mesh.rotation.y = unit.heading;
          // In Three.js, positive X rotation pitches nose down; nose up (+pitch) requires -unit.pitch
          mesh.rotation.x = -(unit.pitch || 0) + (unit.hullRecoilPitch || 0);
          mesh.rotation.z = (unit.roll || 0) + (unit.hullRecoilRoll || 0);
        }

        // Barrel recoil visualization
        const barrelMesh = mesh.getObjectByName('barrelMesh');
        if (barrelMesh) {
          barrelMesh.position.z = 1.1 - (unit.barrelRecoil || 0);
        }
        const unitModel = mesh.getObjectByName('unitModelMesh');
        if (unitModel) {
          if (unit.type === 'tank') {
            unitModel.position.z = -(unit.barrelRecoil || 0) * 0.35;
          } else if (unit.type === 'ship') {
            unitModel.position.z = -(unit.barrelRecoil || 0) * 0.20;
          }
          // Hook universal animation manager (landing gear, bay doors, turret, barrel, radar, canisters, LOD)
          const cmd = unit.directCommand || null;
          ModelAnimationManager.update(unitModel, unit, dt, cmd, this.camera);
        }

        // Update health bar billboard
        const healthBar = mesh.getObjectByName('healthBarGroup');
        if (healthBar) {
          // Rule: Never show floating health bar over the direct-controlled player vehicle
          // The player's health is already tracked in the dedicated direct control HUD.
          const isDirectControlled = (
            (this.directControlManager && this.directControlManager.activeUnit && this.directControlManager.activeUnit.id === unit.id) ||
            (this.game && this.game.directControlUnitId === unit.id) ||
            unit.isDirectControlled
          );

          if (isDirectControlled) {
            healthBar.visible = false;
          } else {
            const pct = Math.max(0, Math.min(1, unit.health / unit.maxHp));
            const isSelected = (this.game && this.game.selectedUnitId === unit.id);
            // Hide full-health floating bars in simulation to prevent arcade clutter floating in sky
            if (pct >= 0.999 && !isSelected) {
              healthBar.visible = false;
            } else {
              healthBar.visible = true;
              healthBar.quaternion.copy(this.camera.quaternion);
              const fill = healthBar.getObjectByName('healthBarFill');
              if (fill) {
                fill.scale.x = pct;
                if (pct > 0.5) {
                  fill.material.color.setHex(0x00e676);
                } else if (pct > 0.25) {
                  fill.material.color.setHex(0xffb300);
                } else {
                  fill.material.color.setHex(0xff1744);
                }
              }
            }
          }
        }

        // Update turret orientation toward aim point if present
        const turretGroup = mesh.getObjectByName('turretGroup');
        if (turretGroup) {
          const relYaw = (unit.turretYaw !== undefined) ? (unit.turretYaw - unit.heading) : 0;
          turretGroup.rotation.y = relYaw;
        }

        // Ship dual turrets update
        if (unit.type === 'ship' && unit.shipTurrets) {
          const fwdMesh = mesh.getObjectByName('turret_fwd');
          const aftMesh = mesh.getObjectByName('turret_aft');
          const tFwd = unit.shipTurrets.find(t => t.id === 'turret_fwd');
          const tAft = unit.shipTurrets.find(t => t.id === 'turret_aft');
          if (fwdMesh && tFwd) {
            fwdMesh.rotation.y = tFwd.yaw - unit.heading;
          }
          if (aftMesh && tAft) {
            aftMesh.rotation.y = tAft.yaw - unit.heading;
          }
        }

        // Dynamic bow wave and stern wake scaling for naval units
        if (unit.type === 'ship' || unit.domain === 'sea') {
          this._updateShipWake(unit, mesh);

          // Carrier Distance LOD & Parked Deck Aircraft Destruction Sync
          if (unit.type === 'uss_nimitz_cvn-68_aircraft_carrier' || unit.modelId === 'uss_nimitz_cvn-68_aircraft_carrier') {
            const deckAircraft = mesh.userData.deckAircraft || mesh.getObjectByName('carrier_deck_aircraft_instanced');
            const lodMesh = mesh.getObjectByName('carrier_distance_lod');
            const modelMesh = mesh.getObjectByName('unitModelMesh');
            const detailsMesh = mesh.getObjectByName('carrier_merged_details');
            const distSq = mesh.position.distanceToSquared(this.camera.position);

            if (unit.health <= 0) {
              if (deckAircraft) deckAircraft.visible = false;
            } else {
              if (distSq > 240 * 240) {
                // Medium/Long range (> 240m): switch to streamlined LOD mesh (450 triangles)
                if (modelMesh) modelMesh.visible = false;
                if (deckAircraft) deckAircraft.visible = false;
                if (lodMesh) lodMesh.visible = true;
              } else {
                // Close range (<= 240m): show optimized carrier hull + deck
                if (modelMesh) modelMesh.visible = true;
                if (deckAircraft) deckAircraft.visible = true;
                if (lodMesh) lodMesh.visible = false;
                // Micro-details (railings, ladders, antennas: 98k tris) only drawn up-close (<= 80m)
                if (detailsMesh) {
                  detailsMesh.visible = (distSq <= 80 * 80);
                }
              }
            }
          }
        } else if (unit.type === 'tank' && Math.abs(unit.speed || 0) > 0.5 && unit.domain === 'land') {
          this._spawnTankTrackDust(unit);
        }

        // Flight attitude / idle banking animation for aircraft & landing gear + afterburner + transonic cone
        const isAirUnit = (unit.type === 'fighter' || unit.type === 'bomber' || unit.domain === 'air');
        if (isAirUnit) {
          if (!unit.isDirectControlled && unit.pitch === undefined && unit.roll === undefined) {
            mesh.rotation.z = Math.sin(gameState.time * 3 + unit.position.x * 0.1) * 0.08;
          }

          // Transonic Prandtl-Glauert vapor cone effect
          let vaporCone = mesh.getObjectByName('transonicVaporCone');
          if (unit.transonicVaporTimer > 0) {
            if (!vaporCone) {
              const coneGeo = new THREE.CylinderGeometry(0.6, 3.8, 2.6, 20, 1, true);
              coneGeo.rotateX(Math.PI / 2);
              const coneMat = new THREE.MeshBasicMaterial({
                color: 0xecf8ff,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide,
                depthWrite: false,
                blending: THREE.AdditiveBlending
              });
              vaporCone = new THREE.Mesh(coneGeo, coneMat);
              vaporCone.name = 'transonicVaporCone';
              vaporCone.position.set(0, 0.2, -0.8);
              mesh.add(vaporCone);
            }
            const coneProgress = Math.max(0, Math.min(1, unit.transonicVaporTimer / 0.8));
            vaporCone.visible = true;
            vaporCone.material.opacity = Math.sin(coneProgress * Math.PI) * 0.72;
            const coneScale = 0.95 + (1.0 - coneProgress) * 0.35;
            vaporCone.scale.set(coneScale, coneScale * 0.75, coneScale);
          } else if (vaporCone) {
            vaporCone.visible = false;
          }

          // Wingtip vapor vortex ribbons at high G or high AoA
          let wingtipVortices = mesh.getObjectByName('wingtipVortices');
          if (!wingtipVortices) {
            wingtipVortices = new THREE.Group();
            wingtipVortices.name = 'wingtipVortices';
            const wingspan = unit.directControlConfig?.wingspan || (unit.type === 'bomber' ? 7.2 : 2.98);
            const halfSpan = wingspan * 0.48;
            const ribbonGeo = new THREE.PlaneGeometry(0.14, 5.0);
            ribbonGeo.rotateX(-Math.PI / 2);
            const vortexMat = new THREE.MeshBasicMaterial({
              color: 0xf4faff,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending
            });
            const leftVortex = new THREE.Mesh(ribbonGeo, vortexMat.clone());
            leftVortex.name = 'leftVortex';
            leftVortex.position.set(-halfSpan, 0.04, -2.5);
            const rightVortex = new THREE.Mesh(ribbonGeo, vortexMat.clone());
            rightVortex.name = 'rightVortex';
            rightVortex.position.set(halfSpan, 0.04, -2.5);
            wingtipVortices.add(leftVortex);
            wingtipVortices.add(rightVortex);
            mesh.add(wingtipVortices);
          }

          const isVortexActive = Boolean(unit.wingtipVortexActive || (unit.currentG > 4.2) || (Math.abs(unit.aoaDeg || 0) > 13.0));
          if (isVortexActive && (unit.speed || 0) > 14.0) {
            const gExcess = Math.max(0, (unit.currentG || 1.0) - 3.8);
            const aoaExcess = Math.max(0, Math.abs(unit.aoaDeg || 0) - 12.0) / 10.0;
            const vortexAlpha = Math.min(0.85, Math.max(gExcess / 4.5, aoaExcess) * 0.9);
            wingtipVortices.visible = true;
            const l = wingtipVortices.getObjectByName('leftVortex');
            const r = wingtipVortices.getObjectByName('rightVortex');
            if (l) l.material.opacity = vortexAlpha;
            if (r) r.material.opacity = vortexAlpha;
          } else if (wingtipVortices) {
            wingtipVortices.visible = false;
          }

          // Sonic boom sound & camera shake trigger
          if (unit.sonicBoomTriggered) {
            unit.sonicBoomTriggered = false;
            if (this.soundManager && this.soundManager.playSonicBoom) {
              this.soundManager.playSonicBoom(1.0);
            }
            if (this.chaseCamera && this.chaseCamera.shake) {
              this.chaseCamera.shake(0.35, 0.4);
            }
          }

          const modelGroup = mesh.getObjectByName('unitModelMesh');
          if (modelGroup && modelGroup.userData) {
            if (modelGroup.userData.gearData) {
              const terrainH = Math.max(0, getTerrainHeight(unit.position.x, unit.position.z));
              const alt = Math.max(0, unit.position.y - terrainH);
              const spd = unit.speed || 0;
              updateFighterGear(modelGroup.userData.gearData, spd, alt, 0.016);
            }
            const abs = modelGroup.userData.afterburners || (modelGroup.userData.afterburner ? [modelGroup.userData.afterburner] : []);
            if (abs.length > 0) {
              let throttle = 0.8;
              let isWep = false;
              if (unit.hasAfterburner === false) {
                // Non-afterburning aircraft never light afterburners
                isWep = false;
                throttle = Math.min(0.7, (unit.speed || 16) / 30);
              } else if (unit.afterburnerActive !== undefined) {
                isWep = Boolean(unit.afterburnerActive);
                throttle = unit.afterburnerActive ? 1.25 : ((unit.speed || 16) / 32);
              } else if (unit.directCommand && unit.directCommand.throttle !== undefined) {
                throttle = unit.directCommand.throttle;
                isWep = Boolean(unit.isWep || unit.directCommand.isWep || throttle > 1.0);
              } else if (unit.throttle !== undefined) {
                throttle = unit.throttle;
                isWep = Boolean(unit.isWep || throttle > 1.0);
              } else {
                throttle = Math.min(1.0, (unit.speed || 16) / 24);
              }
              for (let i = 0; i < abs.length; i++) {
                updateAfterburner(abs[i], throttle, isWep, 0.016);
              }
            }
          }

          // Update hardpoint pylons loaded weapon visibility
          const hpVisual = mesh.getObjectByName('fighterHardpoints');
          if (hpVisual && unit.weapons) {
            const heatWpn = unit.weapons.find(w => w.id === 'aam_short_heat');
            const radarWpn = unit.weapons.find(w => w.id === 'aam_med_radar');
            const rocketWpn = unit.weapons.find(w => w.id === 'rocket_pod_unguided');
            const bomb500Wpn = unit.weapons.find(w => w.id === 'bomb_500lb');
            const bomb2000Wpn = unit.weapons.find(w => w.id === 'bomb_2000lb');

            const wtL = hpVisual.getObjectByName('weapon_hp_wing_l_out');
            const wtR = hpVisual.getObjectByName('weapon_hp_wing_r_out');
            const heatAmmo = heatWpn ? heatWpn.currentAmmo : 0;
            if (wtL) wtL.visible = (heatAmmo >= 1);
            if (wtR) wtR.visible = (heatAmmo >= 2);

            const ibL = hpVisual.getObjectByName('weapon_hp_wing_l_in');
            const ibR = hpVisual.getObjectByName('weapon_hp_wing_r_in');
            const radarAmmo = radarWpn ? radarWpn.currentAmmo : 0;
            if (ibL) ibL.visible = (radarAmmo >= 1);
            if (ibR) ibR.visible = (radarAmmo >= 2);

            const fuseC = hpVisual.getObjectByName('weapon_hp_fuselage_c');
            if (fuseC) {
              const activeAgIndex = unit.selectedAgIndex !== undefined ? unit.selectedAgIndex : 5;
              const activeWpn = unit.weapons[activeAgIndex] || bomb2000Wpn;
              const curAgId = activeWpn ? activeWpn.id : null;

              const m2000 = fuseC.getObjectByName('mesh_bomb_2000lb');
              const m500 = fuseC.getObjectByName('mesh_bomb_500lb');
              const mrpod = fuseC.getObjectByName('mesh_rocket_pod');

              // Determine which belly weapon model to show based on selected weapon and remaining ammo
              let showType = null;
              if (curAgId === 'bomb_2000lb' && bomb2000Wpn && bomb2000Wpn.currentAmmo > 0) {
                showType = 'b2000';
              } else if (curAgId === 'bomb_500lb' && bomb500Wpn && bomb500Wpn.currentAmmo > 0) {
                showType = 'b500';
              } else if (curAgId === 'rocket_pod_unguided' && rocketWpn && rocketWpn.currentAmmo > 0) {
                showType = 'rpod';
              } else if (bomb2000Wpn && bomb2000Wpn.currentAmmo > 0) {
                showType = 'b2000';
              } else if (bomb500Wpn && bomb500Wpn.currentAmmo > 0) {
                showType = 'b500';
              } else if (rocketWpn && rocketWpn.currentAmmo > 0) {
                showType = 'rpod';
              }

              if (m2000) m2000.visible = (showType === 'b2000');
              if (m500) m500.visible = (showType === 'b500');
              if (mrpod) mrpod.visible = (showType === 'rpod');
              fuseC.visible = Boolean(showType);
            }
          }
        }
      }

      // Remove meshes for deleted units & trigger explosion effect
      for (const [id, mesh] of this.unitMeshes.entries()) {
        if (!activeIds.has(id)) {
          if (mesh.userData) {
            mesh.userData.isDisposed = true;
          }
          const surface = (mesh.userData && mesh.userData.domain === 'sea') ? 'sea' : 'land';
          this.spawnExplosion(
            mesh.position.x,
            mesh.position.y,
            mesh.position.z,
            mesh.userData ? mesh.userData.unitType : 'tank',
            surface
          );
          this.unitGroup.remove(mesh);
          this.unitMeshes.delete(id);
        }
      }

      // 2. Synchronize Active Projectiles
      const projs = gameState.getProjectiles ? gameState.getProjectiles() : [];
      const activeProjIds = new Set();
      const simDt = 1 / 60;

      for (const p of projs) {
        activeProjIds.add(p.id);
        let pMesh = this.projectileMeshes.get(p.id);
        if (!pMesh) {
          pMesh = this._createProjectileMesh(p);
          this.projectileGroup.add(pMesh);
          this.projectileMeshes.set(p.id, pMesh);
          // Muzzle flash and launch effects on projectile birth (NaN-guarded and null-checked)
          const pVx = (p.velocity && !isNaN(p.velocity.x)) ? p.velocity.x : 0;
          const pVy = (p.velocity && !isNaN(p.velocity.y)) ? p.velocity.y : 0;
          const pVz = (p.velocity && !isNaN(p.velocity.z)) ? p.velocity.z : 1;
          if (p.projectileType === 'shell') {
            this.spawnMuzzleFlash(p.position.x, p.position.y, p.position.z, pVx, pVy, pVz);
          } else if (p.projectileType === 'bullet' && Math.random() < 0.35) {
            this.spawnMuzzleFlash(p.position.x, p.position.y, p.position.z, pVx, pVy, pVz);
          } else if (p.isSam || (p.vfxKey && p.vfxKey.includes('sam')) || p.sourceType === 'sam_long' || p.sourceType === 'sam_medium') {
            // SAM canister/tube launch flash & billowing white smoke plume
            this.spawnMuzzleFlash(p.position.x, p.position.y, p.position.z, pVx, pVy, pVz);
            if (this._spawnSingleDamagePuff) {
              for (let s = 0; s < 5; s++) {
                this._spawnSingleDamagePuff(
                  p.position.x + (Math.random() - 0.5) * 1.6,
                  p.position.y + (Math.random() - 0.5) * 0.8,
                  p.position.z + (Math.random() - 0.5) * 1.6,
                  'smoke'
                );
              }
            }
          }
        }
        pMesh.position.set(p.position.x, p.position.y, p.position.z);
        if (p.velocity && (p.velocity.x !== 0 || p.velocity.y !== 0 || p.velocity.z !== 0)) {
          const dir = new THREE.Vector3(p.velocity.x, p.velocity.y, p.velocity.z).normalize();
          pMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        }

        // Smoke trail behind cruise, SAM, air-to-air & rocket munitions in flight.
        // A cruise missile lays a persistent ribbon so its whole boost -> cruise -> dive path stays
        // readable from the deck to the target; everything else keeps the short puff trail.
        const isRocketOrMissile = (p.projectileType === 'missile' || p.projectileType === 'sam' || p.projectileType === 'rocket' || p.isMissile || p.isRocket || (p.sourceType === 'ship' && p.projectileType === 'missile'));
        if (p.isCruiseMissile) {
          this._updateCruiseMissileTrail(p, simDt);
        } else if (isRocketOrMissile) {
          p._smokeTimer = (p._smokeTimer || 0) + simDt;
          if (p._smokeTimer >= 0.035) {
            p._smokeTimer = 0;
            if (this._spawnSingleDamagePuff) {
              this._spawnSingleDamagePuff(p.position.x, p.position.y, p.position.z, 'smoke');
            }
          }
        }
      }

      // Remove expired projectile meshes
      for (const [id, pMesh] of this.projectileMeshes.entries()) {
        if (!activeProjIds.has(id)) {
          this.projectileGroup.remove(pMesh);
          this.projectileMeshes.delete(id);
          this._recycleProjectileMesh(pMesh);
          this._removeCruiseMissileTrail(id);
        }
      }

      // 2c. Synchronize Flares (Stage 5B)
      const flares = gameState.getFlares ? gameState.getFlares() : [];
      const activeFlareIds = new Set();
      for (const f of flares) {
        activeFlareIds.add(f.id);
        let fMesh = this.flareMeshes.get(f.id);
        if (!fMesh) {
          fMesh = this._createFlareMesh(f);
          this.flareGroup.add(fMesh);
          this.flareMeshes.set(f.id, fMesh);
        }
        fMesh.position.set(f.position.x, f.position.y, f.position.z);
        const flicker = 0.8 + Math.random() * 0.45;
        fMesh.scale.setScalar(flicker);
      }
      for (const [id, fMesh] of this.flareMeshes.entries()) {
        if (!activeFlareIds.has(id)) {
          this.flareGroup.remove(fMesh);
          this.flareMeshes.delete(id);
        }
      }

      // 2b. Consume recent impacts from simulation
      if (gameState.recentImpacts && gameState.recentImpacts.length > 0) {
        for (const imp of gameState.recentImpacts) {
          this.spawnImpactEffect(imp.x, imp.y, imp.z, imp.surface, imp.hitDetails);
          if (imp.hitUnitId && imp.hitDetails) {
            this.latestImpactHit = {
              ...imp,
              timestamp: performance.now()
            };

            // Spawn 3D floating damage numbers
            let text = '';
            let color = '#ff9900';
            let isCrit = false;
            if (imp.hitDetails.ricochet) {
              text = 'RICOCHET';
              color = '#ffd166';
            } else if (imp.hitDetails.detonation) {
              text = `DETONATION! -${imp.hitDetails.damageDealt || ''}`;
              color = '#ff0055';
              isCrit = true;
            } else if (imp.hitDetails.damageDealt !== undefined) {
              const dmg = Math.round(imp.hitDetails.damageDealt);
              const zone = imp.hitDetails.hitZone;
              if (zone === 'rear') {
                text = `-${dmg} REAR CRIT`;
                color = '#ff3333';
                isCrit = true;
              } else if (zone === 'front') {
                text = `-${dmg}`;
                color = '#ffd166';
              } else if (imp.hitDetails.subsystemHit) {
                text = `-${dmg} [${imp.hitDetails.subsystemHit.toUpperCase()}]`;
                color = '#ff6600';
                isCrit = true;
              } else {
                text = `-${dmg}`;
                color = '#ffffff';
              }
            }
            if (text) {
              this._spawnFloatingDamageNumber(imp.x, imp.y + 1.8, imp.z, text, color, isCrit);
            }

            // Camera shake if the hit unit is the direct-controlled unit
            const selected = gameState.getSelectedUnit ? gameState.getSelectedUnit() : null;
            if (this.chaseCamera && gameState.controlMode === 'direct' && selected && selected.id === imp.hitUnitId) {
              const intensity = imp.hitDetails.isBomb ? 2.2 : (isCrit ? 1.6 : 1.0);
              this.chaseCamera.shake(intensity, 0.45);
            }
          }
        }
        gameState.recentImpacts.length = 0;
      }

      // 3. Update Explosions
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const exp = this.explosions[i];
        exp.life += simDt;
        const progress = exp.life / exp.maxLife;

        // Expand core and fade
        if (exp.coreMesh) {
          exp.coreMesh.scale.addScalar(0.09);
          exp.coreMesh.material.opacity = Math.max(0, 0.95 * (1 - progress));
        }

        // Move debris particles
        for (const p of exp.particles) {
          p.position.x += p.userData.vx * simDt;
          p.position.y += p.userData.vy * simDt;
          p.position.z += p.userData.vz * simDt;
          p.userData.vy -= 14.0 * simDt; // gravity
        }

        if (exp.life >= exp.maxLife) {
          this.explosionGroup.remove(exp.group);
          this._recycleExplosion(exp);
          this.explosions.splice(i, 1);
        }
      }

      // 3b. Update Tank Track Dust Particles
      this._updateTrackDust(simDt);

      // 3c. Update Crater Decals
      for (let i = this.craterDecals.length - 1; i >= 0; i--) {
        const c = this.craterDecals[i];
        c.life += simDt;
        if (c.life >= c.maxLife - 3.0) {
          const fadeProgress = (c.life - (c.maxLife - 3.0)) / 3.0;
          if (c.mesh && c.mesh.material) {
            c.mesh.material.opacity = Math.max(0, 0.82 * (1 - fadeProgress));
          }
        }
        if (c.life >= c.maxLife) {
          this.craterGroup.remove(c.mesh);
          if (c.mesh.geometry) c.mesh.geometry.dispose();
          if (c.mesh.material) c.mesh.material.dispose();
          this.craterDecals.splice(i, 1);
        }
      }

      // 3d. Update Persistent Wrecks (Stage 5D)
      this._updateWrecks(gameState.getWrecks ? gameState.getWrecks() : [], simDt);

      // 3e. Update Smoke Screens (Stage 5D)
      this._updateSmokeScreens(gameState.getSmokeScreens ? gameState.getSmokeScreens() : [], simDt);

      // 3f. Update Floating 3D Damage Numbers (Stage 5D)
      this._updateFloatingDamageNumbers(simDt);

      // 3g. Update Unit Damage Smoke & Fire Puffs (Stage 5D)
      const allUnits = gameState.getUnits ? gameState.getUnits() : [];
      this._updateUnitDamagePuffs(allUnits, simDt);

      // 4. Third-Person Vehicle Camera & Aim Tracking
      const isDirect = (gameState.controlMode === 'direct');
      const selected = gameState.getSelectedUnit ? gameState.getSelectedUnit() : null;

      if (selected && selected.health > 0) {
        this.controls.enabled = false;
        // Crosshair aim raycast targets: terrain, ocean, and enemy/other units (strictly excluding own unit mesh)
        const otherUnits = [];
        for (const [id, uMesh] of this.unitMeshes.entries()) {
          if (id !== selected.id && uMesh.visible) {
            otherUnits.push(uMesh);
          }
        }
        const targets = [this.activeTerrainObject || this.terrainMesh, this.sea.mesh, ...otherUnits];
        this.latestAimInfo = this.chaseCamera.update(dt, selected, this.sightModeActive, targets, gameState);
      } else if (gameState.playerWreckState) {
        this.controls.enabled = false;
        this.chaseCamera.setVisible(false);
        this.latestAimInfo = null;

        const ws = gameState.playerWreckState;
        const elapsed = gameState.time - ws.wreckStartTime;
        const camDistance = 18 + elapsed * 3.0;
        const camHeight = 9 + elapsed * 1.5;
        const camAngle = elapsed * 0.45;
        this.camera.position.set(
          ws.x + Math.sin(camAngle) * camDistance,
          ws.y + camHeight,
          ws.z + Math.cos(camAngle) * camDistance
        );
        this.camera.lookAt(ws.x, ws.y + 0.6, ws.z);
      } else {
        this.latestAimInfo = null;
      }
    }

    // 4. Ocean Waves Animation
    if (this.sea && gameState) {
      this.sea.update(gameState.time, this.camera, gameState);
    }

    // 6. Dynamic Shadow Map Following Active Unit
    if (this.sunLight && this.sunTarget && this.quality !== 'low' && gameState) {
      const activeUnit = (gameState.getSelectedUnit ? gameState.getSelectedUnit() : null) ||
                         (gameState.getUnits ? gameState.getUnits().find(u => u.team === 'player' && u.health > 0) : null);
      const center = activeUnit ? activeUnit.position : this.controls.target;
      const targetY = (center && center.y !== undefined) ? center.y : 0;
      this.sunTarget.position.set(center.x, targetY, center.z);
      this.sunTarget.updateMatrixWorld();
      this.sunLight.position.set(
        center.x + this.sunOffset.x,
        targetY + this.sunOffset.y,
        center.z + this.sunOffset.z
      );
    }

    // 7. Altitude Cues Update
    if (this.altitudeCues && gameState) {
      const activeUnit = (gameState.getSelectedUnit ? gameState.getSelectedUnit() : null) ||
                         (gameState.getUnits ? gameState.getUnits().find(u => u.team === 'player' && u.health > 0) : null);
      this.altitudeCues.update(dt, activeUnit);
    }

    // 7b. Sky and Night Starfield Update
    if (this.skyObject && this.skyObject.update) {
      this.skyObject.update(gameState ? gameState.time : performance.now() * 0.001, this.camera.position);
    }

    // 7c. Weather FX Update (Rain streaks, lightning, thunder)
    if (this.weatherSystem) {
      this.weatherSystem.update(dt, this.sunLight, this.scene.fog);
    }

    // 8. Surface & Terrain Debug Overlay (F3)
    this._updateDebugOverlay(gameState);

    // 8b. FLIR Thermal Post-Processing Filter (White-Hot / Black-Hot)
    this._updateThermalFilter();

    // 8c. Realistic Layered Explosion & Particle System Update
    if (this.explosionSystem) {
      this.explosionSystem.update(dt || 0.016);
    }

    // 8d. Dynamic Map Chunking, Frustum Culling & Distance LOD Update
    if (this.currentMapId && (!this._lastLodTime || performance.now() - this._lastLodTime > 120)) {
      this._lastLodTime = performance.now();
      this._updateMapLOD();
    }

    // 8e. High-speed supersonic peripheral motion blur update
    const activeAir = (this.directUnit && (this.directUnit.type === 'fighter' || this.directUnit.type === 'bomber' || this.directUnit.domain === 'air'));
    if (this.speedBlurQuad && this.speedBlurMat) {
      if (activeAir && this.speedBlurAllowed !== false && !this.chaseCamera?.isPodView) {
        const mach = this.directUnit.machNumber || ((this.directUnit.speed || 0) / 340.3);
        if (mach > 1.15) {
          const blurAlpha = Math.min(0.35, (mach - 1.15) * 0.42);
          this.speedBlurQuad.visible = true;
          this.speedBlurMat.opacity = blurAlpha;
        } else {
          this.speedBlurQuad.visible = false;
        }
      } else {
        this.speedBlurQuad.visible = false;
      }
    }

    // 9. WebGL Render Pass (Subtle Bloom & Tone Mapping on Medium/High; direct pass on Low or Pod view)
    if (this.usePostprocessing && this.composer && !this.chaseCamera?.isPodView) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Capture render statistics for profiler & telemetry
    this.lastRenderInfo = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures
    };

    // 10. Dynamic Resolution Scaling (DRS) & Auto Quality Management
    this._updateDynamicPerformance(now);
  }

  _updateDynamicPerformance(now) {
    const frameMs = now - (this._lastPerfTime || now);
    this._lastPerfTime = now;
    if (frameMs > 0 && frameMs < 500) {
      this.recentFrameTimes.push(frameMs);
      if (this.recentFrameTimes.length > 30) this.recentFrameTimes.shift();
    }

    // Run DRS adjustment every 500ms
    if (now - this.lastDrsAdjustTime > 500 && this.recentFrameTimes.length >= 15) {
      this.lastDrsAdjustTime = now;
      const sorted = [...this.recentFrameTimes].sort((a, b) => a - b);
      const medianMs = sorted[Math.floor(sorted.length / 2)];

      // If median frame time > 18.0ms (under 55 FPS), throttle DRS down
      if (medianMs > 18.0 && this.drsScale > 0.70) {
        this.drsScale = Math.max(0.70, Number((this.drsScale - 0.05).toFixed(2)));
        this.renderer.setPixelRatio(this.basePixelRatio * this.drsScale);
        if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight);
      } else if (medianMs < 15.0 && this.drsScale < 1.0) {
        // If smooth (> 65 FPS), smoothly restore resolution
        this.drsScale = Math.min(1.0, Number((this.drsScale + 0.05).toFixed(2)));
        this.renderer.setPixelRatio(this.basePixelRatio * this.drsScale);
        if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight);
      }

      // If Auto Quality is enabled, adjust quality preset dynamically
      if (this.isAutoQuality && now - this.lastAutoQualityTime > 3000) {
        this.lastAutoQualityTime = now;
        const currentEffQuality = this.effectsQuality;
        if (medianMs > 22.0) { // < 45 FPS
          if (currentEffQuality === 'high') this.setQuality('medium');
          else if (currentEffQuality === 'medium') this.setQuality('low');
          this.isAutoQuality = true; // Retain auto mode flag
          this.quality = 'auto';
        } else if (medianMs < 15.5) { // > 64 FPS sustained
          if (currentEffQuality === 'low') this.setQuality('medium');
          else if (currentEffQuality === 'medium') this.setQuality('high');
          this.isAutoQuality = true; // Retain auto mode flag
          this.quality = 'auto';
        }
      }
    }
  }

  _updateMapLOD() {
    const currentGroup = this.mapGroups && this.mapGroups[this.currentMapId];
    if (!currentGroup) return;

    const camPos = this.camera.position;
    const vWorld = new THREE.Vector3();

    currentGroup.traverse((node) => {
      if (node.isMesh && node.userData.worldRadius !== undefined) {
        if (node.userData.isLargeTerrain) {
          node.visible = true;
          return;
        }

        node.getWorldPosition(vWorld);
        const distSq = camPos.distanceToSquared(vWorld);

        if (node.userData.isSmallProp) {
          // Small props (crates, lamps, small signs): cull beyond 1500m
          node.visible = distSq < 2250000;
        } else if (node.userData.isMediumStructure) {
          // Medium structures (small sheds, barriers, doors): cull beyond 3800m
          node.visible = distSq < 14440000;
        }
      }
    });
  }

  _updateThermalFilter() {
    if (!this.renderer || !this.renderer.domElement) return;
    const canvas = this.renderer.domElement;
    if (this.chaseCamera && this.chaseCamera.isPodView) {
      if (this.chaseCamera.podThermalMode === 'white_hot') {
        canvas.style.filter = 'grayscale(100%) contrast(175%) brightness(115%)';
      } else if (this.chaseCamera.podThermalMode === 'black_hot') {
        canvas.style.filter = 'grayscale(100%) invert(100%) contrast(165%) brightness(95%)';
      } else {
        canvas.style.filter = 'none';
      }
    } else if (canvas.style.filter && canvas.style.filter !== 'none') {
      canvas.style.filter = 'none';
    }
  }

  toggleDebugOverlay() {
    this.debugOverlayEnabled = !this.debugOverlayEnabled;
    let el = document.getElementById('debug-terrain-overlay');
    if (!this.debugOverlayEnabled) {
      if (this.debugGroup) {
        while (this.debugGroup.children.length > 0) {
          const c = this.debugGroup.children[0];
          this.debugGroup.remove(c);
          if (c.geometry) c.geometry.dispose();
          if (c.material) c.material.dispose();
        }
      }
      if (el) el.style.display = 'none';
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'debug-terrain-overlay';
      el.className = 'debug-overlay-card';
      document.body.appendChild(el);
    }
    el.style.display = 'block';
  }

  _updateDebugOverlay(gameState) {
    if (!this.debugOverlayEnabled || !gameState) return;

    // Clear old 3D debug markers
    while (this.debugGroup.children.length > 0) {
      const c = this.debugGroup.children[0];
      this.debugGroup.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }

    // Find targeted unit (selected unit, or first player unit)
    const units = gameState.getUnits ? gameState.getUnits() : [];
    const unit = units.find(u => u.selected && u.health > 0) || units.find(u => u.team === 'player' && u.health > 0);
    const el = document.getElementById('debug-terrain-overlay');

    if (!unit) {
      if (el) el.innerHTML = '<div class="debug-header">[F3] TERRAIN & DOMAIN SAMPLING</div><div>No active unit selected</div>';
      return;
    }

    // Colors for contact points: FL/Bow (green), FR/Stern (cyan), RL/Port (yellow), RR/Starboard (red)
    const colors = [0x00ff88, 0x00ccff, 0xffcc00, 0xff4444];
    const pts = unit.contactPoints || [];

    pts.forEach((pt, i) => {
      // 3D Marker Sphere
      const sphereGeo = new THREE.SphereGeometry(0.22, 10, 10);
      const sphereMat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], wireframe: true });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.position.set(pt.x, pt.y, pt.z);
      this.debugGroup.add(sphere);

      // Vertical ray line to ground/water
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(pt.x, pt.y + 1.2, pt.z),
        new THREE.Vector3(pt.x, pt.y, pt.z)
      ]);
      const lineMat = new THREE.LineBasicMaterial({ color: colors[i % colors.length] });
      const line = new THREE.Line(lineGeo, lineMat);
      this.debugGroup.add(line);
    });

    // Draw 3D Hardpoint Axes & Markers for aircraft (F3 Hardpoint Debug)
    const hardpoints = unit.hardpoints || [];
    if (unit.type === 'fighter' && hardpoints.length > 0) {
      hardpoints.forEach((hp) => {
        const worldPos = unit.transformLocalOffsetToWorld ?
                         unit.transformLocalOffsetToWorld(hp.offset) :
                         { x: unit.position.x + (hp.offset.x || 0), y: unit.position.y + (hp.offset.y || 0), z: unit.position.z + (hp.offset.z || 0) };

        // 3D AxesHelper at hardpoint (Red = X, Green = Y, Blue = Z)
        const axes = new THREE.AxesHelper(0.5);
        axes.position.set(worldPos.x, worldPos.y, worldPos.z);
        if (unit.quaternion) {
          axes.quaternion.set(unit.quaternion.x, unit.quaternion.y, unit.quaternion.z, unit.quaternion.w);
        } else {
          axes.rotation.order = 'YXZ';
          axes.rotation.y = unit.heading || 0;
          axes.rotation.x = unit.pitch || 0;
          axes.rotation.z = unit.roll || 0;
        }
        this.debugGroup.add(axes);

        // Small glowing cyan sphere at hardpoint anchor
        const sGeo = new THREE.SphereGeometry(0.06, 8, 8);
        const sMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const sMesh = new THREE.Mesh(sGeo, sMat);
        sMesh.position.set(worldPos.x, worldPos.y, worldPos.z);
        this.debugGroup.add(sMesh);
      });
    }

    // Draw 3D Launch Points Axes & Markers for warship (F3 Ship Launch Points Debug)
    const launchPoints = unit.launchPoints || [];
    if (unit.type === 'ship' && launchPoints.length > 0) {
      launchPoints.forEach((lp) => {
        const worldPos = unit.transformLocalOffsetToWorld ?
                         unit.transformLocalOffsetToWorld(lp.offset) :
                         { x: unit.position.x + (lp.offset.x || 0), y: unit.position.y + (lp.offset.y || 0), z: unit.position.z + (lp.offset.z || 0) };

        // 3D AxesHelper at launch point (Red = X, Green = Y, Blue = Z)
        const axes = new THREE.AxesHelper(0.4);
        axes.position.set(worldPos.x, worldPos.y, worldPos.z);
        if (unit.quaternion) {
          axes.quaternion.set(unit.quaternion.x, unit.quaternion.y, unit.quaternion.z, unit.quaternion.w);
        } else {
          axes.rotation.order = 'YXZ';
          axes.rotation.y = unit.heading || 0;
          axes.rotation.x = (unit.pitch || 0) + (unit.hullRecoilPitch || 0);
          axes.rotation.z = (unit.roll || 0) + (unit.hullRecoilRoll || 0);
        }
        this.debugGroup.add(axes);

        // Small glowing sphere at launch point anchor (cyan for VLS cruise, amber for Harpoon ASM)
        const isCruise = lp.id.includes('cruise');
        const sGeo = new THREE.SphereGeometry(0.06, 8, 8);
        const sMat = new THREE.MeshBasicMaterial({ color: isCruise ? 0x38bdf8 : 0xf59e0b });
        const sMesh = new THREE.Mesh(sGeo, sMat);
        sMesh.position.set(worldPos.x, worldPos.y, worldPos.z);
        this.debugGroup.add(sMesh);
      });
    }

    // Update HTML overlay card with Domain Rules & Terrain Classification
    if (el) {
      const isShip = unit.domain === 'sea';
      const offsetLabel = isShip ? 'Waterline Offset' : 'Ground Offset';
      const offsetVal = (isShip ? unit.waterlineOffset : unit.groundOffset) || 0;
      const pitchDeg = ((unit.pitch || 0) * (180 / Math.PI)).toFixed(1);
      const rollDeg = ((unit.roll || 0) * (180 / Math.PI)).toFixed(1);
      const headingDeg = ((((unit.heading || 0) * (180 / Math.PI)) % 360 + 360) % 360).toFixed(1);
      const tInfo = getTerrainAt(unit.position.x, unit.position.z);
      const activeMap = getActiveTerrainMap() || {};
      const slopeDeg = (tInfo.slope * (180 / Math.PI)).toFixed(1);
      const speedVal = (unit.speed || 0).toFixed(1);
      const throttleVal = unit.throttle !== undefined ? `${(unit.throttle * 100).toFixed(0)}%` : (unit.telegraph || 'N/A');
      const cmd = unit.directCommand || {};
      const projs = (gameState && gameState.getProjectiles) ? gameState.getProjectiles() : (gameState?.projectiles || []);

      const actions = [
        { label: 'W (Throttle+)', active: cmd.throttle > 0 },
        { label: 'S (Throttle-)', active: cmd.throttle < 0 },
        { label: 'A (Left)', active: cmd.steer < 0 },
        { label: 'D (Right)', active: cmd.steer > 0 },
        { label: 'LMB (Primary)', active: Boolean(cmd.primaryFire) },
        { label: 'RMB (Aim)', active: Boolean(cmd.sightMode) },
        { label: 'SPACE (Secondary)', active: Boolean(cmd.secondaryFire) },
        { label: 'CTRL/Q (Cycle)', active: Boolean(cmd.cycleSecondary) },
        { label: 'R (AAM)', active: Boolean(cmd.switchAam) },
        { label: 'B/MMB (Drop AG)', active: Boolean(cmd.dropAirToGround) },
        { label: 'X (Flares)', active: Boolean(cmd.deployFlares) },
        { label: 'C (Free-Look)', active: Boolean(cmd.freeLook) }
      ];

      el.innerHTML = `
        <div class="debug-header">[F3] ${isShip ? 'WATER' : 'TERRAIN'} & DOMAIN SAMPLING <span style="font-size: 10px; color: #38bdf8; float: right;">[F4] Physics Tuner</span></div>
        <div class="debug-row"><span class="lbl">Active Map:</span> <span class="val highlight">${activeMap.name || 'Desert Outpost'}</span></div>
        <div class="debug-row"><span class="lbl">Unit:</span> <span class="val">${unit.name} (${unit.id})</span></div>
        <div class="debug-row"><span class="lbl">Coordinates:</span> <span class="val">X: ${unit.position.x.toFixed(1)}, Y: ${unit.position.y.toFixed(2)}, Z: ${unit.position.z.toFixed(1)}</span></div>
        <div class="debug-row"><span class="lbl">Heading / Speed:</span> <span class="val">${headingDeg}° | ${speedVal} m/s (Throttle: ${throttleVal})</span></div>
        <div class="debug-row"><span class="lbl">Attitude:</span> <span class="val">Pitch: ${pitchDeg}° | Roll: ${rollDeg}°</span></div>
        <div class="debug-row"><span class="lbl">Terrain Height:</span> <span class="val">${tInfo.rawHeight.toFixed(2)}m (Surface: ${tInfo.height.toFixed(2)}m)</span></div>
        <div class="debug-row"><span class="lbl">Water Depth:</span> <span class="val" style="color: ${tInfo.waterDepth >= 4.0 ? '#38bdf8' : '#f59e0b'}">${tInfo.waterDepth.toFixed(2)}m (${tInfo.waterDepth >= 4.0 ? 'DEEP / NAVIGABLE' : 'SHALLOW / REEF'})</span></div>
        <div class="debug-row"><span class="lbl">Surface Slope:</span> <span class="val" style="color: ${tInfo.slope <= 0.55 ? '#4ade80' : '#f87171'}">${slopeDeg}° (${tInfo.slope.toFixed(3)})</span></div>
        <div class="debug-row"><span class="lbl">Tank Drivable:</span> <span class="val" style="color: ${tInfo.isDrivable ? '#4ade80' : '#f87171'}">${tInfo.isDrivable ? 'ALLOWED (slope <= 0.55)' : 'BLOCKED (slope > 0.55)'}</span></div>
        <div class="debug-row"><span class="lbl">Ship Navigable:</span> <span class="val" style="color: ${tInfo.isNavigable ? '#38bdf8' : '#f87171'}">${tInfo.isNavigable ? 'ALLOWED (depth >= 4.0m)' : 'BLOCKED (shallow water)'}</span></div>
        <div class="debug-row"><span class="lbl">Frame Time:</span> <span class="val" style="color: ${(this.lastFrameDurationMs || 0) < 16.7 ? '#4ade80' : '#f59e0b'}">${(this.lastFrameDurationMs || 0).toFixed(1)}ms (${(1000 / Math.max(1, this.lastFrameDurationMs || 16.6)).toFixed(0)} FPS)</span></div>
        <div class="debug-row"><span class="lbl">Live Entities:</span> <span class="val">Projs: ${projs.length} | Expl: ${this.explosions.length} | Dust: ${this.dustParticles.length} | Puffs: ${this.damagePuffs.length}</span></div>

        <div class="debug-header" style="color: #4ade80; margin-top: 8px; border-top: 1px solid rgba(74, 222, 128, 0.3); padding-top: 4px;">[F3] INPUT ACTIONS RECEIVED</div>
        <div style="display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 8px 0;">
          ${actions.map(a => `
            <span style="font-size: 10px; padding: 2px 6px; border-radius: 3px; font-family: monospace; ${a.active ? 'background: #22c55e; color: #000; font-weight: bold; box-shadow: 0 0 6px rgba(34, 197, 94, 0.6);' : 'background: rgba(255,255,255,0.08); color: #64748b; border: 1px solid rgba(255,255,255,0.1);'}">
              ${a.label}
            </span>
          `).join('')}
        </div>

        <div class="debug-pts-grid">
          ${pts.map((p, idx) => `
            <div class="debug-pt-box">
              <span class="pt-name" style="color: ${idx === 0 ? '#00ff88' : idx === 1 ? '#00ccff' : idx === 2 ? '#ffcc00' : '#ff4444'}">${p.name}:</span>
              <span>Y: ${p.y.toFixed(2)}m</span>
            </div>
          `).join('')}
        </div>
        ${unit.type === 'fighter' && hardpoints.length > 0 ? `
          <div class="debug-header" style="color: #38bdf8; margin-top: 8px; border-top: 1px solid rgba(56, 189, 248, 0.3); padding-top: 4px;">[F3] FIGHTER HARDPOINTS (data/units.json)</div>
          <div class="debug-pts-grid" style="grid-template-columns: 1fr;">
            ${hardpoints.map(hp => `
              <div class="debug-pt-box" style="justify-content: space-between; font-size: 11px;">
                <span class="pt-name" style="color: #38bdf8;">${hp.id}</span>
                <span>[${hp.offset.x.toFixed(2)}, ${hp.offset.y.toFixed(2)}, ${hp.offset.z.toFixed(2)}]</span>
                <span style="color: #94a3b8; font-size: 10px;">${hp.name}</span>
              </div>
            `).join('')}
          </div>
          <div style="font-size: 10px; color: #94a3b8; margin-top: 4px;">* Tunable in data/units.json without code recompilation.</div>
        ` : ''}
        ${unit.type === 'ship' && launchPoints.length > 0 ? `
          <div class="debug-header" style="color: #38bdf8; margin-top: 8px; border-top: 1px solid rgba(56, 189, 248, 0.3); padding-top: 4px;">[F3] SHIP LAUNCH POINTS (DECK/HULL INTEGRATED)</div>
          <div class="debug-pts-grid" style="grid-template-columns: 1fr;">
            ${launchPoints.map(lp => `
              <div class="debug-pt-box" style="justify-content: space-between; font-size: 11px;">
                <span class="pt-name" style="color: ${lp.id.includes('cruise') ? '#38bdf8' : '#f59e0b'};">${lp.id}</span>
                <span>[${lp.offset.x.toFixed(2)}, ${lp.offset.y.toFixed(2)}, ${lp.offset.z.toFixed(2)}]</span>
                <span style="color: #94a3b8; font-size: 10px;">${lp.name}</span>
              </div>
            `).join('')}
          </div>
          <div style="font-size: 10px; color: #94a3b8; margin-top: 4px;">* Tunable in F4 panel and data/units.json without code recompilation.</div>
        ` : ''}

        <div class="debug-header" style="color: #f59e0b; margin-top: 10px; border-top: 1px solid rgba(245, 158, 11, 0.3); padding-top: 6px;">
          [F3] BATTLEFIELD AI TACTICAL TELEMETRY
        </div>
        <div style="overflow-x: auto; max-width: 100%; margin-top: 4px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 10px; font-family: monospace;">
            <thead>
              <tr style="color: #38bdf8; border-bottom: 1px solid rgba(56, 189, 248, 0.3); text-align: left;">
                <th style="padding: 2px 4px;">ID</th>
                <th style="padding: 2px 4px;">Type</th>
                <th style="padding: 2px 4px;">Team</th>
                <th style="padding: 2px 4px;">Pos (X,Z)</th>
                <th style="padding: 2px 4px;">AGL</th>
                <th style="padding: 2px 4px;">Spd</th>
                <th style="padding: 2px 4px;">Gear</th>
                <th style="padding: 2px 4px;">AI State</th>
                <th style="padding: 2px 4px;">Target</th>
              </tr>
            </thead>
            <tbody>
              ${units.map(u => {
                const isPl = u.team === 'player';
                const teamColor = isPl ? '#38bdf8' : '#f87171';
                const uT = getTerrainAt(u.position.x, u.position.z);
                const agl = Math.max(0, u.position.y - (uT.height || 0));
                const tgt = u.targetUnit ? u.targetUnit.name : (u.targetPosition ? `[${u.targetPosition.x.toFixed(0)},${u.targetPosition.z.toFixed(0)}]` : '-');
                const gear = u.domain === 'air' ? (u.gearState || 'UP') : '-';
                const state = u.isDirectControlled ? 'DIRECT' : (u.aiState || 'idle');
                const stateColor = state === 'attacking' ? '#f87171' : state === 'DIRECT' ? '#4ade80' : state === 'scanning' ? '#38bdf8' : state === 'patrolling' ? '#facc15' : '#94a3b8';
                return `
                  <tr style="border-bottom: 1px solid rgba(255,255,255,0.06); ${u.selected ? 'background: rgba(56,189,248,0.12);' : ''}">
                    <td style="padding: 2px 4px; font-weight: bold;">${u.id}</td>
                    <td style="padding: 2px 4px;">${u.type}</td>
                    <td style="padding: 2px 4px; color: ${teamColor};">${u.team}</td>
                    <td style="padding: 2px 4px;">${u.position.x.toFixed(0)}, ${u.position.z.toFixed(0)}</td>
                    <td style="padding: 2px 4px;">${agl.toFixed(1)}m</td>
                    <td style="padding: 2px 4px;">${(u.speed || 0).toFixed(1)}</td>
                    <td style="padding: 2px 4px; color: ${gear === 'DOWN' ? '#facc15' : '#94a3b8'};">${gear}</td>
                    <td style="padding: 2px 4px; color: ${stateColor}; font-weight: 600;">${state.toUpperCase()}</td>
                    <td style="padding: 2px 4px; color: #94a3b8;">${tgt}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  }

  getAimInfo() {
    return this.latestAimInfo;
  }

  getTargetingPodInfo() {
    if (!this.chaseCamera) return null;
    const cam = this.chaseCamera;
    return {
      isPodView: cam.isPodView,
      thermalMode: cam.podThermalMode,
      zoomStep: cam.podZoomStep,
      zoomLevel: (cam.podZoomLabels && cam.podZoomLabels[cam.podZoomStep]) || ['1.0X', '2.0X', '4.0X', '8.0X'][cam.podZoomStep] || '1.0X',
      gimbalYawDeg: Math.round(((cam.podGimbalYaw || 0) * 180) / Math.PI),
      gimbalPitchDeg: Math.round(((cam.podGimbalPitch || 0) * 180) / Math.PI),
      isLocked: Boolean(cam.podLockedPos),
      lockedPos: cam.podLockedPos ? { ...cam.podLockedPos } : null,
      lockedTargetId: cam.podLockedTargetId || null,
      slantRange: cam.podSlantRange || 0,
      gimbalLimit: Boolean(cam.podGimbalLimitExceeded),
      isMissileCam: Boolean(cam.missileCamActive || (cam.missileCamImpactHoldTimer > 0))
    };
  }

  setDirectUnit(unit) {
    this.directUnit = unit;
    if (this.chaseCamera && unit) {
      this.chaseCamera.setUnit(unit);
      this.latestAimInfo = this.chaseCamera.aimInfo;
    }
  }

  getGunScreenPosition(unit) {
    if (!unit) return null;
    const isAir = (unit.type === 'fighter' || unit.type === 'bomber' || unit.domain === 'air');
    let dirX, dirY, dirZ;

    if (isAir && unit.quaternion) {
      const q = new THREE.Quaternion(unit.quaternion.x, unit.quaternion.y, unit.quaternion.z, unit.quaternion.w);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      dirX = fwd.x;
      dirY = fwd.y;
      dirZ = fwd.z;
    } else {
      const barrelYaw = ((unit.turretYaw !== undefined) ? unit.turretYaw : unit.heading) || 0;
      const barrelPitch = (unit.turretPitch !== undefined) ? unit.turretPitch : (unit.pitch || 0);
      const cosP = Math.cos(barrelPitch);
      const sinP = Math.sin(barrelPitch);
      dirX = Math.sin(barrelYaw) * cosP;
      dirY = sinP;
      dirZ = Math.cos(barrelYaw) * cosP;
    }

    const targetPos = new THREE.Vector3(
      unit.position.x + dirX * 80,
      unit.position.y + (isAir ? 0.3 : 1.2) + dirY * 80,
      unit.position.z + dirZ * 80
    );

    targetPos.project(this.camera);

    const isBehind = (targetPos.z > 1.0);
    const screenX = ((targetPos.x + 1) * 0.5) * window.innerWidth;
    const screenY = ((-targetPos.y + 1) * 0.5) * window.innerHeight;

    return {
      x: screenX,
      y: screenY,
      isBehind
    };
  }

  getFighterLeadIndicator(fighterUnit, gameState) {
    if (!fighterUnit || !gameState) return null;
    const enemies = gameState.getUnits().filter(u => u.team !== fighterUnit.team && u.health > 0);
    if (enemies.length === 0) return null;

    let closestEnemy = null;
    let minDistance = Infinity;
    for (const enemy of enemies) {
      const dist = Math.hypot(
        enemy.position.x - fighterUnit.position.x,
        enemy.position.y - fighterUnit.position.y,
        enemy.position.z - fighterUnit.position.z
      );
      if (dist < minDistance) {
        minDistance = dist;
        closestEnemy = enemy;
      }
    }

    if (!closestEnemy || minDistance > 380) return null;

    const bulletSpeed = (fighterUnit.directControlConfig && fighterUnit.directControlConfig.bulletSpeed) || 180;
    const flightTime = minDistance / bulletSpeed;

    let vx = 0, vy = 0, vz = 0;
    const eSpeed = closestEnemy.speed || 0;
    const ePitch = closestEnemy.pitch || 0;
    const eHeading = closestEnemy.heading || 0;

    if (closestEnemy.type === 'fighter') {
      const cosP = Math.cos(ePitch);
      vx = Math.sin(eHeading) * cosP * eSpeed;
      vy = Math.sin(ePitch) * eSpeed;
      vz = Math.cos(eHeading) * cosP * eSpeed;
    } else {
      vx = Math.sin(eHeading) * eSpeed;
      vy = 0;
      vz = Math.cos(eHeading) * eSpeed;
    }

    const bulletGravity = 9.8;
    const leadX = closestEnemy.position.x + vx * flightTime;
    const leadY = closestEnemy.position.y + (closestEnemy.domain === 'air' ? 0.3 : 1.0) + vy * flightTime + 0.5 * bulletGravity * flightTime * flightTime;
    const leadZ = closestEnemy.position.z + vz * flightTime;

    const leadVec = new THREE.Vector3(leadX, leadY, leadZ);
    leadVec.project(this.camera);

    if (leadVec.z > 1.0) {
      return { visible: false };
    }

    const screenX = ((leadVec.x + 1) * 0.5) * window.innerWidth;
    const screenY = ((-leadVec.y + 1) * 0.5) * window.innerHeight;

    return {
      visible: true,
      x: screenX,
      y: screenY,
      distance: Math.round(minDistance),
      targetName: closestEnemy.name,
      targetId: closestEnemy.id
    };
  }

  _ensureBombGroundMarker() {
    if (this.bombGroundMarker) return this.bombGroundMarker;
    const group = new THREE.Group();
    group.name = 'bombGroundMarker';

    // Outer Reticle Ring
    const ringGeo = new THREE.RingGeometry(0.85, 1.0, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    group.add(ringMesh);

    // Crosshairs
    const chMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const chXGeo = new THREE.PlaneGeometry(2.0, 0.08);
    chXGeo.rotateX(-Math.PI * 0.5);
    const chX = new THREE.Mesh(chXGeo, chMat);
    group.add(chX);

    const chZGeo = new THREE.PlaneGeometry(0.08, 2.0);
    chZGeo.rotateX(-Math.PI * 0.5);
    const chZ = new THREE.Mesh(chZGeo, chMat);
    group.add(chZ);

    group.visible = false;
    this.scene.add(group);
    this.bombGroundMarker = group;
    this.bombGroundMarkerRingMat = ringMat;
    this.bombGroundMarkerChMat = chMat;
    return group;
  }

  getFighterBombImpactPoint(aircraftUnit, gameState) {
    if (!aircraftUnit || !gameState) {
      if (this.bombGroundMarker) this.bombGroundMarker.visible = false;
      return null;
    }
    const activeWeapon = aircraftUnit.getActiveWeapon ? aircraftUnit.getActiveWeapon() : null;
    if (!activeWeapon) {
      if (this.bombGroundMarker) this.bombGroundMarker.visible = false;
      return null;
    }
    const isBomb = (activeWeapon.type === 'bomb' || activeWeapon.category?.includes('bomb'));
    if (!isBomb) {
      if (this.bombGroundMarker) this.bombGroundMarker.visible = false;
      return null;
    }

    const marker = this._ensureBombGroundMarker();

    // Guided Bomb: Compute and display glide footprint
    const isGuidedBomb = (activeWeapon.category === 'guided bomb' || activeWeapon.guidance === 'laser' || activeWeapon.guidance === 'GPS' || activeWeapon.guidance === 'FLIR-TV');
    if (isGuidedBomb) {
      const surfaceUnder = Math.max(0, getTerrainHeight(aircraftUnit.position.x, aircraftUnit.position.z));
      const altClearance = Math.max(10.0, aircraftUnit.position.y - surfaceUnder);
      const acSpd = aircraftUnit.speed || 0;
      const glideRatio = 3.8;
      const footprintRadius = altClearance * glideRatio + acSpd * 12.0;

      const head = aircraftUnit.heading || 0;
      const leadDist = footprintRadius * 0.45;
      const centerX = aircraftUnit.position.x + Math.sin(head) * leadDist;
      const centerZ = aircraftUnit.position.z + Math.cos(head) * leadDist;
      const centerY = Math.max(0, getTerrainHeight(centerX, centerZ));
      const totalTime = (altClearance / 22.0) + (leadDist / Math.max(1.0, acSpd + 40.0));

      if (marker) {
        marker.visible = true;
        marker.position.set(centerX, centerY + 0.20, centerZ);
        marker.scale.set(footprintRadius, 1.0, footprintRadius);
        this.bombGroundMarkerRingMat.color.setHex(0x00f0ff);
        this.bombGroundMarkerChMat.color.setHex(0x00f0ff);
        this.bombGroundMarkerChMat.opacity = 0.40;
      }

      const impactVec = new THREE.Vector3(centerX, centerY, centerZ);
      const dist = Math.round(this.camera.position.distanceTo(impactVec));
      impactVec.project(this.camera);

      if (impactVec.z > 1.0) {
        return { visible: false, isGuided: true, footprintRadius };
      }

      const screenX = ((impactVec.x + 1) * 0.5) * window.innerWidth;
      const screenY = ((-impactVec.y + 1) * 0.5) * window.innerHeight;

      return {
        visible: true,
        isGuided: true,
        footprintRadius: Math.round(footprintRadius),
        x: screenX,
        y: screenY,
        worldX: centerX,
        worldY: centerY,
        worldZ: centerZ,
        distance: dist,
        timeToImpact: totalTime.toFixed(1)
      };
    }

    // Free-Fall Ballistic Bomb: CCIP Numerical Ballistic Fall Simulation
    let dirX, dirY, dirZ;
    if (aircraftUnit.quaternion) {
      const q = aircraftUnit.quaternion;
      const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
      dirX = 2 * (qx * qz + qw * qy);
      dirY = 2 * (qy * qz - qw * qx);
      dirZ = 1 - 2 * (qx * qx + qy * qy);
    } else {
      const cosPitch = Math.cos(aircraftUnit.pitch || 0);
      dirX = Math.sin(aircraftUnit.heading || 0) * cosPitch;
      dirY = Math.sin(aircraftUnit.pitch || 0);
      dirZ = Math.cos(aircraftUnit.heading || 0) * cosPitch;
    }

    // Exact release position from active bomb hardpoint / bay
    const activeHpId = aircraftUnit.activeHardpointId;
    const activeHp = (aircraftUnit.hardpoints && aircraftUnit.hardpoints.find(h => h.id === activeHpId)) ||
                     (aircraftUnit.hardpoints && aircraftUnit.hardpoints.find(h => h.mountType !== 'turret')) ||
                     { offset: { x: 0, y: -0.22, z: -0.35 } };
    const hpOffset = activeHp.localPosition || activeHp.offset || { x: 0, y: -0.22, z: -0.35 };
    const startPos = aircraftUnit.transformLocalOffsetToWorld ?
      aircraftUnit.transformLocalOffsetToWorld(hpOffset) :
      { x: aircraftUnit.position.x, y: aircraftUnit.position.y - 0.22, z: aircraftUnit.position.z };

    let posX = startPos.x;
    let posY = startPos.y;
    let posZ = startPos.z;

    // Aircraft velocity inheritance + downward separation impulse (-2.5 m/s)
    let vx = dirX * (aircraftUnit.speed || 0);
    let vy = dirY * (aircraftUnit.speed || 0) - 2.5;
    let vz = dirZ * (aircraftUnit.speed || 0);

    const bombGravity = 14.0;
    const bombDrag = 0.0008; // Exact matches projectile.js ballistic drag
    const dtStep = 1 / 60; // Identical 60Hz physics timestep
    const maxSteps = 2400; // up to 40.0s fall time (covers up to 4000m altitude)
    let impactFound = false;
    let totalTime = 0;
    let prevX = posX, prevY = posY, prevZ = posZ;

    for (let step = 0; step < maxSteps; step++) {
      prevX = posX;
      prevY = posY;
      prevZ = posZ;

      const curSpd = Math.hypot(vx, vy, vz);
      const dragAcc = bombDrag * curSpd * dtStep;
      vx -= vx * dragAcc;
      vy -= (bombGravity * dtStep + vy * dragAcc);
      vz -= vz * dragAcc;

      posX += vx * dtStep;
      posY += vy * dtStep;
      posZ += vz * dtStep;
      totalTime += dtStep;

      const surfaceH = Math.max(0, getTerrainHeight(posX, posZ));
      if (posY <= surfaceH) {
        const ratio = (prevY !== posY) ? Math.max(0, Math.min(1, (prevY - surfaceH) / (prevY - posY))) : 1;
        posX = prevX + (posX - prevX) * ratio;
        posY = surfaceH;
        posZ = prevZ + (posZ - prevZ) * ratio;
        totalTime -= dtStep * (1 - ratio);
        impactFound = true;
        break;
      }
    }

    if (!impactFound) {
      if (marker) marker.visible = false;
      return null;
    }

    if (marker) {
      marker.visible = true;
      marker.position.set(posX, posY + 0.15, posZ);
      marker.scale.set(4.0, 4.0, 4.0);
      this.bombGroundMarkerRingMat.color.setHex(0xff3b30);
      this.bombGroundMarkerChMat.color.setHex(0xff3b30);
      this.bombGroundMarkerChMat.opacity = 0.85;
    }

    const width = window.innerWidth || 1920;
    const height = window.innerHeight || 1080;
    const centerX = width * 0.5;
    const centerY = height * 0.5;

    const impactVec = new THREE.Vector3(posX, posY, posZ);
    const dist = Math.round(this.camera.position.distanceTo(impactVec));
    impactVec.project(this.camera);

    const isBehind = (impactVec.z > 1.0);
    let rawScreenX = ((impactVec.x + 1) * 0.5) * width;
    let rawScreenY = ((-impactVec.y + 1) * 0.5) * height;

    if (isBehind) {
      rawScreenX = centerX - (rawScreenX - centerX);
      rawScreenY = centerY - (rawScreenY - centerY);
    }

    // Screen boundary margins & protected HUD element exclusions
    const marginX = 64;
    const marginY = 64;
    const isOffScreen = isBehind || rawScreenX < marginX || rawScreenX > width - marginX || rawScreenY < marginY || rawScreenY > height - marginY;

    let finalScreenX = rawScreenX;
    let finalScreenY = rawScreenY;
    let clampAngle = 0;
    let isClamped = false;

    if (isOffScreen) {
      isClamped = true;
      let dx = rawScreenX - centerX;
      let dy = rawScreenY - centerY;
      if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) dy = 1;
      clampAngle = Math.atan2(dy, dx) * (180 / Math.PI);

      const maxDistX = centerX - marginX;
      const maxDistY = centerY - marginY;
      const scale = Math.min(Math.abs(maxDistX / (dx || 0.0001)), Math.abs(maxDistY / (dy || 0.0001)));

      finalScreenX = centerX + dx * scale;
      finalScreenY = centerY + dy * scale;

      // Protected margins: keep clear of top-left telemetry panel (x < 320, y < 240)
      if (finalScreenX < 320 && finalScreenY < 240) {
        if (finalScreenX < finalScreenY * (320 / 240)) {
          finalScreenX = 330;
        } else {
          finalScreenY = 250;
        }
      }
      // Protected margins: keep clear of bottom-right radar minimap (x > width - 240, y > height - 240)
      if (finalScreenX > width - 240 && finalScreenY > height - 240) {
        if (width - finalScreenX < height - finalScreenY) {
          finalScreenX = width - 250;
        } else {
          finalScreenY = height - 250;
        }
      }
    }

    return {
      visible: true,
      isGuided: false,
      isClamped,
      clampAngle,
      x: finalScreenX,
      y: finalScreenY,
      worldX: posX,
      worldY: posY,
      worldZ: posZ,
      distance: dist,
      timeToImpact: totalTime.toFixed(1)
    };
  }

  getOffScreenThreats(playerUnit, gameState) {
    if (!playerUnit || !gameState) return [];
    const threats = [];
    const enemies = gameState.getUnits().filter(u => u.team !== playerUnit.team && u.health > 0);

    const margin = 45;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const centerX = width * 0.5;
    const centerY = height * 0.5;

    for (const enemy of enemies) {
      const pos = new THREE.Vector3(
        enemy.position.x,
        enemy.position.y + (enemy.domain === 'air' ? 1.5 : 2.0),
        enemy.position.z
      );
      const dist = Math.round(this.camera.position.distanceTo(pos));
      pos.project(this.camera);

      const isBehind = (pos.z > 1.0);
      let screenX = ((pos.x + 1) * 0.5) * width;
      let screenY = ((-pos.y + 1) * 0.5) * height;

      if (isBehind) {
        screenX = centerX - (screenX - centerX);
        screenY = centerY - (screenY - centerY);
      }

      const isOffScreen = isBehind || screenX < margin || screenX > width - margin || screenY < margin || screenY > height - margin;

      if (isOffScreen) {
        let dx = screenX - centerX;
        let dy = screenY - centerY;
        const angle = Math.atan2(dy, dx);

        const maxDistX = (width * 0.5) - margin;
        const maxDistY = (height * 0.5) - margin;
        const scale = Math.min(Math.abs(maxDistX / (dx || 0.0001)), Math.abs(maxDistY / (dy || 0.0001)));

        const clampedX = centerX + dx * scale;
        const clampedY = centerY + dy * scale;

        threats.push({
          id: enemy.id,
          name: enemy.name,
          type: enemy.type,
          screenX: clampedX,
          screenY: clampedY,
          angle: angle,
          distance: dist
        });
      }
    }
    return threats;
  }

  getUnitScreenPositions(gameState) {
    if (!gameState || !gameState.getUnits) return [];
    const results = [];
    for (const unit of gameState.getUnits()) {
      if (unit.health <= 0) continue;
      const pos = new THREE.Vector3(
        unit.position.x,
        unit.position.y + (unit.domain === 'air' ? 1.5 : 2.5),
        unit.position.z
      );
      pos.project(this.camera);
      if (pos.z > 1.0) continue; // Behind camera
      const x = ((pos.x + 1) * 0.5) * window.innerWidth;
      const y = ((-pos.y + 1) * 0.5) * window.innerHeight;
      results.push({
        id: unit.id,
        name: unit.name,
        type: unit.type,
        team: unit.team,
        hp: Math.round(unit.health),
        maxHp: unit.maxHp,
        hpPct: Math.round((unit.health / unit.maxHp) * 100),
        screenX: x,
        screenY: y,
        distance: Math.round(this.camera.position.distanceTo(unit.position))
      });
    }
    return results;
  }

  // --- Stage 5D: Combat Visuals, Wrecks, Smoke Screens & Floating Numbers ---

  _spawnFloatingDamageNumber(x, y, z, text, color = '#ffffff', isCrit = false) {
    if (this.floatingNumbers.length > 35) {
      const old = this.floatingNumbers.shift();
      this.floatingNumbersGroup.remove(old.sprite);
      if (old.sprite.material) {
        if (old.sprite.material.map) old.sprite.material.map.dispose();
        old.sprite.material.dispose();
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, 256, 64);
    ctx.font = `bold ${isCrit ? '32px' : '26px'} 'Chakra Petch', 'Segoe UI', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 5;
    ctx.strokeText(text, 128, 32);

    ctx.fillStyle = color;
    ctx.fillText(text, 128, 32);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false
    });
    const sprite = new THREE.Sprite(mat);
    const offsetX = (Math.random() - 0.5) * 1.0;
    const offsetZ = (Math.random() - 0.5) * 1.0;
    sprite.position.set(x + offsetX, y, z + offsetZ);
    const scale = isCrit ? 3.6 : 2.6;
    sprite.scale.set(scale, scale * 0.25, 1);

    this.floatingNumbersGroup.add(sprite);
    this.floatingNumbers.push({
      sprite,
      vy: 2.2,
      life: 0,
      maxLife: 1.1
    });
  }

  _updateFloatingDamageNumbers(dt) {
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const fn = this.floatingNumbers[i];
      fn.life += dt;
      fn.sprite.position.y += fn.vy * dt;
      fn.vy *= 0.94;

      const progress = fn.life / fn.maxLife;
      if (fn.sprite.material) {
        fn.sprite.material.opacity = Math.max(0, 1.0 - progress * progress);
      }

      if (fn.life >= fn.maxLife) {
        this.floatingNumbersGroup.remove(fn.sprite);
        if (fn.sprite.material) {
          if (fn.sprite.material.map) fn.sprite.material.map.dispose();
          fn.sprite.material.dispose();
        }
        this.floatingNumbers.splice(i, 1);
      }
    }
  }

  _createWreckMesh(wreck) {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';

    const charredMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1a,
      roughness: 0.95,
      metalness: 0.1
    });
    const rustMat = new THREE.MeshStandardMaterial({
      color: 0x3d2b1f,
      roughness: 0.85,
      metalness: 0.2
    });

    if (wreck.unitType === 'fighter') {
      const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 5.0), charredMat);
      fuse.rotation.x = 0.12;
      group.add(fuse);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 1.8), rustMat);
      wingL.position.set(-1.8, -0.2, 0.2);
      wingL.rotation.z = -0.3;
      wingL.rotation.y = 0.2;
      group.add(wingL);

      const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.6), charredMat);
      wingR.position.set(1.2, -0.1, -0.2);
      wingR.rotation.z = 0.25;
      group.add(wingR);
    } else if (wreck.unitType === 'ship') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.8, 14.0), charredMat);
      hull.position.y = 0.4;
      group.add(hull);

      const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 3.8), rustMat);
      bridge.position.set(0, 1.8, -1.0);
      bridge.rotation.z = 0.2;
      group.add(bridge);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.2, 6), charredMat);
      mast.position.set(0.3, 3.0, -1.5);
      mast.rotation.z = 0.6;
      group.add(mast);
    } else {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 4.4), charredMat);
      chassis.position.y = 0.55;
      group.add(chassis);

      const turret = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 2.2), rustMat);
      turret.position.set(0.3, 1.3, -0.4);
      turret.rotation.set(0.25, 0.8, 0.35);
      group.add(turret);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.0, 6), charredMat);
      barrel.position.set(0.5, 1.1, 1.2);
      barrel.rotation.x = 0.9;
      barrel.rotation.y = 0.4;
      group.add(barrel);
    }

    return group;
  }

  _updateWrecks(wrecks, dt) {
    const activeIds = new Set();
    for (const w of wrecks) {
      activeIds.add(w.id);
      let mesh = this.wreckMeshes.get(w.id);
      if (!mesh) {
        mesh = this._createWreckMesh(w);
        this.wreckGroup.add(mesh);
        this.wreckMeshes.set(w.id, mesh);
      }

      mesh.position.set(w.position.x, w.position.y, w.position.z);
      if (w.unitType === 'fighter' && w.quaternion) {
        mesh.quaternion.set(w.quaternion.x, w.quaternion.y, w.quaternion.z, w.quaternion.w);
      } else {
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = w.heading || 0;
        mesh.rotation.x = (w.pitch || 0);
        mesh.rotation.z = (w.roll || 0);
      }

      // Smoldering dark smoke from wrecks
      if (Math.random() < 0.28) {
        this._spawnSingleDamagePuff(
          w.position.x + (Math.random() - 0.5) * 1.5,
          w.position.y + 0.8,
          w.position.z + (Math.random() - 0.5) * 1.5,
          'wreck_smoke'
        );
      }
    }

    for (const [id, mesh] of this.wreckMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.wreckGroup.remove(mesh);
        mesh.traverse(child => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) child.material.dispose();
        });
        this.wreckMeshes.delete(id);
      }
    }
  }

  _updateSmokeScreens(smokeScreens, dt) {
    const activeIds = new Set();
    for (const s of smokeScreens) {
      activeIds.add(s.id);
      let group = this.smokeScreenMeshes.get(s.id);
      if (!group) {
        group = new THREE.Group();
        group.position.set(s.x, s.y + 1.5, s.z);
        const smokePuffCount = 7;
        for (let j = 0; j < smokePuffCount; j++) {
          const sphereGeo = new THREE.SphereGeometry(s.radius * 0.45, 10, 10);
          const sphereMat = new THREE.MeshStandardMaterial({
            color: 0xcccccc,
            roughness: 1.0,
            metalness: 0.0,
            transparent: true,
            opacity: 0.62,
            depthWrite: false
          });
          const puff = new THREE.Mesh(sphereGeo, sphereMat);
          const angle = (j / smokePuffCount) * Math.PI * 2;
          const dist = (s.radius * 0.4) * (0.4 + Math.random() * 0.6);
          puff.position.set(Math.cos(angle) * dist, (Math.random() - 0.2) * 1.5, Math.sin(angle) * dist);
          puff.userData = {
            rotSpeed: (Math.random() - 0.5) * 0.4
          };
          group.add(puff);
        }
        this.smokeScreenGroup.add(group);
        this.smokeScreenMeshes.set(s.id, group);
      }

      const lifeRatio = Math.max(0, s.duration / (s.maxDuration || 15.0));
      const targetScale = (1.0 - lifeRatio * 0.2) + 0.2;
      group.scale.setScalar(targetScale);

      for (const puff of group.children) {
        if (puff.userData && puff.userData.rotSpeed) {
          puff.rotation.y += puff.userData.rotSpeed * dt;
        }
        if (puff.material) {
          let alpha = 0.65;
          const elapsed = (s.maxDuration || 15.0) - s.duration;
          if (elapsed < 2.0) {
            alpha = (elapsed / 2.0) * 0.65;
          } else if (s.duration < 4.0) {
            alpha = (s.duration / 4.0) * 0.65;
          }
          puff.material.opacity = Math.max(0, alpha);
        }
      }
    }

    for (const [id, group] of this.smokeScreenMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.smokeScreenGroup.remove(group);
        group.traverse(child => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) child.material.dispose();
        });
        this.smokeScreenMeshes.delete(id);
      }
    }
  }

  _recycleDamagePuff(mesh) {
    if (!mesh) return;
    mesh.visible = false;
    if (this._meshPools.damagePuff.length < 60) {
      this._meshPools.damagePuff.push(mesh);
    }
  }

  /**
   * Appends the cruise missile's live position to its smoke ribbon and puffs volume smoke.
   * The ribbon keeps the last ~400 sample points, so the vertical boost, the pitch-over, the
   * curving cruise and the terminal dive all stay visible in one continuous trail.
   * @param {Object} p - Projectile instance
   * @param {number} dt
   */
  _updateCruiseMissileTrail(p, dt) {
    const MAX_POINTS = 420;
    const SAMPLE_STEP = 8.0; // metres between ribbon points

    let trail = this.cruiseTrails.get(p.id);
    if (!trail) {
      const positions = new Float32Array(MAX_POINTS * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setDrawRange(0, 0);
      const material = new THREE.LineBasicMaterial({
        color: 0xe6e9ec,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      const line = new THREE.Line(geometry, material);
      line.frustumCulled = false;
      this.cruiseTrailGroup.add(line);
      trail = { line, positions, count: 0, last: null, puffTimer: 0 };
      this.cruiseTrails.set(p.id, trail);
    }

    const { x, y, z } = p.position;
    const moved = !trail.last
      ? Infinity
      : Math.hypot(x - trail.last.x, y - trail.last.y, z - trail.last.z);

    if (moved >= SAMPLE_STEP) {
      if (trail.count >= MAX_POINTS) {
        // Drop the oldest point and shift the ring buffer down by one sample.
        trail.positions.copyWithin(0, 3);
        trail.count = MAX_POINTS - 1;
      }
      const i = trail.count * 3;
      trail.positions[i] = x;
      trail.positions[i + 1] = y;
      trail.positions[i + 2] = z;
      trail.count += 1;
      trail.last = { x, y, z };

      const attr = trail.line.geometry.attributes.position;
      attr.needsUpdate = true;
      trail.line.geometry.setDrawRange(0, trail.count);
    }

    trail.puffTimer += dt;
    if (trail.puffTimer >= 0.18 && this._spawnSingleDamagePuff) {
      trail.puffTimer = 0;
      this._spawnSingleDamagePuff(x, y, z, 'cruise_trail');
    }
  }

  /**
   * Releases the smoke ribbon that belonged to a projectile.
   * @param {string} id
   */
  _removeCruiseMissileTrail(id) {
    const trail = this.cruiseTrails.get(id);
    if (!trail) return;
    this.cruiseTrailGroup.remove(trail.line);
    if (trail.line.geometry) trail.line.geometry.dispose();
    if (trail.line.material) trail.line.material.dispose();
    this.cruiseTrails.delete(id);
  }

  _spawnSingleDamagePuff(x, y, z, type = 'smoke') {
    if (this.damagePuffs.length >= 60) {
      const old = this.damagePuffs.shift();
      if (old && old.mesh) {
        this.damagePuffsGroup.remove(old.mesh);
        this._recycleDamagePuff(old.mesh);
      }
    }

    const isFire = (type === 'fire');
    const isWreck = (type === 'wreck_smoke');
    const isCruiseTrail = (type === 'cruise_trail');

    let mesh = this._meshPools.damagePuff.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this._sharedGeos.smokePuffGeo, this._sharedMats.smokeMat.clone());
    }
    mesh.visible = true;
    mesh.scale.set(1, 1, 1);
    if (isFire) {
      mesh.geometry = this._sharedGeos.firePuffGeo;
      mesh.material.color.setHex(Math.random() < 0.5 ? 0xff4500 : 0xffa500);
      mesh.material.opacity = 0.9;
    } else if (isWreck) {
      mesh.geometry = this._sharedGeos.damagePuffWreck;
      mesh.material.color.setHex(0x222222);
      mesh.material.opacity = 0.75;
    } else if (isCruiseTrail) {
      mesh.geometry = this._sharedGeos.smokePuffGeo;
      mesh.material.color.setHex(0xcfd4d8);
      mesh.material.opacity = 0.55;
    } else {
      mesh.geometry = this._sharedGeos.smokePuffGeo;
      mesh.material.color.setHex(0x555555);
      mesh.material.opacity = 0.7;
    }
    mesh.position.set(x, y, z);

    this.damagePuffsGroup.add(mesh);
    this.damagePuffs.push({
      mesh,
      vx: (Math.random() - 0.5) * 0.4,
      vy: isFire ? (1.5 + Math.random() * 1.5) : (1.0 + Math.random() * 1.2),
      vz: (Math.random() - 0.5) * 0.4,
      life: 0,
      maxLife: isCruiseTrail ? 3.5 : (isFire ? 0.6 : (isWreck ? 1.6 : 1.2)),
      growth: isCruiseTrail ? 3.0 : (isFire ? 1.2 : 2.0)
    });
  }

  _updateUnitDamagePuffs(units, dt) {
    for (const unit of units) {
      if (unit.health <= 0) continue;
      const pct = unit.health / unit.maxHp;
      if (pct < 0.5) {
        if (Math.random() < (pct < 0.25 ? 0.35 : 0.18)) {
          const offX = (Math.random() - 0.5) * 0.8;
          const offZ = (Math.random() - 0.5) * 0.8;
          const offY = (unit.domain === 'air' ? 0.2 : 1.2);
          this._spawnSingleDamagePuff(
            unit.position.x + offX,
            unit.position.y + offY,
            unit.position.z + offZ,
            'smoke'
          );
        }
      }
      if (pct < 0.25) {
        if (Math.random() < 0.3) {
          const offX = (Math.random() - 0.5) * 0.6;
          const offZ = (Math.random() - 0.5) * 0.6;
          const offY = (unit.domain === 'air' ? 0.1 : 1.0);
          this._spawnSingleDamagePuff(
            unit.position.x + offX,
            unit.position.y + offY,
            unit.position.z + offZ,
            'fire'
          );
        }
      }
    }

    for (let i = this.damagePuffs.length - 1; i >= 0; i--) {
      const p = this.damagePuffs[i];
      p.life += dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      const progress = p.life / p.maxLife;
      const s = 1.0 + progress * p.growth;
      p.mesh.scale.set(s, s, s);

      if (p.mesh.material) {
        p.mesh.material.opacity = Math.max(0, (1 - progress) * 0.8);
      }

      if (p.life >= p.maxLife) {
        this.damagePuffsGroup.remove(p.mesh);
        this._recycleDamagePuff(p.mesh);
        this.damagePuffs.splice(i, 1);
      }
    }
  }
}
