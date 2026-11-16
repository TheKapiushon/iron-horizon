import fs from 'fs';
import path from 'path';

const MODELS_ROOT = 'D:/IronHorizon/assets/models';

function parseGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 12) return { error: 'File too small' };
  
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) { // "glTF"
    return { error: 'Not a GLB file (invalid magic: 0x' + magic.toString(16) + ')' };
  }
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  
  let offset = 12;
  let json = null;
  let binBuffer = null;

  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkType === 0x4E4F534A) { // JSON
      const jsonStr = buf.toString('utf8', offset, offset + chunkLength);
      json = JSON.parse(jsonStr);
    } else if (chunkType === 0x004E4942) { // BIN
      binBuffer = buf.subarray(offset, offset + chunkLength);
    }
    offset += chunkLength;
  }

  if (!json) return { error: 'No JSON chunk found' };

  // Calculate triangle count, vertex count
  let totalTriangles = 0;
  let totalVertices = 0;
  const accessors = json.accessors || [];
  const meshes = json.meshes || [];
  const nodes = json.nodes || [];
  const materials = json.materials || [];
  const textures = json.textures || [];
  const images = json.images || [];

  for (const mesh of meshes) {
    for (const prim of (mesh.primitives || [])) {
      if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (posAcc) totalVertices += (posAcc.count || 0);
      }
      if (prim.indices !== undefined) {
        const indAcc = accessors[prim.indices];
        if (indAcc) {
          const mode = prim.mode !== undefined ? prim.mode : 4; // default TRIANGLES
          if (mode === 4) {
            totalTriangles += Math.floor(indAcc.count / 3);
          } else if (mode === 5) { // TRIANGLE_STRIP
            totalTriangles += Math.max(0, indAcc.count - 2);
          } else if (mode === 6) { // TRIANGLE_FAN
            totalTriangles += Math.max(0, indAcc.count - 2);
          }
        }
      } else if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (posAcc) {
          const mode = prim.mode !== undefined ? prim.mode : 4;
          if (mode === 4) totalTriangles += Math.floor(posAcc.count / 3);
        }
      }
    }
  }

  // Check missing or external textures
  const externalImages = [];
  const brokenTextures = [];
  images.forEach((img, idx) => {
    if (img.uri) {
      if (img.uri.startsWith('data:')) {
        // embedded base64
      } else {
        const imgPath = path.resolve(path.dirname(filePath), img.uri);
        if (!fs.existsSync(imgPath)) {
          brokenTextures.push(img.uri);
        } else {
          externalImages.push(img.uri);
        }
      }
    }
  });

  // Calculate model bounding box across all POSITION accessors
  let globalMin = [Infinity, Infinity, Infinity];
  let globalMax = [-Infinity, -Infinity, -Infinity];

  for (const mesh of meshes) {
    for (const prim of (mesh.primitives || [])) {
      if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (posAcc && posAcc.min && posAcc.max) {
          for (let i = 0; i < 3; i++) {
            if (posAcc.min[i] < globalMin[i]) globalMin[i] = posAcc.min[i];
            if (posAcc.max[i] > globalMax[i]) globalMax[i] = posAcc.max[i];
          }
        }
      }
    }
  }

  const dx = globalMax[0] - globalMin[0];
  const dy = globalMax[1] - globalMin[1];
  const dz = globalMax[2] - globalMin[2];

  // Analyze node names and separable parts
  const nodeNames = nodes.map(n => n.name || '').filter(Boolean);
  const meshNames = meshes.map(m => m.name || '').filter(Boolean);

  // Categorize separable parts
  const parts = {
    landingGear: [],
    bayDoors: [],
    turret: [],
    gunBarrel: [],
    radar: [],
    rotorPropeller: [],
    missilesCanisters: [],
    pylons: [],
    flapsAilerons: []
  };

  const gearRegex = /(gear|wheel|tire|strut|chassis|atterrisseur|train)/i;
  const bayRegex = /(bay|door|trap|porte|soute)/i;
  const turretRegex = /(turret|tourelle|tower|turr)/i;
  const barrelRegex = /(barrel|gun|cannon|canon|tube|muzzle)/i;
  const radarRegex = /(radar|dish|antenna|ant|dome)/i;
  const rotorRegex = /(rotor|prop|propeller|blade|helice)/i;
  const missileRegex = /(missile|rocket|canister|launcher|pod|torpedo)/i;
  const pylonRegex = /(pylon|rail|rack|support)/i;
  const flapRegex = /(flap|aileron|rudder|elevator|slat|spoiler|elevon|gouverne)/i;

  nodeNames.forEach(name => {
    if (gearRegex.test(name)) parts.landingGear.push(name);
    if (bayRegex.test(name)) parts.bayDoors.push(name);
    if (turretRegex.test(name)) parts.turret.push(name);
    if (barrelRegex.test(name)) parts.gunBarrel.push(name);
    if (radarRegex.test(name)) parts.radar.push(name);
    if (rotorRegex.test(name)) parts.rotorPropeller.push(name);
    if (missileRegex.test(name)) parts.missilesCanisters.push(name);
    if (pylonRegex.test(name)) parts.pylons.push(name);
    if (flapRegex.test(name)) parts.flapsAilerons.push(name);
  });

  const isFused = nodes.length <= 2 && meshes.length <= 1;

  return {
    version,
    totalLength,
    fileSize: fs.statSync(filePath).size,
    triangleCount: totalTriangles,
    vertexCount: totalVertices,
    materialCount: materials.length,
    materials: materials.map(m => m.name || 'unnamed'),
    textureCount: textures.length,
    imageCount: images.length,
    brokenTextures,
    externalImages,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    nodeNames,
    meshNames,
    parts,
    isFused,
    bbox: {
      min: globalMin,
      max: globalMax,
      size: [dx, dy, dz]
    }
  };
}

function scanDir(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanDir(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.glb')) {
      results.push(fullPath);
    }
  }
  return results;
}

const allFiles = scanDir(MODELS_ROOT);
console.log(`Found ${allFiles.length} GLB models in ${MODELS_ROOT}`);

const summary = [];

for (const f of allFiles) {
  const relPath = path.relative(MODELS_ROOT, f).replace(/\\/g, '/');
  const parts = relPath.split('/');
  const country = parts[0];
  const forceRaw = parts[1] || '';
  let force = 'Unknown';
  let category = 'Unknown';

  if (forceRaw.includes('AntiAir')) {
    force = 'Air Defense';
    category = 'SAM / Anti-Air';
  } else if (forceRaw.includes('Bomber')) {
    force = 'Air';
    category = 'Strategic Bomber';
  } else if (forceRaw.includes('Fighter')) {
    force = 'Air';
    category = parts[2] ? `Fighter (${parts[2]})` : 'Fighter';
  } else if (forceRaw.includes('Navy')) {
    force = 'Sea';
    category = parts[2] ? `Navy (${parts[2]})` : 'Navy';
  } else if (forceRaw.includes('Tank')) {
    force = 'Land';
    category = 'Tank';
  }

  const analysis = parseGLB(f);
  summary.push({
    country,
    force,
    category,
    relPath,
    fileName: path.basename(f),
    ...analysis
  });
}

fs.writeFileSync('scripts/model_audit_raw.json', JSON.stringify(summary, null, 2));
console.log('Saved raw audit data to scripts/model_audit_raw.json');
