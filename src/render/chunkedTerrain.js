/**
 * Iron Horizon - Clean Chunked Heightfield Terrain Generator & Renderer
 * 
 * Replaces messy raw GLTF polygon soup with an authoritative, chunked,
 * LOD-ready heightfield terrain mesh with smooth analytical normals and
 * natural slope/height-based vertex coloring.
 */

import * as THREE from 'three';
import { getTerrainHeight, getActiveTerrainMap } from '../core/terrain.js';

export class ChunkedTerrainManager {
  constructor(mapConfig, options = {}) {
    this.mapConfig = mapConfig || getActiveTerrainMap() || {};
    this.chunksX = options.chunksX || 4; // 4x4 grid of chunks = 16 chunks
    this.chunksZ = options.chunksZ || 4;
    this.segmentsPerChunk = options.segmentsPerChunk || 64; // 64x64 quads per chunk
    
    const size = this.mapConfig.size || { width: 6400, depth: 6400 };
    this.totalWidth = size.width || 6400;
    this.totalDepth = size.depth || 6400;
    
    this.chunkWidth = this.totalWidth / this.chunksX;
    this.chunkDepth = this.totalDepth / this.chunksZ;
    
    this.minX = -this.totalWidth * 0.5;
    this.minZ = -this.totalDepth * 0.5;

    this.group = new THREE.Group();
    this.group.name = `chunked_terrain_${this.mapConfig.id || 'default'}`;
    this.chunks = [];

    this._buildTerrain();
  }

