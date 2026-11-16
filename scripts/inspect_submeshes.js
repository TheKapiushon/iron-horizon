import fs from 'fs';
import path from 'path';

function inspectSubMeshes(filePath) {
  const buf = fs.readFileSync(filePath);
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

  const nodes = json.nodes || [];
  const meshes = json.meshes || [];
  const accessors = json.accessors || [];
  const materials = json.materials || [];

  console.log(`\n=== File: ${path.basename(filePath)} ===`);
  console.log(`Total nodes: ${nodes.length}, meshes: ${meshes.length}, materials: ${materials.length}`);
  
  nodes.forEach((n, idx) => {
    if (n.mesh !== undefined) {
      const m = meshes[n.mesh];
      let triCount = 0;
      let min = [Infinity, Infinity, Infinity];
      let max = [-Infinity, -Infinity, -Infinity];

      for (const prim of (m.primitives || [])) {
        if (prim.indices !== undefined) {
          triCount += Math.floor((accessors[prim.indices].count || 0) / 3);
        }
        if (prim.attributes && prim.attributes.POSITION !== undefined) {
          const acc = accessors[prim.attributes.POSITION];
          if (acc.min && acc.max) {
            for (let i = 0; i < 3; i++) {
              if (acc.min[i] < min[i]) min[i] = acc.min[i];
              if (acc.max[i] > max[i]) max[i] = acc.max[i];
            }
          }
        }
      }
      const matName = m.primitives && m.primitives[0] && m.primitives[0].material !== undefined ?
        (materials[m.primitives[0].material]?.name || 'mat_' + m.primitives[0].material) : 'none';

      const size = [
        (max[0] - min[0]).toFixed(2),
        (max[1] - min[1]).toFixed(2),
        (max[2] - min[2]).toFixed(2)
      ];
      const center = [
        ((min[0] + max[0]) / 2).toFixed(2),
        ((min[1] + max[1]) / 2).toFixed(2),
        ((min[2] + max[2]) / 2).toFixed(2)
      ];

      console.log(`Node [${idx}] "${n.name || 'unnamed'}" (mesh ${n.mesh}): tris=${triCount}, mat="${matName}", center=[${center}], size=[${size}]`);
    } else {
      console.log(`Node [${idx}] "${n.name || 'unnamed'}" (group / no mesh)`);
    }
  });
}

const sampleFiles = [
  'D:/IronHorizon/assets/models/USA/USA-Tanks/is-7_heavy_tank.glb',
  'D:/IronHorizon/assets/models/USA/USA-Tanks/t29_heavy_tank.glb',
  'D:/IronHorizon/assets/models/USA/USA-Tanks/chieftain_mk-5.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Tanks/russian_tank_kv-122_prototype.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Tanks/russian_tank_kv-1s.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Tanks/russian_tank_kv1_up-_armored.glb',
  'D:/IronHorizon/assets/models/USA/USA-AntiAirs/Patriot.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-AntiAirs/s-400.glb',
  'D:/IronHorizon/assets/models/USA/USA-Navy/Ships/Brandenburg_class_frigate.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Navy/Ships/steregushchiy_class_corvette.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Navy/Ships/kirov-class_cruiser.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Navy/Ships/sovremenny-class_destroyer.glb',
  'D:/IronHorizon/assets/models/USA/USA-Navy/Ships/Roose-type-054a_class_frigate.glb',
  'D:/IronHorizon/assets/models/USA/USA-Navy/Ships/Makin-Island.glb',
  'D:/IronHorizon/assets/models/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb',
  'D:/IronHorizon/assets/models/USA/USA-Bombers/B1.glb',
  'D:/IronHorizon/assets/models/USA/USA-Bombers/B2.glb',
  'D:/IronHorizon/assets/models/USA/USA-Bombers/b-52.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Bombers/tu-160.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Bombers/tu-22.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Bombers/tu-95.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Fighters/Gen 3/mig-21.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Fighters/Gen 4/Mig-29.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Fighters/Gen 4/Su-27.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Fighters/Gen 5/Su-35.glb',
  'D:/IronHorizon/assets/models/Russia/Russia-Fighters/Gen 5/Su-57.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 3/F-4.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 3/F-5.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 4/F-15.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 4/F-16.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 4/F-18.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 5/F-22.glb',
  'D:/IronHorizon/assets/models/USA/USA-Fighters/Gen 5/F-35.glb'
];

sampleFiles.forEach(f => inspectSubMeshes(f));
