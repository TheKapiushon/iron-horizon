import fs from 'fs';
import path from 'path';
import gltfPipeline from 'gltf-pipeline';

const { processGlb } = gltfPipeline;

const ASSETS_MODELS_ROOT = 'D:/IronHorizon/assets/models';
const RUNTIME_ASSETS_ROOT = 'D:/IronHorizon/assets/runtime_models';
const RUNTIME_PUBLIC_ROOT = 'D:/IronHorizon/public/models/runtime';
const MODELS_JSON_PATH = 'D:/IronHorizon/data/models.json';

// Target dimensions for in-game gameplay scale (matching existing Fighter.glb, Tank.glb, Ship.glb, SAMs)
const CLASS_TARGET_SPECS = {
  fighter: {
    targetLength: 3.8, // in-game length in meters
    targetSpan: 2.6,
    defaultGroundOffset: 0.12,
    defaultWaterlineOffset: 0.0
  },
  bomber: {
    targetLength: 12.0, // 3.1x fighter length
    targetSpan: 13.5,
    defaultGroundOffset: 0.35,
    defaultWaterlineOffset: 0.0
  },
  tank: {
    targetLength: 6.8, // matches Tank.glb (Leopard 2)
    targetWidth: 3.4,
    defaultGroundOffset: 0.08,
    defaultWaterlineOffset: 0.0
  },
  sam: {
    targetLength: 7.8, // matches sam_s400 / sam_patriot
    targetWidth: 2.8,
    defaultGroundOffset: 0.08,
    defaultWaterlineOffset: 0.0
  },
  carrier: {
    targetLength: 75.0, // Majestic capital ship
    targetWidth: 18.0,
    defaultGroundOffset: 0.0,
    defaultWaterlineOffset: 1.2
  },
  cruiser: {
    targetLength: 52.0,
    targetWidth: 7.5,
    defaultGroundOffset: 0.0,
    defaultWaterlineOffset: 0.8
  },
  destroyer: {
    targetLength: 32.0, // matches Ship.glb (Destroyer)
    targetWidth: 4.2,
    defaultGroundOffset: 0.0,
    defaultWaterlineOffset: 0.45
  },
  frigate: {
    targetLength: 26.0,
    targetWidth: 3.8,
    defaultGroundOffset: 0.0,
    defaultWaterlineOffset: 0.40
  },
  corvette: {
    targetLength: 20.0,
    targetWidth: 3.2,
    defaultGroundOffset: 0.0,
    defaultWaterlineOffset: 0.35
  }
};

