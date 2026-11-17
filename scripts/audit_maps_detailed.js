import fs from 'fs';
import path from 'path';

const mapsDir = 'D:/IronHorizon/assets/maps';
const runtimeMapsDir = 'D:/IronHorizon/public/models/maps';

const mapFiles = [
  { rawFile: 'chicken_shoot_gun_-_industrial_map.glb', runtimeFile: 'industrial_airbase.glb', mapId: 'industrial_airbase' },
  { rawFile: 'fortress_island.glb', runtimeFile: 'fortress_island.glb', mapId: 'fortress_island' },
  { rawFile: 'gm_goldencity_map_3_-_32.glb', runtimeFile: 'golden_city.glb', mapId: 'golden_city' },
  { rawFile: 'map_78.glb', runtimeFile: 'sector_78.glb', mapId: 'sector_78' },
  { rawFile: 'new_map.glb', runtimeFile: 'desert_map.glb', mapId: 'desert_outpost' },
  { rawFile: 'umanosehorseback_sea_cave.glb', runtimeFile: 'sea_cave.glb', mapId: 'sea_cave' }
];

function parseGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) {
    throw new Error('Not a GLB file: ' + filePath);
  }
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  const chunk0Length = buf.readUInt32LE(12);
  const chunk0Type = buf.readUInt32LE(16);
  const jsonBuf = buf.slice(20, 20 + chunk0Length);
  const gltf = JSON.parse(jsonBuf.toString('utf8'));
  return { gltf, totalLength, fileSize: buf.length };
}

const mapsConfig = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));

console.log('=== MAPS DETAILED AUDIT ===\n');

const auditResults = [];

for (const item of mapFiles) {
  const rawPath = path.join(mapsDir, item.rawFile);
  const runtimePath = path.join(runtimeMapsDir, item.runtimeFile);

  const rawExists = fs.existsSync(rawPath);
  const runtimeExists = fs.existsSync(runtimePath);

  let rawSize = rawExists ? fs.statSync(rawPath).size : 0;
  let runtimeSize = runtimeExists ? fs.statSync(runtimePath).size : 0;

  const rawParsed = rawExists ? parseGLB(rawPath) : null;
  const gltf = rawParsed.gltf;

  const assetExtras = gltf.asset?.extras || {};
  const author = assetExtras.author || 'Unknown';
  const license = assetExtras.license || 'Missing';
  const title = assetExtras.title || item.rawFile;

  let triangleCount = 0;
  let meshCount = gltf.meshes?.length || 0;
  let nodeCount = gltf.nodes?.length || 0;
  let materialCount = gltf.materials?.length || 0;
  let textureCount = gltf.textures?.length || 0;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  if (gltf.meshes) {
    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives) {
        if (prim.indices !== undefined && gltf.accessors) {
          const acc = gltf.accessors[prim.indices];
          triangleCount += Math.floor((acc.count || 0) / 3);
        } else if (prim.attributes?.POSITION !== undefined && gltf.accessors) {
          const acc = gltf.accessors[prim.attributes.POSITION];
          triangleCount += Math.floor((acc.count || 0) / 3);
        }

        if (prim.attributes?.POSITION !== undefined && gltf.accessors) {
          const posAcc = gltf.accessors[prim.attributes.POSITION];
          if (posAcc.min && posAcc.max) {
            minX = Math.min(minX, posAcc.min[0]);
            minY = Math.min(minY, posAcc.min[1]);
            minZ = Math.min(minZ, posAcc.min[2]);
            maxX = Math.max(maxX, posAcc.max[0]);
            maxY = Math.max(maxY, posAcc.max[1]);
            maxZ = Math.max(maxZ, posAcc.max[2]);
          }
        }
      }
    }
  }

  const rawWidth = (maxX - minX);
  const rawHeight = (maxY - minY);
  const rawDepth = (maxZ - minZ);

  // Mesh/node inspection: terrain vs props
  const nodeNames = (gltf.nodes || []).map(n => n.name || '').filter(Boolean);
  const terrainNodes = nodeNames.filter(n => /terrain|ground|land|landscape|island|mountain|floor|sand|dirt|rock/i.test(n));
  const propNodes = nodeNames.filter(n => /prop|building|house|tree|crane|hangar|road|pier|fence|tower|light|barrel/i.test(n));

  const mapConfig = mapsConfig.maps.find(m => m.id === item.mapId) || {};
  const gameScale = mapConfig.scale || 1.0;
  const scaledWidth = (rawWidth * gameScale).toFixed(1);
  const scaledHeight = (rawHeight * gameScale).toFixed(1);
  const scaledDepth = (rawDepth * gameScale).toFixed(1);

  auditResults.push({
    mapId: item.mapId,
    name: mapConfig.name || title,
    nameFa: mapConfig.nameFa || '',
    rawFile: item.rawFile,
    runtimeFile: item.runtimeFile,
    format: 'GLB (binary glTF 2.0)',
    rawSizeMB: (rawSize / (1024 * 1024)).toFixed(2),
    runtimeSizeMB: (runtimeSize / (1024 * 1024)).toFixed(2),
    compressionRatio: ((1 - runtimeSize / rawSize) * 100).toFixed(1) + '%',
    triangleCount,
    meshCount,
    nodeCount,
    materialCount,
    textureCount,
    rawBounds: {
      min: [minX.toFixed(1), minY.toFixed(1), minZ.toFixed(1)],
      max: [maxX.toFixed(1), maxY.toFixed(1), maxZ.toFixed(1)],
      dimensions: [rawWidth.toFixed(1), rawHeight.toFixed(1), rawDepth.toFixed(1)]
    },
    gameScale,
    scaledDimensions: [scaledWidth, scaledHeight, scaledDepth],
    seaLevel: mapConfig.seaLevel,
    bases: mapConfig.bases ? Object.keys(mapConfig.bases) : [],
    staticTargetsCount: (mapConfig.bases?.player?.airfield?.structures?.length || 0) +
                        (mapConfig.bases?.player?.ground?.structures?.length || 0) +
                        (mapConfig.bases?.player?.naval?.structures?.length || 0) +
                        (mapConfig.bases?.enemy?.airfield?.structures?.length || 0) +
                        (mapConfig.bases?.enemy?.ground?.structures?.length || 0) +
                        (mapConfig.bases?.enemy?.naval?.structures?.length || 0),
    terrainNodesCount: terrainNodes.length,
    propNodesCount: propNodes.length,
    nodeNamesSample: nodeNames.slice(0, 8),
    author,
    title,
    license,
    licenseMissing: license === 'Missing'
  });
}

fs.writeFileSync('D:/IronHorizon/scripts/maps_audit_summary.json', JSON.stringify(auditResults, null, 2));
console.log(JSON.stringify(auditResults, null, 2));
