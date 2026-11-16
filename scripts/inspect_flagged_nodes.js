import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const flaggedIds = [
  'f-5',
  'mig-23',
  'chieftain_mk-5',
  'is-7_heavy_tank',
  't29_heavy_tank',
  'leopard_2a7v',
  'patriot',
  'sovremenny-class_destroyer',
  'charles_de_gaulle_aircraft_carrier',
  'uss_nimitz_cvn-68_aircraft_carrier'
];

const catalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8')).models;

async function inspectNodes() {
  const loader = new GLTFLoader();
  const report = {};

  for (const id of flaggedIds) {
    const m = catalog[id];
    if (!m || !m.runtimePath) continue;

    let filePath = path.join(process.cwd(), 'public', m.runtimePath.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      filePath = path.join(process.cwd(), m.runtimePath.replace(/^\//, ''));
    }
    if (!fs.existsSync(filePath)) continue;

    try {
      const buffer = fs.readFileSync(filePath);
      const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      // We can inspect node structure from GLTF JSON chunk directly without Draco decoding
      const dataView = new DataView(arrayBuffer);
      const magic = dataView.getUint32(0, true);
      const jsonLen = dataView.getUint32(12, true);
      const jsonStr = Buffer.from(arrayBuffer, 20, jsonLen).toString('utf-8');
      const gltfJson = JSON.parse(jsonStr);

      const nodes = gltfJson.nodes || [];
      const meshes = gltfJson.meshes || [];
      report[id] = {
        nodeCount: nodes.length,
        meshCount: meshes.length,
        nodeNames: nodes.map(n => n.name).filter(Boolean),
        rootNodes: gltfJson.scenes ? gltfJson.scenes[0].nodes : []
      };
    } catch (e) {
      report[id] = { error: e.message };
    }
  }

  fs.writeFileSync('scripts/flagged_nodes_inspection.json', JSON.stringify(report, null, 2));
  console.log('Saved flagged nodes inspection to scripts/flagged_nodes_inspection.json');
}

inspectNodes();
