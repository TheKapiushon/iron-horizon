import * as THREE from 'three';
import { MAP_SIZE, SEA_LEVEL, getWaterHeight, getActiveTerrainMap, MAP_HEIGHT_GRIDS } from '../core/terrain.js';
import desertHeightsData from '../../data/desert_map_heights.json' assert { type: 'json' };

const depthTextureCache = new Map();

function getOrCreateMapDepthTexture(mapId, grid) {
  if (depthTextureCache.has(mapId)) {
    return depthTextureCache.get(mapId);
  }
  if (!grid || !grid.heights) return null;
  let minElev = Infinity, maxElev = -Infinity;
  for (let i = 0; i < grid.heights.length; i++) {
    const h = grid.heights[i];
    if (h < minElev) minElev = h;
    if (h > maxElev) maxElev = h;
  }
  const tex = createMapDepthTexture(grid, minElev, maxElev);
  depthTextureCache.set(mapId, { texture: tex, minElev, maxElev });
  return { texture: tex, minElev, maxElev };
}

function createMapDepthTexture(grid, minElev, maxElev) {
  if (typeof document === 'undefined') return new THREE.Texture();
  if (!grid || !grid.heights) return null;
  const size = grid.gridRes || 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const range = (maxElev - minElev) || 1.0;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const h = grid.heights[z * size + x];
      const norm = Math.max(0.0, Math.min(1.0, (h - minElev) / range));
      const val = Math.round(norm * 255);
      const idx = (z * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Creates a procedural seamless normal map for water micro-ripples.
 */
function createWaterNormalTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Generate multi-octave Perlin-like wave heights
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const ny = (y / size) * Math.PI * 2;
      let h = Math.sin(nx * 3) * Math.cos(ny * 3) * 0.5;
      h += Math.sin(nx * 7 + 1.2) * Math.cos(ny * 5 - 0.8) * 0.25;
      h += Math.sin(nx * 13 - ny * 11) * 0.15;
      heights[y * size + x] = h;
    }
  }

  // Sobel filter to create normal map
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (heights[y * size + xp] - heights[y * size + xm]) * 2.5;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * 2.5;

      const len = Math.hypot(dx, dy, 1.0);
      const nx = (-dx / len) * 0.5 + 0.5;
      const ny = (-dy / len) * 0.5 + 0.5;
      const nz = (1.0 / len) * 0.5 + 0.5;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(nx * 255);
      data[idx + 1] = Math.round(ny * 255);
      data[idx + 2] = Math.round(nz * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Creates a normalized 2D elevation texture from precomputed GLB desert height grid
 * for accurate real-time GPU water depth queries and shoreline foam blending.
 */
function createDesertDepthTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const g = desertHeightsData;
  if (!g || !g.heights) return null;
  const size = g.gridRes || 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const minElev = -40.0;
  const maxElev = 130.0;
  const range = maxElev - minElev;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const h = g.heights[z * size + x];
      const norm = Math.max(0.0, Math.min(1.0, (h - minElev) / range));
      const val = Math.round(norm * 255);
      const idx = (z * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Stage 7C - Endless Open Ocean System with Grid Snapping,
 * Multi-layer LOD waves, dynamic depth-based shoreline gradient,
 * and seamless horizon sky fog fading.
 */
export class Sea {
  constructor() {
    // Vast 10km x 10km endless ocean plane centered around the action
    this.seaSize = 10000;
    this.segments = 180;
    this.geometry = new THREE.PlaneGeometry(this.seaSize, this.seaSize, this.segments, this.segments);
    this.geometry.rotateX(-Math.PI / 2);

    const g = desertHeightsData || {};
    const initialDepth = getOrCreateMapDepthTexture('desert_outpost', g);
    this.normalTexture = createWaterNormalTexture();
    this.depthTexture = initialDepth ? initialDepth.texture : new THREE.Texture();

    this.uniforms = {
      uTime: { value: 0 },
      uNormalMap: { value: this.normalTexture },
      uDepthMap: { value: this.depthTexture },
      uUseDepthMap: { value: 1.0 }, // 1.0 = GLB height grid, 0.0 = procedural island
      uDepthMapMin: { value: new THREE.Vector2(g.minX || -3200, g.minZ || -3200) },
      uDepthMapMax: { value: new THREE.Vector2(g.maxX || 3200, g.maxZ || 3200) },
      uElevationRange: { value: new THREE.Vector2(initialDepth?.minElev || -93.1, initialDepth?.maxElev || 312.7) },
      uSeaLevel: { value: SEA_LEVEL },
      uSunDir: { value: new THREE.Vector3(70, 95, 60).normalize() },
      uSunColor: { value: new THREE.Color(0xfff6dc) },
      uDeepColor: { value: new THREE.Color(0x081724) },       // Realistic dark deep navy
      uShallowColor: { value: new THREE.Color(0x0b353e) },    // Deep teal/coastal tone
      uTurquoiseColor: { value: new THREE.Color(0x13545c) },  // Shallow shoreline turquoise
      uSkyColor: { value: new THREE.Color(0x6e8fae) },        // Atmospheric sky reflection
      uFoamColor: { value: new THREE.Color(0xe2edf2) },
      uCameraPos: { value: new THREE.Vector3() },
      uFogHorizonDist: { value: 3600.0 },                     // Horizon fade distance
      uWaveHeightMult: { value: 1.0 },                        // Weather wave multiplier (Stage 7E)
      uWindFoam: { value: 0.15 },                             // Whitecap foam on wave crests
      uRainStrength: { value: 0.0 },                          // Surface rain ripples
      uShipWakes: { value: [
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0)
      ] }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        uniform float uTime;
        uniform vec3 uCameraPos;
        uniform float uWaveHeightMult;
        uniform float uSeaLevel;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        varying float vCamDist;
        varying float vWaveElev;

        // Shared Wave parameters matching core getWaterHeight()
        const float k1 = 0.285;
        const vec2 dir1 = vec2(0.707, 0.707);
        const float w1 = 1.4;
        const float a1 = 0.25;

        const float k2 = 0.571;
        const vec2 dir2 = vec2(0.382, 0.924);
        const float w2 = 1.9;
        const float a2 = 0.15;

        const float k3 = 1.047;
        const vec2 dir3 = vec2(-0.500, 0.866);
        const float w3 = 2.5;
        const float a3 = 0.08;

        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          float camDist = length(worldPos.xz - uCameraPos.xz);
          vCamDist = camDist;

          // Level Of Detail (LOD) wave attenuation
          float lodWaveFactor = clamp(1.0 - (camDist - 350.0) / 2200.0, 0.0, 1.0);

          float phase1 = dot(worldPos.xz, dir1) * k1 - uTime * w1;
          float phase2 = dot(worldPos.xz, dir2) * k2 - uTime * w2;
          float phase3 = dot(worldPos.xz, dir3) * k3 - uTime * w3;

          float baseWave = sin(phase1) * a1 + (sin(phase2) * a2 + sin(phase3) * a3) * lodWaveFactor;
          float waveHeight = baseWave * uWaveHeightMult;
          worldPos.y = uSeaLevel + waveHeight;
          vWaveElev = waveHeight;

          // Analytical surface normal from wave derivatives
          float dHdx = (cos(phase1) * a1 * (dir1.x * k1) +
                       (cos(phase2) * a2 * (dir2.x * k2) +
                        cos(phase3) * a3 * (dir3.x * k3)) * lodWaveFactor) * uWaveHeightMult;

          float dHdz = (cos(phase1) * a1 * (dir1.y * k1) +
                       (cos(phase2) * a2 * (dir2.y * k2) +
                        cos(phase3) * a3 * (dir3.y * k3)) * lodWaveFactor) * uWaveHeightMult;

          vNormal = normalize(vec3(-dHdx, 1.0, -dHdz));
          vWorldPos = worldPos.xyz;

          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uNormalMap;
        uniform sampler2D uDepthMap;
        uniform float uUseDepthMap;
        uniform vec2 uDepthMapMin;
        uniform vec2 uDepthMapMax;
        uniform vec2 uElevationRange;
        uniform float uSeaLevel;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uTurquoiseColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFoamColor;
        uniform vec3 uCameraPos;
        uniform float uFogHorizonDist;
        uniform float uWaveHeightMult;
        uniform float uWindFoam;
        uniform float uRainStrength;
        uniform vec4 uShipWakes[4];

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        varying float vCamDist;
        varying float vWaveElev;

        void main() {
          vec3 viewDir = normalize(uCameraPos - vWorldPos);

          // Multi-layer scrolling normal maps at two distinct scales
          vec2 uv1 = vWorldPos.xz * 0.045 + vec2(uTime * 0.015, uTime * 0.010);
          vec2 uv2 = vWorldPos.xz * 0.110 - vec2(uTime * 0.012, uTime * 0.020);

          vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
          vec3 ripple = normalize(n1.xzy * 0.6 + n2.xzy * 0.4);

          // Rain ripples perturbation when rainy / storming
          if (uRainStrength > 0.05) {
            vec2 rUv1 = vWorldPos.xz * 0.42;
            float rip1 = sin(length(fract(rUv1) - 0.5) * 26.0 - uTime * 9.5);
            vec2 rUv2 = (vWorldPos.xz + vec2(13.4, 37.1)) * 0.68;
            float rip2 = sin(length(fract(rUv2) - 0.5) * 30.0 - uTime * 11.2);
            vec3 rainNormal = vec3(rip1 * 0.14 + rip2 * 0.08, 0.0, rip2 * 0.14 - rip1 * 0.08);
            ripple = normalize(ripple + rainNormal * (uRainStrength * 0.45));
          }

          // LOD Ripple fade with distance to prevent high-frequency specular noise
          float rippleLod = clamp(1.0 - (vCamDist - 250.0) / 1600.0, 0.0, 1.0);
          vec3 normal = normalize(vNormal + ripple * (0.35 * rippleLod));

          // Fresnel reflection (Schlick approximation)
          float NdotV = max(0.0, dot(viewDir, normal));
          float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.0);

          // Real-time Terrain Depth Calculation
          float waterDepth = 25.0; // Default deep ocean
          if (uUseDepthMap > 0.5) {
            vec2 mapUv = (vWorldPos.xz - uDepthMapMin) / (uDepthMapMax - uDepthMapMin);
            if (mapUv.x >= 0.0 && mapUv.x <= 1.0 && mapUv.y >= 0.0 && mapUv.y <= 1.0) {
              float normElev = texture2D(uDepthMap, mapUv).r;
              float terrainY = normElev * (uElevationRange.y - uElevationRange.x) + uElevationRange.x;
              waterDepth = max(0.0, uSeaLevel - terrainY);
            }
          } else {
            // Procedural Island radial depth calculation (island radius 80m, elevation drops smoothly into sea)
            float distToCenter = length(vWorldPos.xz);
            float terrainY = (distToCenter < 80.0) ? (80.0 - distToCenter) * 0.15 : -(distToCenter - 80.0) * 0.25;
            waterDepth = max(0.0, uSeaLevel - terrainY);
          }

          // Coastal Depth-based Gradient:
          // 0m - 3.5m: Shallow shoreline turquoise
          // 3.5m - 12m: Deep coastal teal
          // > 12m: Realistic dark deep navy
          float shallowT = clamp(waterDepth / 3.5, 0.0, 1.0);
          vec3 shoreColor = mix(uTurquoiseColor, uShallowColor, shallowT);
          float deepT = clamp((waterDepth - 3.5) / 10.0, 0.0, 1.0);
          vec3 baseWaterCol = mix(shoreColor, uDeepColor, deepT);

          // Realistic Soft Shoreline Foam where terrain meets the water
          float shoreFoam = 0.0;
          if (waterDepth < 1.2 && waterDepth > 0.04) {
            float foamBand = smoothstep(1.2, 0.05, waterDepth) * 0.42;
            float wavePulse = 0.60 + 0.40 * sin(uTime * 2.8 + vWorldPos.x * 0.35 + vWorldPos.z * 0.25);
            shoreFoam = foamBand * wavePulse;
          }

          // Windy wave crest whitecap foam
          float crestFoam = 0.0;
          if (uWindFoam > 0.01) {
            float crestThreshold = 0.28 * max(1.0, uWaveHeightMult);
            if (vWaveElev > crestThreshold) {
              float foamNoise = texture2D(uNormalMap, vWorldPos.xz * 0.18 + vec2(uTime * 0.02, uTime * 0.01)).r;
              float crestBand = smoothstep(crestThreshold, crestThreshold + 0.35, vWaveElev);
              crestFoam = crestBand * smoothstep(0.40, 0.72, foamNoise) * (uWindFoam * 0.45);
            }
          }

          // Dynamic Ship Wakes
          float wakeFoam = 0.0;
          for (int i = 0; i < 4; i++) {
            if (uShipWakes[i].w > 0.5) {
              vec2 shipPos = uShipWakes[i].xy;
              float shipSpeed = uShipWakes[i].z;
              float d = length(vWorldPos.xz - shipPos);
              if (d < 22.0 && shipSpeed > 0.5) {
                float trail = smoothstep(20.0, 1.5, d) * (shipSpeed / 5.0);
                wakeFoam += trail * 0.70;
              }
            }
          }

          float totalFoam = clamp(shoreFoam + crestFoam + wakeFoam, 0.0, 1.0);

          // Specular Sun Glitter Highlight
          vec3 halfVec = normalize(uSunDir + viewDir);
          float NdotH = max(0.0, dot(normal, halfVec));
          float sunSpecular = pow(NdotH, 180.0) * 2.6 + pow(NdotH, 28.0) * 0.32;

          // Sky Reflection via Fresnel
          vec3 finalCol = mix(baseWaterCol, uSkyColor, fresnel * 0.82);

          // Add Sun Glitter
          finalCol += uSunColor * sunSpecular;

          // Add Soft Shoreline Foam & Ship Wakes
          finalCol = mix(finalCol, uFoamColor, totalFoam * 0.90);

          // Procedural drifting cloud shadow across water
          float cUvX = (vWorldPos.x + uTime * 4.5) * 0.0022;
          float cUvZ = (vWorldPos.z + uTime * 3.2) * 0.0022;
          float cloudNoise = sin(cUvX * 3.14) * cos(cUvZ * 3.14) * 0.5 + 0.5;
          float cloudShadow = smoothstep(0.55, 0.85, cloudNoise);
          finalCol = mix(finalCol, finalCol * 0.74, cloudShadow * 0.42);

          // Atmospheric Horizon Fade: smoothly blends ocean into the sky
          // so that no hard ocean border or edge is ever visible
          float horizonT = clamp(pow(vCamDist / uFogHorizonDist, 2.5), 0.0, 1.0);
          vec3 horizonHazeCol = mix(vec3(0.64, 0.76, 0.88), uSkyColor, 0.6);
          finalCol = mix(finalCol, horizonHazeCol, horizonT * 0.96);

          // Water transparency: clear near beach, opaque in deep water / horizon
          float alpha = mix(mix(0.80, 0.98, deepT), 1.0, horizonT);

          gl_FragColor = vec4(finalCol, alpha);
        }
      `,
      transparent: true,
      depthWrite: false
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.y = SEA_LEVEL;
    this.mesh.receiveShadow = true;
  }

  /**
   * Set active map depth context
   */
  setMap(mapConfig) {
    if (!mapConfig) return;
    const isGlb = mapConfig.id === 'desert_outpost';
    this.uniforms.uUseDepthMap.value = isGlb ? 1.0 : 0.0;
    this.uniforms.uSeaLevel.value = mapConfig.seaLevel !== undefined ? mapConfig.seaLevel : SEA_LEVEL;
    this.mesh.position.y = this.uniforms.uSeaLevel.value;

    // Horizon fog distance scales with map size
    if (isGlb) {
      this.uniforms.uFogHorizonDist.value = 4200.0;
    } else {
      this.uniforms.uFogHorizonDist.value = 550.0;
    }
  }

  update(time, camera, gameState) {
    this.uniforms.uTime.value = time;
    if (camera) {
      this.uniforms.uCameraPos.value.copy(camera.position);

      // Grid Snapping: ocean plane moves with the camera/active unit
      // Snapping to 10m grid ensures zero wave swimming or crawling
      const snap = 10.0;
      this.mesh.position.x = Math.floor(camera.position.x / snap) * snap;
      this.mesh.position.z = Math.floor(camera.position.z / snap) * snap;
      this.mesh.position.y = this.uniforms.uSeaLevel.value;
    }

    // Update ship wake uniforms from game state
    if (gameState && gameState.getUnits) {
      const ships = gameState.getUnits().filter(u => u.domain === 'sea' && u.health > 0);
      for (let i = 0; i < 4; i++) {
        const uWake = this.uniforms.uShipWakes.value[i];
        if (i < ships.length) {
          const s = ships[i];
          const wakeFactor = (s.wakeScale !== undefined ? s.wakeScale : 1.2);
          uWake.set(s.position.x, s.position.z, (s.speed || 0) * wakeFactor, 1.0);
        } else {
          uWake.set(0, 0, 0, 0);
        }
      }
    }
  }

  setMap(activeMap) {
    if (!activeMap) return;
    const seaLvl = activeMap.seaLevel !== undefined ? activeMap.seaLevel : SEA_LEVEL;
    this.uniforms.uSeaLevel.value = seaLvl;
    this.mesh.position.y = seaLvl;

    const grid = MAP_HEIGHT_GRIDS ? MAP_HEIGHT_GRIDS[activeMap.id] : null;
    if (grid && grid.heights) {
      const depthData = getOrCreateMapDepthTexture(activeMap.id, grid);
      if (depthData) {
        this.uniforms.uUseDepthMap.value = 1.0;
        this.uniforms.uDepthMap.value = depthData.texture;
        this.uniforms.uDepthMapMin.value.set(grid.minX, grid.minZ);
        this.uniforms.uDepthMapMax.value.set(grid.maxX, grid.maxZ);
        this.uniforms.uElevationRange.value.set(depthData.minElev, depthData.maxElev);
      }
    } else {
      this.uniforms.uUseDepthMap.value = 0.0;
    }
  }

  setSunDirection(dir, color) {
    if (dir) this.uniforms.uSunDir.value.copy(dir).normalize();
    if (color) this.uniforms.uSunColor.value.copy(color);
  }

  setSkyColor(color) {
    if (color) this.uniforms.uSkyColor.value.copy(color);
  }

  setWaterColors(colors = {}) {
    if (!colors) return;
    if (colors.deepColorHex !== undefined) this.uniforms.uDeepColor.value.setHex(colors.deepColorHex);
    else if (colors.deepColor) this.uniforms.uDeepColor.value.copy(colors.deepColor);

    if (colors.shallowColorHex !== undefined) this.uniforms.uShallowColor.value.setHex(colors.shallowColorHex);
    else if (colors.shallowColor) this.uniforms.uShallowColor.value.copy(colors.shallowColor);

    if (colors.turquoiseColorHex !== undefined) this.uniforms.uTurquoiseColor.value.setHex(colors.turquoiseColorHex);
    else if (colors.turquoiseColor) this.uniforms.uTurquoiseColor.value.copy(colors.turquoiseColor);

    if (colors.skyColorHex !== undefined) this.uniforms.uSkyColor.value.setHex(colors.skyColorHex);
    else if (colors.skyColor) this.uniforms.uSkyColor.value.copy(colors.skyColor);

    if (colors.foamColorHex !== undefined) this.uniforms.uFoamColor.value.setHex(colors.foamColorHex);
    else if (colors.foamColor) this.uniforms.uFoamColor.value.copy(colors.foamColor);
  }

  setWeather(weatherConfig) {
    if (!weatherConfig) return;
    if (weatherConfig.waveHeightMult !== undefined) {
      this.uniforms.uWaveHeightMult.value = weatherConfig.waveHeightMult;
    }
    if (weatherConfig.windSpeed !== undefined) {
      this.uniforms.uWindFoam.value = Math.min(1.0, weatherConfig.windSpeed * 0.26);
    }
    if (weatherConfig.rainStrength !== undefined) {
      this.uniforms.uRainStrength.value = weatherConfig.rainStrength;
    }
    if (weatherConfig.water) {
      this.setWaterColors(weatherConfig.water);
    }
  }

  setQuality(level) {
    this.quality = level;
    if (level === 'low') {
      this.uniforms.uWaveHeightMult.value = 0.6;
      this.uniforms.uWindFoam.value = 0.0;
    } else if (level === 'medium') {
      this.uniforms.uWaveHeightMult.value = 1.0;
      this.uniforms.uWindFoam.value = 0.15;
    } else {
      this.uniforms.uWaveHeightMult.value = 1.25;
      this.uniforms.uWindFoam.value = 0.30;
    }
  }
}
