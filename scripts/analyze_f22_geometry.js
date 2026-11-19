import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9445;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_f22_verts';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1920,1080',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  const ws = new WebSocket(targetList[0].webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable');
  await send('Page.enable');

  await sleep(3000);

  const expr = `(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;
    
    await modelLoader.loadModel('f-22');
    const instance = modelLoader.createInstance('f-22', 'player');
    const meshVisual = instance.getObjectByName('meshVisual');
    
    // Sample vertices from meshVisual
    const verts = [];
    meshVisual.updateMatrixWorld(true);
    meshVisual.traverse(child => {
      if (child.isMesh && child.geometry && child.geometry.attributes.position) {
        const pos = child.geometry.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 50) { // sample every 50th vert
          v.fromBufferAttribute(pos, i);
          child.localToWorld(v); // now in world space (which equals innerModelTransform space when at origin)
          verts.push([v.x, v.y, v.z]);
        }
      }
    });

    // Find extremes
    let minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    // Wing tip vertices (where |x| is large)
    let leftWingVerts = [];
    let rightWingVerts = [];
    let rearVerts = []; // where z is close to minZ

    verts.forEach(([x, y, z]) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;

      if (x < -4.5) leftWingVerts.push([x, y, z]);
      if (x > 4.5) rightWingVerts.push([x, y, z]);
      if (z < -8.0) rearVerts.push([x, y, z]);
    });

    function avg(arr) {
      if (!arr.length) return [0,0,0];
      const sum = arr.reduce((a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]], [0,0,0]);
      return [sum[0]/arr.length, sum[1]/arr.length, sum[2]/arr.length];
    }

    return {
      totalSamples: verts.length,
      bounds: { minX, maxX, minY, maxY, minZ, maxZ },
      leftWingAvg: avg(leftWingVerts),
      rightWingAvg: avg(rightWingVerts),
      rearAvg: avg(rearVerts),
      leftWingCount: leftWingVerts.length,
      rightWingCount: rightWingVerts.length,
      rearCount: rearVerts.length
    };
  })()`;

  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  console.log('F-22 Geometry Analysis:');
  console.log(JSON.stringify(res.result.value, null, 2));

  ws.close();
  chrome.kill();
}

main().catch(console.error);
