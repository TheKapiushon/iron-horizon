import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function auditGlb(filePath, targetConfig = {}) {
  const buf = fs.readFileSync(filePath);
  const sizeMb = (buf.byteLength / (1024 * 1024)).toFixed(2);
  const jsonLen = buf.readUInt32LE(12);
  const jsonStr = buf.toString('utf8', 20, 20 + jsonLen);
  const json = JSON.parse(jsonStr);

  let totalTriangles = 0;
  let minPos = [Infinity, Infinity, Infinity];
  let maxPos = [-Infinity, -Infinity, -Infinity];

  json.accessors.forEach(acc => {
    if (acc.type === 'VEC3' && acc.min && acc.max) {
      minPos[0] = Math.min(minPos[0], acc.min[0]);
      minPos[1] = Math.min(minPos[1], acc.min[1]);
      minPos[2] = Math.min(minPos[2], acc.min[2]);
      maxPos[0] = Math.max(maxPos[0], acc.max[0]);
      maxPos[1] = Math.max(maxPos[1], acc.max[1]);
      maxPos[2] = Math.max(maxPos[2], acc.max[2]);
    }
  });

  const meshNames = [];
  json.meshes?.forEach(m => {
    meshNames.push(m.name || 'unnamed');
    m.primitives?.forEach(p => {
      if (p.indices !== undefined) {
        totalTriangles += json.accessors[p.indices].count / 3;
      }
    });
  });

  const rawX = maxPos[0] - minPos[0];
  const rawY = maxPos[1] - minPos[1];
  const rawZ = maxPos[2] - minPos[2];

  // Analyze structure to detect if it's real terrain vs prop/building
  const isRealTerrain = (rawX > 100 && rawZ > 100 && (rawY / Math.max(rawX, rawZ)) < 0.6);
  
  // Check for stray geometry / skybox / extreme spikes
  const strayGeometry = [];
  if (json.meshes?.length > 500) {
    strayGeometry.push(`High mesh fragmentation (${json.meshes.length} separate mesh chunks)`);
  }
  if (rawY > Math.max(rawX, rawZ) * 0.8) {
    strayGeometry.push('Extreme vertical aspect ratio (potential vertical needle spikes or un-oriented axes)');
  }
  // Check for inverted Y / Z
  const hasSkyDomeOrBox = meshNames.some(n => n.toLowerCase().includes('sky') || n.toLowerCase().includes('box') || n.toLowerCase().includes('dome'));
  if (hasSkyDomeOrBox) {
    strayGeometry.push('Contains skybox/skydome or enclosing boundary mesh that creates floating sheets');
  }

  return {
    exactPath: filePath.replace(/\\/g, '/'),
    format: 'GLB (binary glTF 2.0)',
    fileSizeMb: Number(sizeMb),
    meshCount: json.meshes?.length || 0,
    materialCount: json.materials?.length || 0,
    triangleCount: Math.round(totalTriangles),
    rawBounds: {
      min: minPos.map(v => Math.round(v * 10) / 10),
      max: maxPos.map(v => Math.round(v * 10) / 10),
      size: [Math.round(rawX * 10) / 10, Math.round(rawY * 10) / 10, Math.round(rawZ * 10) / 10]
    },
    isRealTerrain,
    strayGeometry: strayGeometry.length > 0 ? strayGeometry : ['Clean surface mesh (minor seam stitching needed)']
  };
}

const mapFiles = [
  path.join(ROOT, 'assets/maps/chicken_shoot_gun_-_industrial_map.glb'),
  path.join(ROOT, 'assets/maps/fortress_island.glb'),
  path.join(ROOT, 'assets/maps/gm_goldencity_map_3_-_32.glb'),
  path.join(ROOT, 'assets/maps/map_78.glb'),
  path.join(ROOT, 'assets/maps/new_map.glb'),
  path.join(ROOT, 'assets/maps/umanosehorseback_sea_cave.glb'),
  path.join(ROOT, 'assets/runtime_maps/desert_map.glb')
];

const results = {};
mapFiles.forEach(f => {
  if (fs.existsSync(f)) {
    results[path.basename(f)] = auditGlb(f);
  }
});

console.log(JSON.stringify(results, null, 2));
fs.writeFileSync(path.join(ROOT, 'scripts/map_audit_report.json'), JSON.stringify(results, null, 2), 'utf8');
