import * as THREE from 'three';
import { getTerrainHeight, ISLAND_RADIUS } from '../core/terrain.js';

/**
 * Creates instanced environmental props (Trees, Rocks) scattered organically
 * across the island terrain.
 */
export function createInstancedProps() {
  const group = new THREE.Group();
  group.name = 'instancedProps';

  // ----------------------------------------------------
  // 1. Instanced Trees (Conifers / Pine trees)
  // ----------------------------------------------------
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.26, 1.2, 5);
  trunkGeo.translate(0, 0.6, 0);

  const foliageGeo1 = new THREE.ConeGeometry(1.2, 2.0, 6);
  foliageGeo1.translate(0, 2.0, 0);

  const foliageGeo2 = new THREE.ConeGeometry(0.9, 1.6, 6);
  foliageGeo2.translate(0, 3.0, 0);

  // Merge into single tree geometry
  const treeGeo = new THREE.BufferGeometry();
  // Simple compound geometry: foliage + trunk
  const mergedFoliage = new THREE.ConeGeometry(1.3, 3.2, 6);
  mergedFoliage.translate(0, 2.2, 0);

  const treeMat = new THREE.MeshStandardMaterial({
    color: 0x22491e, // Deep forest pine
    roughness: 0.85,
    metalness: 0.05,
    flatShading: true
  });

  const treeCount = 140;
  const treeMesh = new THREE.InstancedMesh(mergedFoliage, treeMat, treeCount);
  treeMesh.castShadow = true;
  treeMesh.receiveShadow = true;
  treeMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  // ----------------------------------------------------
  // 2. Instanced Rocks (Granite boulders)
  // ----------------------------------------------------
  const rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
  // Slightly deform vertices for organic rock asymmetry
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const noise = 1.0 + (Math.sin(vx * 4.0) * Math.cos(vz * 4.0)) * 0.18;
    rPos.setXYZ(i, vx * noise, vy * (0.75 + Math.random() * 0.3), vz * noise);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x51565a, // Natural slate grey
    roughness: 0.90,
    metalness: 0.12,
    flatShading: true
  });

  const rockCount = 90;
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  // ----------------------------------------------------
  // Scatter Props Across Island
  // ----------------------------------------------------
  const dummy = new THREE.Object3D();
  let treesPlaced = 0;
  let rocksPlaced = 0;

  // Pseudo-random deterministic placement
  for (let i = 0; i < 600; i++) {
    const angle = (i * 1.6180339887) * Math.PI * 2;
    const r = 12 + Math.sqrt(i / 600) * (ISLAND_RADIUS - 10);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    const h = getTerrainHeight(x, z);

    // Compute approximate slope
    const hE = getTerrainHeight(x + 1.0, z);
    const hW = getTerrainHeight(x - 1.0, z);
    const hN = getTerrainHeight(x, z + 1.0);
    const hS = getTerrainHeight(x, z - 1.0);
    const slope = Math.hypot((hE - hW) * 0.5, (hN - hS) * 0.5);

    // Trees: flat/moderate green elevations (h between 2.0 and 9.5, slope < 0.6)
    if (h > 1.8 && h < 9.0 && slope < 0.55 && treesPlaced < treeCount) {
      dummy.position.set(x, h - 0.2, z);
      const scale = 0.7 + (Math.sin(i * 13) * 0.5 + 0.5) * 0.6;
      dummy.scale.set(scale, scale * (0.9 + Math.random() * 0.3), scale);
      dummy.rotation.y = angle * 2.5;
      dummy.rotation.x = (Math.random() - 0.5) * 0.1;
      dummy.rotation.z = (Math.random() - 0.5) * 0.1;
      dummy.updateMatrix();

      treeMesh.setMatrixAt(treesPlaced, dummy.matrix);
      treesPlaced++;
    }
    // Rocks: along slopes, ridges, and rocky shoulders
    else if (h > 3.0 && h < 17.0 && rocksPlaced < rockCount) {
      dummy.position.set(x, h - 0.3, z);
      const scale = 0.6 + (Math.cos(i * 17) * 0.5 + 0.5) * 0.9;
      dummy.scale.set(scale * 1.2, scale * 0.8, scale);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      dummy.updateMatrix();

      rockMesh.setMatrixAt(rocksPlaced, dummy.matrix);
      rocksPlaced++;
    }
  }

  treeMesh.instanceMatrix.needsUpdate = true;
  rockMesh.instanceMatrix.needsUpdate = true;

  group.add(treeMesh);
  group.add(rockMesh);

  return group;
}
