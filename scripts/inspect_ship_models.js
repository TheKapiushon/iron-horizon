import fs from 'fs';
import path from 'path';

function inspectShipGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const jsonStr = buf.toString('utf8', 20, 20 + jsonLen);
  const gltf = JSON.parse(jsonStr);

  const meshes = gltf.meshes || [];
  const nodes = gltf.nodes || [];
  const accessors = gltf.accessors || [];

  // Calculate overall bounds across all accessors
  let globalMin = [Infinity, Infinity, Infinity];
  let globalMax = [-Infinity, -Infinity, -Infinity];
  for (const acc of accessors) {
    if (acc.min && acc.max && acc.type === 'VEC3') {
      globalMin[0] = Math.min(globalMin[0], acc.min[0]);
      globalMin[1] = Math.min(globalMin[1], acc.min[1]);
      globalMin[2] = Math.min(globalMin[2], acc.min[2]);
      globalMax[0] = Math.max(globalMax[0], acc.max[0]);
      globalMax[1] = Math.max(globalMax[1], acc.max[1]);
      globalMax[2] = Math.max(globalMax[2], acc.max[2]);
    }
  }

  // Look for interesting node names (masts, turrets, hull, flight deck, radar, etc.)
  const interestingNodes = nodes
    .filter(n => n.name && /(hull|deck|mast|turret|gun|radar|island|tower|bridge|propeller|rudder|stern|bow|midfront)/i.test(n.name))
    .map(n => n.name);

  return {
    file: path.basename(filePath),
    path: filePath,
    globalMin: globalMin.map(v => +v.toFixed(3)),
    globalMax: globalMax.map(v => +v.toFixed(3)),
    globalSize: [globalMax[0] - globalMin[0], globalMax[1] - globalMin[1], globalMax[2] - globalMin[2]].map(v => +v.toFixed(3)),
    meshCount: meshes.length,
    nodeCount: nodes.length,
    interestingNodes: interestingNodes.slice(0, 15)
  };
}

const shipPaths = [
  'public/models/Ship.glb',
  'public/models/runtime/USA/USA-Navy/Ships/Brandenburg_class_frigate.glb',
  'public/models/runtime/USA/USA-Navy/Ships/Makin-Island.glb',
  'public/models/runtime/USA/USA-Navy/Ships/Roose-type-054a_class_frigate.glb',
  'public/models/runtime/Russia/Russia-Navy/Ships/sovremenny-class_destroyer.glb',
  'public/models/runtime/Russia/Russia-Navy/Ships/kirov-class_cruiser.glb',
  'public/models/runtime/Russia/Russia-Navy/Ships/steregushchiy_class_corvette.glb',
  'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb',
  'public/models/runtime/Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb'
];

for (const p of shipPaths) {
  if (fs.existsSync(p)) {
    const res = inspectShipGlb(p);
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`MISSING: ${p}`);
  }
}