  _buildTerrain() {
    const mapId = this.mapConfig.id || 'desert_outpost';
    const isIsland = mapId === 'fortress_island' || mapId === 'sea_cave';
    const isIndustrial = mapId === 'industrial_airbase';
    const isUrban = mapId === 'golden_city';
    const isCanyon = mapId === 'sector_78';

    let cDeepSea, cShallowSea, cBeach, cPlains, cRockSlope, cCliff, cMountainPeak;

    if (isIsland) {
      cDeepSea = new THREE.Color(0x0a1e2d);
      cShallowSea = new THREE.Color(0x154252);
      cBeach = new THREE.Color(0xdfca9e);
      cPlains = new THREE.Color(0x4a6b36); // Lush green island grass
      cRockSlope = new THREE.Color(0x46423c);
      cCliff = new THREE.Color(0x322e2a);
      cMountainPeak = new THREE.Color(0x262422);
    } else if (isIndustrial) {
      cDeepSea = new THREE.Color(0x181818);
      cShallowSea = new THREE.Color(0x282828);
      cBeach = new THREE.Color(0x757778);
      cPlains = new THREE.Color(0x5a5d60); // Paved concrete / gravel
      cRockSlope = new THREE.Color(0x444648);
      cCliff = new THREE.Color(0x323436);
      cMountainPeak = new THREE.Color(0x242628);
    } else if (isUrban) {
      cDeepSea = new THREE.Color(0x1a2630);
      cShallowSea = new THREE.Color(0x2a3a46);
      cBeach = new THREE.Color(0x8a847a);
      cPlains = new THREE.Color(0x566848); // Green city turf & paved flats
      cRockSlope = new THREE.Color(0x545048);
      cCliff = new THREE.Color(0x3e3a34);
      cMountainPeak = new THREE.Color(0x2d2b26);
    } else if (isCanyon) {
      cDeepSea = new THREE.Color(0x26160e);
      cShallowSea = new THREE.Color(0x3d2516);
      cBeach = new THREE.Color(0xd29864);
      cPlains = new THREE.Color(0xb86c3a); // Terracotta red canyon floor
      cRockSlope = new THREE.Color(0x8c4626);
      cCliff = new THREE.Color(0x612812);
      cMountainPeak = new THREE.Color(0x421808);
    } else {
      // Default: desert_outpost (Sinai Gulf)
      cDeepSea = new THREE.Color(0x0e2636);
      cShallowSea = new THREE.Color(0x1a4a60);
      cBeach = new THREE.Color(0xd6b47c);
      cPlains = new THREE.Color(0xc29961);
      cRockSlope = new THREE.Color(0x855f41);
      cCliff = new THREE.Color(0x524337);
      cMountainPeak = new THREE.Color(0x3e3630);
    }

    const hasWater = this.mapConfig.hasWater !== false && this.mapConfig.seaLevel !== null && this.mapConfig.seaLevel !== undefined;
    const seaLevel = hasWater ? this.mapConfig.seaLevel : -999.0;
    const outerRadius = (this.totalWidth * 0.5) * 0.88; // 2816m for 6400m map

    const sharedMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: false
    });

    for (let cz = 0; cz < this.chunksZ; cz++) {
      for (let cx = 0; cx < this.chunksX; cx++) {
        const chunkMinX = this.minX + cx * this.chunkWidth;
        const chunkMinZ = this.minZ + cz * this.chunkDepth;

        const geometry = new THREE.PlaneGeometry(
          this.chunkWidth,
          this.chunkDepth,
          this.segmentsPerChunk,
          this.segmentsPerChunk
        );
        geometry.rotateX(-Math.PI * 0.5);

        const pos = geometry.attributes.position;
        const count = pos.count;
        const colors = new Float32Array(count * 3);
        const normals = geometry.attributes.normal;

        let chunkMinY = Infinity;
        let chunkMaxY = -Infinity;

        // Step 1: Set vertex elevations from authoritative getTerrainHeight
        for (let i = 0; i < count; i++) {
          const localX = pos.getX(i);
          const localZ = pos.getZ(i);

          const worldX = chunkMinX + this.chunkWidth * 0.5 + localX;
          const worldZ = chunkMinZ + this.chunkDepth * 0.5 + localZ;

          let h = getTerrainHeight(worldX, worldZ);

          // Seamless seabed skirt around outer world perimeter for water maps
          if (hasWater) {
            const dist = Math.hypot(worldX, worldZ);
            if (dist > outerRadius) {
              const drop = (dist - outerRadius) * 0.18;
              h = Math.min(h, (seaLevel - 15.0) - drop);
            }
          }

          pos.setY(i, h);

          if (h < chunkMinY) chunkMinY = h;
          if (h > chunkMaxY) chunkMaxY = h;
        }

        // Step 2: Compute smooth analytical normals directly from getTerrainHeight
        // This guarantees 100% seam-free continuous normals across all chunk boundaries!
        const normEps = 2.0;
        for (let i = 0; i < count; i++) {
          const localX = pos.getX(i);
          const localZ = pos.getZ(i);
          const worldX = chunkMinX + this.chunkWidth * 0.5 + localX;
          const worldZ = chunkMinZ + this.chunkDepth * 0.5 + localZ;

          const hE = getTerrainHeight(worldX + normEps, worldZ);
          const hW = getTerrainHeight(worldX - normEps, worldZ);
          const hN = getTerrainHeight(worldX, worldZ + normEps);
          const hS = getTerrainHeight(worldX, worldZ - normEps);

          const dx = (hE - hW) / (2.0 * normEps);
          const dz = (hN - hS) / (2.0 * normEps);
          const len = Math.hypot(-dx, 1.0, -dz);

          const nx = -dx / len;
          const ny = 1.0 / len;
          const nz = -dz / len;

          normals.setXYZ(i, nx, ny, nz);

          // Step 3: Natural slope and elevation-based vertex coloring
          const h = pos.getY(i);
          const slope = 1.0 - ny; // 0 = flat, 1 = vertical cliff

          let col = new THREE.Color();

          if (hasWater && h < seaLevel - 8.0) {
            col.copy(cDeepSea);
          } else if (hasWater && h < seaLevel - 0.5) {
            const t = (h - (seaLevel - 8.0)) / 7.5;
            col.lerpColors(cDeepSea, cShallowSea, t);
          } else if (hasWater && h < seaLevel + 3.0) {
            // Shoreline sand meets water seamlessly
            col.copy(cBeach);
          } else if (slope > 0.42) {
            col.copy(cCliff);
          } else if (slope > 0.22) {
            const t = (slope - 0.22) / 0.20;
            col.lerpColors(cRockSlope, cCliff, t);
          } else if (h > 180.0) {
            const t = Math.min(1.0, (h - 180.0) / 100.0);
            col.lerpColors(cRockSlope, cMountainPeak, t);
          } else {
            const baseH = hasWater ? 3.0 : 10.0;
            const t = Math.min(1.0, Math.max(0.0, (h - baseH) / 60.0));
            col.lerpColors(cBeach, cPlains, Math.min(1.0, t * 1.5));
          }

          colors[i * 3] = col.r;
          colors[i * 3 + 1] = col.g;
          colors[i * 3 + 2] = col.b;
        }

        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        if (geometry.computeBoundsTree) {
          try { geometry.computeBoundsTree(); } catch (_) {}
        }

        const chunkMesh = new THREE.Mesh(geometry, sharedMaterial);
        chunkMesh.name = `terrain_chunk_${cx}_${cz}`;
        chunkMesh.position.set(chunkMinX + this.chunkWidth * 0.5, 0, chunkMinZ + this.chunkDepth * 0.5);
        chunkMesh.receiveShadow = true;
        chunkMesh.castShadow = false; // Terrain only receives shadows; eliminates 130k vertex rasterization in shadow passes
        chunkMesh.frustumCulled = true;

        chunkMesh.userData = {
          chunkX: cx,
          chunkZ: cz,
          minY: chunkMinY,
          maxY: chunkMaxY,
          worldRadius: Math.hypot(this.chunkWidth * 0.5, this.chunkDepth * 0.5),
          isLargeTerrain: true,
          isTerrainChunk: true
        };

        this.chunks.push(chunkMesh);
        this.group.add(chunkMesh);
      }
    }
  }

  getGroup() {
    return this.group;
  }

  dispose() {
    this.chunks.forEach(mesh => {
      if (mesh.geometry) mesh.geometry.dispose();
    });
    this.chunks = [];
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
  }
}

/**
 * Creates clean chunked terrain for the active map.
 * @param {Object} mapConfig
 * @returns {THREE.Group}
 */
export function createChunkedTerrain(mapConfig) {
  const manager = new ChunkedTerrainManager(mapConfig);
  return manager.getGroup();
}