// Real-world reference dimensions database
const REAL_WORLD_SPECS = {
  'tu-160.glb': { name: 'Tupolev Tu-160 Blackjack', classKey: 'bomber', realL: 54.1, realW: 55.7, realH: 13.1 },
  'tu-22.glb': { name: 'Tupolev Tu-22M3 Backfire', classKey: 'bomber', realL: 42.4, realW: 34.3, realH: 11.1 },
  'tu-95.glb': { name: 'Tupolev Tu-95 Bear', classKey: 'bomber', realL: 46.2, realW: 50.1, realH: 12.1 },
  'mig-21.glb': { name: 'MiG-21bis Fishbed', classKey: 'fighter', realL: 14.1, realW: 7.2, realH: 4.1 },
  'mig-23.glb': { name: 'MiG-23UB Flogger', classKey: 'fighter', realL: 16.7, realW: 14.0, realH: 4.8 },
  'Mig-29.glb': { name: 'MiG-29 Fulcrum', classKey: 'fighter', realL: 17.3, realW: 11.4, realH: 4.7 },
  'Su-27.glb': { name: 'Su-27 Flanker', classKey: 'fighter', realL: 21.9, realW: 14.7, realH: 5.9 },
  'Su-35.glb': { name: 'Su-35 Flanker-E', classKey: 'fighter', realL: 21.9, realW: 15.3, realH: 5.9 },
  'Su-57.glb': { name: 'Su-57 Felon', classKey: 'fighter', realL: 20.1, realW: 14.1, realH: 4.6 },
  'b-52.glb': { name: 'B-52H Stratofortress', classKey: 'bomber', realL: 48.5, realW: 56.4, realH: 12.4 },
  'B1.glb': { name: 'B-1B Lancer', classKey: 'bomber', realL: 44.5, realW: 41.8, realH: 10.4 },
  'B2.glb': { name: 'B-2 Spirit', classKey: 'bomber', realL: 21.0, realW: 52.4, realH: 5.2 },
  'F-4.glb': { name: 'F-4 Phantom II', classKey: 'fighter', realL: 19.2, realW: 11.7, realH: 5.0 },
  'F-5.glb': { name: 'F-5 Tiger II', classKey: 'fighter', realL: 14.4, realW: 8.1, realH: 4.0 },
  'F-15.glb': { name: 'F-15 Eagle', classKey: 'fighter', realL: 19.4, realW: 13.0, realH: 5.6 },
  'F-16.glb': { name: 'F-16 Fighting Falcon', classKey: 'fighter', realL: 15.0, realW: 10.0, realH: 4.9 },
  'F-18.glb': { name: 'F/A-18 Hornet', classKey: 'fighter', realL: 17.1, realW: 12.3, realH: 4.7 },
  'F-22.glb': { name: 'F-22 Raptor', classKey: 'fighter', realL: 18.9, realW: 13.6, realH: 5.1 },
  'F-35.glb': { name: 'F-35 Lightning II', classKey: 'fighter', realL: 15.7, realW: 10.7, realH: 4.4 },
  'charles_de_gaulle_aircraft_carrier.glb': { name: 'Charles de Gaulle Aircraft Carrier', classKey: 'carrier', realL: 261.5, realW: 64.4, realH: 60.0 },
  'kirov-class_cruiser.glb': { name: 'Kirov-class Battlecruiser', classKey: 'cruiser', realL: 252.0, realW: 28.5, realH: 59.0 },
  'sovremenny-class_destroyer.glb': { name: 'Sovremenny-class Destroyer', classKey: 'destroyer', realL: 156.0, realW: 17.3, realH: 42.0 },
  'steregushchiy_class_corvette.glb': { name: 'Steregushchiy-class Corvette', classKey: 'corvette', realL: 104.5, realW: 13.0, realH: 25.0 },
  'uss_nimitz_cvn-68_aircraft_carrier.glb': { name: 'USS Nimitz (CVN-68)', classKey: 'carrier', realL: 332.8, realW: 76.8, realH: 73.0 },
  'Brandenburg_class_frigate.glb': { name: 'Brandenburg-class Frigate', classKey: 'frigate', realL: 139.0, realW: 16.7, realH: 35.0 },
  'Makin-Island.glb': { name: 'USS Makin Island (Duplicate Destroyer)', classKey: 'destroyer', realL: 110.0, realW: 11.0, realH: 28.0 },
  'Roose-type-054a_class_frigate.glb': { name: 'Type 054A Frigate', classKey: 'frigate', realL: 134.0, realW: 16.0, realH: 35.0 },
  'russian_tank_kv-122_prototype.glb': { name: 'KV-122 Heavy Tank Prototype', classKey: 'tank', realL: 6.75, realW: 3.25, realH: 2.7 },
  'russian_tank_kv-1s.glb': { name: 'KV-1S Heavy Tank', classKey: 'tank', realL: 6.75, realW: 3.25, realH: 2.64 },
  'russian_tank_kv1_up-_armored.glb': { name: 'KV-1 Ekranami Heavy Tank', classKey: 'tank', realL: 6.75, realW: 3.32, realH: 2.71 },
  'chieftain_mk-5.glb': { name: 'Chieftain Mk 5 Main Battle Tank', classKey: 'tank', realL: 7.5, realW: 3.5, realH: 2.9 },
  'is-7_heavy_tank.glb': { name: 'IS-7 Heavy Tank', classKey: 'tank', realL: 7.4, realW: 3.44, realH: 2.48 },
  't29_heavy_tank.glb': { name: 'T29 Heavy Tank', classKey: 'tank', realL: 7.6, realW: 3.8, realH: 3.2 },
  's-400.glb': { name: 'S-400 Triumf TEL (5P85TE2)', classKey: 'sam', realL: 13.5, realW: 3.1, realH: 3.8 },
  'Patriot.glb': { name: 'MIM-104 Patriot M901 TEL', classKey: 'sam', realL: 10.0, realW: 2.8, realH: 3.6 }
};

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

function parseGLB(buf) {
  let offset = 12;
  let json = null;
  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkType === 0x4E4F534A) {
      json = JSON.parse(buf.toString('utf8', offset, offset + chunkLength));
      break;
    }
    offset += chunkLength;
  }
  return json;
}

function computeStats(json) {
  const accessors = json.accessors || [];
  const meshes = json.meshes || [];
  const nodes = json.nodes || [];

  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  let totalTriangles = 0;

  for (const mesh of meshes) {
    for (const prim of (mesh.primitives || [])) {
      if (prim.indices !== undefined) {
        const ind = accessors[prim.indices];
        if (ind) totalTriangles += Math.floor(ind.count / 3);
      }
      if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const pos = accessors[prim.attributes.POSITION];
        if (pos && pos.min && pos.max) {
          for (let i = 0; i < 3; i++) {
            if (pos.min[i] < min[i]) min[i] = pos.min[i];
            if (pos.max[i] > max[i]) max[i] = pos.max[i];
          }
        }
      }
    }
  }

  const dx = max[0] - min[0];
  const dy = max[1] - min[1];
  const dz = max[2] - min[2];
  const center = [ (min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2 ];

  return { min, max, dx, dy, dz, center, totalTriangles, nodes };
}

