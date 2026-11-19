import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { modelLoader } from '../src/render/modelLoader.js';
import { getModelConfig } from '../src/render/modelConfig.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

// Hook fetch for Node environment
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (typeof url === 'string' && url.startsWith('/')) {
    return originalFetch('http://127.0.0.1:5173' + url, options);
  }
  return originalFetch(url, options);
};

const targets = ['f-15', 'f-18', 'f-16', 'f-22', 'f-35', 'a-10'];

async function inspectModels() {
  console.log('=== SCENE GRAPH DIAGNOSTIC ===\n');

  for (const key of targets) {
    console.log(`\n======================================================`);
    console.log(`MODEL: ${key}`);
    console.log(`======================================================`);

    const cfg = getModelConfig(key);
    console.log(`ModelConfig for ${key}:`, {
      path: cfg?.path,
      scale: cfg?.scale,
      rotation: cfg?.rotation,
      offset: cfg?.offset,
      nozzleCount: cfg?.engines?.nozzleCount || cfg?.nozzles?.length
    });

    const unitSpec = unitsConfig.units?.[key] || { id: key, baseClass: 'fighter' };
    
    let instance = null;
    try {
      await modelLoader.loadModel(key);
      instance = modelLoader.createInstance(key, 'player', { unitSpec });
    } catch (e) {
      console.error(`Failed to load/instance ${key}:`, e.message);
      continue;
    }

    if (!instance) {
      console.log(`Instance is null for ${key}`);
      continue;
    }

    instance.updateMatrixWorld(true);

    // Compute bounding boxes
    const rootBox = new THREE.Box3().setFromObject(instance);
    console.log(`Root Box (${instance.name}):`, {
      min: rootBox.min.toArray().map(v => v.toFixed(3)),
      max: rootBox.max.toArray().map(v => v.toFixed(3)),
      size: rootBox.getSize(new THREE.Vector3()).toArray().map(v => v.toFixed(3))
    });

    const meshVisual = instance.getObjectByName('meshVisual');
    if (meshVisual) {
      const meshBox = new THREE.Box3().setFromObject(meshVisual);
      console.log(`Airframe Mesh Box (meshVisual):`, {
        min: meshBox.min.toArray().map(v => v.toFixed(3)),
        max: meshBox.max.toArray().map(v => v.toFixed(3)),
        size: meshBox.getSize(new THREE.Vector3()).toArray().map(v => v.toFixed(3))
      });
    }

    console.log(`\n--- Nodes Hierarchy ---`);
    function printNode(node, depth = 0) {
      const indent = '  '.repeat(depth);
      const wp = new THREE.Vector3();
      const ws = new THREE.Vector3();
      node.getWorldPosition(wp);
      node.getWorldScale(ws);

      const isWeaponOrFlame = node.name.startsWith('hp_') ||
                              node.name.startsWith('pylon_') ||
                              node.name.startsWith('weapon_') ||
                              node.name.startsWith('nozzleNode_') ||
                              node.name.startsWith('flame_') ||
                              node.name.includes('afterburner') ||
                              node.name === 'fighterHardpoints' ||
                              node.name === 'meshVisual' ||
                              node.name === 'innerModelTransform';

      if (isWeaponOrFlame || depth <= 2) {
        console.log(`${indent}- ${node.name} [type: ${node.type}]`);
        console.log(`${indent}  Parent: ${node.parent ? node.parent.name : 'null'}`);
        console.log(`${indent}  Local Pos: [${node.position.x.toFixed(3)}, ${node.position.y.toFixed(3)}, ${node.position.z.toFixed(3)}]`);
        console.log(`${indent}  Local Scale: [${node.scale.x.toFixed(3)}, ${node.scale.y.toFixed(3)}, ${node.scale.z.toFixed(3)}]`);
        console.log(`${indent}  Local Rot: [${node.rotation.x.toFixed(3)}, ${node.rotation.y.toFixed(3)}, ${node.rotation.z.toFixed(3)}]`);
        console.log(`${indent}  World Pos: [${wp.x.toFixed(3)}, ${wp.y.toFixed(3)}, ${wp.z.toFixed(3)}]`);
        console.log(`${indent}  World Scale: [${ws.x.toFixed(3)}, ${ws.y.toFixed(3)}, ${ws.z.toFixed(3)}]`);

        if (node.name.startsWith('weapon_') || node.name.startsWith('hp_') || node.name.startsWith('nozzleNode_')) {
          const b = new THREE.Box3().setFromObject(node);
          console.log(`${indent}  World Box: min=[${b.min.x.toFixed(2)}, ${b.min.y.toFixed(2)}, ${b.min.z.toFixed(2)}] max=[${b.max.x.toFixed(2)}, ${b.max.y.toFixed(2)}, ${b.max.z.toFixed(2)}] size=[${(b.max.x-b.min.x).toFixed(2)}, ${(b.max.y-b.min.y).toFixed(2)}, ${(b.max.z-b.min.z).toFixed(2)}]`);
        }
      }

      for (const child of node.children) {
        if (node.name === 'meshVisual' && child.name !== 'fighterHardpoints') continue;
        printNode(child, depth + 1);
      }
    }

    printNode(instance, 0);
  }
}

inspectModels().catch(console.error);
