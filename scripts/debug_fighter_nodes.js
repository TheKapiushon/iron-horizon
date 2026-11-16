import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5184;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9273;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function debugFighter() {
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('[Server ready]:', URL);
        break;
      }
    } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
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

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text} - ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  await sleep(1500);

  // Start game with fighter
  await evaluate(`(() => {
    const mm = window.__ironHorizon?.menuManager;
    if (mm) {
      mm.chosenVehicle = 'fighter';
      mm.startGame();
    }
  })()`);

  // Wait for match to start and player unit to be selected
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const hasUnit = await evaluate(`Boolean(window.__ironHorizon?.gameState?.getSelectedUnit())`);
    if (hasUnit) break;
  }
  // Wait another 1s for model to load
  await sleep(1500);

  const geom = await evaluate(`(() => {
    const r = window.__ironHorizon?.renderer;
    const gs = window.__ironHorizon?.gameState;
    const playerUnit = gs?.getSelectedUnit();
    if (!playerUnit) return { error: 'No player unit' };

    const meshGroup = r.unitMeshes.get(playerUnit.id);
    if (!meshGroup) return { error: 'No meshGroup' };

    const THREE = window.THREE;
    meshGroup.updateMatrixWorld(true);
    const groupInv = meshGroup.matrixWorld.clone().invert();

    const modelMesh = meshGroup.getObjectByName('unitModelMesh');
    const bModel = new THREE.Box3();
    if (modelMesh) {
      modelMesh.traverse(c => {
        if (c.isMesh && c.geometry) {
          c.geometry.computeBoundingBox();
          const b = c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld).applyMatrix4(groupInv);
          bModel.union(b);
        }
      });
    }

    // Find the wing mesh and its vertex extremes
    const obj4 = meshGroup.getObjectByName('Object_4');
    let wingInfo = null;
    if (obj4 && obj4.geometry) {
      const pos = obj4.geometry.attributes.position;
      let minX = Infinity, maxX = -Infinity;
      let leftVertices = [], rightVertices = [];

      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(obj4.matrixWorld).applyMatrix4(groupInv);
        if (v.x < -1.2) leftVertices.push({ x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) });
        if (v.x > 1.2) rightVertices.push({ x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) });
      }

      // Sort by X extremity
      leftVertices.sort((a, b) => a.x - b.x);
      rightVertices.sort((a, b) => b.x - a.x);

      wingInfo = {
        outermostLeft: leftVertices.slice(0, 5),
        outermostRight: rightVertices.slice(0, 5),
        midWingLeft: leftVertices.filter(p => Math.abs(p.x - (-1.5)) < 0.05).slice(0, 5),
        midWingRight: rightVertices.filter(p => Math.abs(p.x - 1.5) < 0.05).slice(0, 5)
      };
    }

    return {
      wingInfo
    };
  })()`);

  console.log('Fighter Geometry Measured:', JSON.stringify(geom, null, 2));

  server.kill();
  chrome.kill();
  process.exit(0);
}

debugFighter().catch(e => {
  console.error(e);
  process.exit(1);
});