function computeNormalization(fileName, stats) {
  const spec = REAL_WORLD_SPECS[fileName] || { classKey: 'fighter', realL: 15.0, realW: 10.0, realH: 4.5 };
  const target = CLASS_TARGET_SPECS[spec.classKey] || CLASS_TARGET_SPECS.fighter;

  const dx = stats.dx;
  const dy = stats.dy;
  const dz = stats.dz;

  // Find longest dimension of the model to anchor metric scaling
  const maxDim = Math.max(dx, dy, dz);

  let rotX = 0, rotY = 0, rotZ = 0;

  if (['F-35.glb', 'F-15.glb', 'F-18.glb', 'F-4.glb', 'Mig-29.glb', 'Su-35.glb', 'Su-57.glb', 'mig-21.glb'].includes(fileName)) {
    // Length is along +X -> rotate -90 deg around Y
    rotY = -Math.PI * 0.5;
  } else if (fileName === 'F-16.glb') {
    // Length is along Y in F-16 model, Up is Z -> rotate +90 deg around X
    rotX = Math.PI * 0.5;
  } else if (fileName === 'b-52.glb' || fileName === 'tu-160.glb') {
    // Length along +X
    rotY = -Math.PI * 0.5;
  } else if (fileName === 'Patriot.glb' || fileName === 'Brandenburg_class_frigate.glb') {
    rotX = -Math.PI * 0.5;
    rotY = -Math.PI * 0.5;
  } else if (fileName === 'uss_nimitz_cvn-68_aircraft_carrier.glb') {
    rotY = -Math.PI * 0.5;
  }

  const scale = Number((target.targetLength / maxDim).toFixed(6));

  const pivot = [
    Number((-stats.center[0]).toFixed(3)),
    Number((-stats.center[1]).toFixed(3)),
    Number((-stats.center[2]).toFixed(3))
  ];

  return {
    scale,
    rotation: [rotX, rotY, rotZ],
    pivot,
    groundOffset: target.defaultGroundOffset,
    waterlineOffset: target.defaultWaterlineOffset,
    targetLength: target.targetLength
  };
}

function buildNodeMap(fileName, nodes) {
  const nodeNames = nodes.map(n => n.name || '').filter(Boolean);
  const map = {
    landingGear: [],
    bayDoors: [],
    turret: null,
    gunBarrel: null,
    radar: null,
    rotors: [],
    missiles: []
  };

  const gearRegex = /(gear|wheel|tire|strut|chassis|atterrisseur|train)/i;
  const bayRegex = /(bay|door|trap|porte|soute)/i;
  const turretRegex = /(turret|tourelle|tower|turr|bashnya)/i;
  const barrelRegex = /(barrel|gun|cannon|canon|tube|muzzle|stvol|pushka)/i;
  const radarRegex = /(radar|dish|antenna|ant|dome)/i;
  const rotorRegex = /(rotor|prop|propeller|blade|helice)/i;
  const missileRegex = /(missile|rocket|canister|launcher|pod|torpedo)/i;

  nodeNames.forEach(name => {
    if (gearRegex.test(name)) map.landingGear.push(name);
    if (bayRegex.test(name)) map.bayDoors.push(name);
    if (turretRegex.test(name) && !map.turret) map.turret = name;
    if (barrelRegex.test(name) && !map.gunBarrel) map.gunBarrel = name;
    if (radarRegex.test(name) && !map.radar) map.radar = name;
    if (rotorRegex.test(name)) map.rotors.push(name);
    if (missileRegex.test(name)) map.missiles.push(name);
  });

  if (fileName === 'chieftain_mk-5.glb') {
    map.turret = 'Object_2';
    map.gunBarrel = 'Object_5';
  } else if (fileName === 's-400.glb') {
    map.missiles = ['SM_S400_VarA_01_01_Rockets_4_1', 'SM_S400_VarA_01_01_Rockets_4.001_0'];
    map.turret = 'SM_S400_VarA_01_01_Rockets_4_1';
  } else if (fileName === 'F-35.glb') {
    map.landingGear = ['noseGear_45', 'leftGear_51', 'rightGear_57'];
    map.bayDoors = ['leftNoseDoor_21', 'rightNoseDoor_22', 'leftDoor_25', 'rightDoor_26', 'topLiftDoor_29'];
  } else if (fileName === 'F-22.glb') {
    map.landingGear = ['wheel_lf.child.001_0', 'gear_rm1_19', 'gear_lm1_20'];
    map.bayDoors = ['door_dside_f_14', 'door_hatch_r_16', 'door_hatch_l_17'];
  } else if (fileName === 'b-52.glb') {
    map.rotors = ['EngineBlades_0'];
  }

  const hasSeparable = Boolean(
    map.landingGear.length > 0 ||
    map.bayDoors.length > 0 ||
    map.turret ||
    map.gunBarrel ||
    map.radar ||
    map.rotors.length > 0 ||
    map.missiles.length > 0
  );

  return { nodeMap: map, hasSeparableParts: hasSeparable };
}

