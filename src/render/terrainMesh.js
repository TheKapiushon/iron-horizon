import * as THREE from 'three';
import { getTerrainHeight, MAP_SIZE, SEA_LEVEL } from '../core/terrain.js';
import { createTerrainDetailMaps } from './terrainTextures.js';

/**
 * Creates 3D island terrain mesh with slope-based biome blending,
 * detail textures, and normal mapping.
 */
export function createTerrainMesh() {
  const meshSize = MAP_SIZE * 1.3;
  const segments = 200;
  const geometry = new THREE.PlaneGeometry(meshSize, meshSize, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  // Set terrain elevations
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    let h = getTerrainHeight(x, z);

    // Deep underwater skirt around the island so terrain edges blend into the abyss
    if (dist > 85.0) {
      const drop = (dist - 85.0) * 1.2;
      h = Math.min(h, -6.0 - drop);
    }
    pos.setY(i, h);
  }

  // Compute normals first so slope can be calculated accurately
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;

  // Natural Biome Palette
  const cDeepWater = new THREE.Color(0x0e2738);
  const cShallowWater = new THREE.Color(0x194556);
  const cBeach = new THREE.Color(0xd2b77d);
  const cGrassLow = new THREE.Color(0x3e742c);  // Realistic darker olive green
  const cGrassMid = new THREE.Color(0x315c22);
  const cCliffRock = new THREE.Color(0x484b4d); // Steep cliff rock
  const cMountainRock = new THREE.Color(0x565c60);
  const cSnow = new THREE.Color(0xdde4ec);

  const tempColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = pos.getY(i);
    const ny = normals.getY(i); // Vertical component of normal (1.0 = flat, 0.0 = sheer cliff)

    // Slope factor: steeper slopes (< 0.78) blend heavily into rock
    const cliffFactor = clamp01((0.82 - ny) / 0.22);

    if (h < -3.5) {
      tempColor.copy(cDeepWater);
    } else if (h < SEA_LEVEL) {
      const t = (h + 3.5) / 3.5;
      tempColor.lerpColors(cDeepWater, cShallowWater, t);
    } else if (h < 1.4) {
      // Shoreline & sandy beach
      const t = (h - SEA_LEVEL) / 1.4;
      tempColor.lerpColors(cBeach, cGrassLow, t * 0.35);
    } else if (h < 6.5) {
      // Lowlands / plains: grass, but cliffs expose rock
      const t = (h - 1.4) / (6.5 - 1.4);
      tempColor.lerpColors(cGrassLow, cGrassMid, t);
      if (cliffFactor > 0.01) {
        tempColor.lerp(cCliffRock, cliffFactor * 0.88);
      }
    } else if (h < 12.0) {
      // Highlands / hills: blend to rocky slopes
      const t = (h - 6.5) / (12.0 - 6.5);
      tempColor.lerpColors(cGrassMid, cMountainRock, Math.max(t, cliffFactor * 0.9));
    } else {
      // Peaks: mountain rock and snow dusting on flatter peaks
      const t = Math.min(1.0, (h - 12.0) / 6.0);
      tempColor.lerpColors(cMountainRock, cSnow, Math.max(0.0, t - cliffFactor * 0.7));
    }

    colors[i * 3] = tempColor.r;
    colors[i * 3 + 1] = tempColor.g;
    colors[i * 3 + 2] = tempColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // Detail textures & normal map with smooth organic noise
  const { detailTexture, normalTexture } = createTerrainDetailMaps();
  if (detailTexture.repeat) detailTexture.repeat.set(16, 16);
  if (normalTexture.repeat) normalTexture.repeat.set(16, 16);
  if (detailTexture) {
    detailTexture.anisotropy = 16;
    detailTexture.wrapS = THREE.RepeatWrapping;
    detailTexture.wrapT = THREE.RepeatWrapping;
  }
  if (normalTexture) {
    normalTexture.anisotropy = 16;
    normalTexture.wrapS = THREE.RepeatWrapping;
    normalTexture.wrapT = THREE.RepeatWrapping;
  }

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTexture,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.88,
    metalness: 0.04,
    flatShading: false
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

function clamp01(v) {
  return Math.max(0.0, Math.min(1.0, v));
}