async function main() {
  console.log('=== Building Runtime Models with Precision Normalization ===');
  const allFiles = scanDir(ASSETS_MODELS_ROOT);
  fs.mkdirSync(RUNTIME_ASSETS_ROOT, { recursive: true });
  fs.mkdirSync(RUNTIME_PUBLIC_ROOT, { recursive: true });

  const modelsCatalog = {};
  let totalOriginalBytes = 0;
  let totalCompressedBytes = 0;

  for (let i = 0; i < allFiles.length; i++) {
    const srcFile = allFiles[i];
    const rel = path.relative(ASSETS_MODELS_ROOT, srcFile).replace(/\\/g, '/');
    const segs = rel.split('/');
    const country = segs[0];
    const fileName = path.basename(srcFile);
    const id = fileName.replace(/\.glb$/i, '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');

    const destAsset = path.join(RUNTIME_ASSETS_ROOT, rel);
    const destPublic = path.join(RUNTIME_PUBLIC_ROOT, rel);

    fs.mkdirSync(path.dirname(destAsset), { recursive: true });
    fs.mkdirSync(path.dirname(destPublic), { recursive: true });

    const rawBuf = fs.readFileSync(srcFile);
    totalOriginalBytes += rawBuf.length;

    const json = parseGLB(rawBuf);
    const stats = computeStats(json);
    const norm = computeNormalization(fileName, stats);
    const { nodeMap, hasSeparableParts } = buildNodeMap(fileName, stats.nodes);

    let compressedBuf = rawBuf;
    try {
      const res = await processGlb(rawBuf, {
        dracoOptions: { compressionLevel: 7 }
      });
      compressedBuf = res.glb;
    } catch (err) {
      console.warn(`[Warning] Draco compression skipped for ${fileName}: ${err.message}`);
    }

    totalCompressedBytes += compressedBuf.length;
    fs.writeFileSync(destAsset, compressedBuf);
    fs.writeFileSync(destPublic, compressedBuf);

    const runtimePath = `/models/runtime/${rel}`;
    const spec = REAL_WORLD_SPECS[fileName] || { classKey: 'fighter', realL: 15.0, realW: 10.0, realH: 4.5, name: id };

    let force = 'unknown';
    if (spec.classKey === 'fighter' || spec.classKey === 'bomber') force = 'air';
    else if (spec.classKey === 'tank') force = 'land';
    else if (spec.classKey === 'sam') force = 'air_defense';
    else force = 'sea';

    modelsCatalog[id] = {
      id,
      name: spec.name,
      fileName,
      country,
      force,
      category: spec.classKey,
      runtimePath,
      triangles: stats.totalTriangles,
      fileSizeOriginal: rawBuf.length,
      fileSizeCompressed: compressedBuf.length,
      scale: norm.scale,
      rotation: norm.rotation,
      pivot: norm.pivot,
      groundOffset: norm.groundOffset,
      waterlineOffset: norm.waterlineOffset,
      targetLength: norm.targetLength,
      realDimensions: { length: spec.realL, width: spec.realW, height: spec.realH },
      modelDimensions: { dx: Number(stats.dx.toFixed(2)), dy: Number(stats.dy.toFixed(2)), dz: Number(stats.dz.toFixed(2)) },
      nodeMap,
      hasSeparableParts,
      proceduralFallback: !hasSeparableParts
    };
  }

  const outputData = {
    metadata: {
      generatedAt: new Date().toISOString(),
      totalModels: Object.keys(modelsCatalog).length,
      totalOriginalMB: Number((totalOriginalBytes / 1024 / 1024).toFixed(2)),
      totalCompressedMB: Number((totalCompressedBytes / 1024 / 1024).toFixed(2)),
      overallCompressionRatio: `${((1 - totalCompressedBytes / totalOriginalBytes) * 100).toFixed(1)}%`
    },
    placeholderSlot: {
      enabled: true,
      visualFallback: 'procedural_mesh',
      notice: 'Active when a unit has no GLB model assigned or during async model streaming'
    },
    models: modelsCatalog
  };

  fs.writeFileSync(MODELS_JSON_PATH, JSON.stringify(outputData, null, 2), 'utf8');
  console.log(`Saved ${Object.keys(modelsCatalog).length} normalized models to ${MODELS_JSON_PATH}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
