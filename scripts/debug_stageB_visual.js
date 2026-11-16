import { spawn } from 'child_process';
import http from 'http';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5174;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9225;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  console.log('Starting preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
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
  for (let i = 0; i < 40; i++) {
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

  // Wait for model load
  await sleep(2500);

  const diag = await evaluate(`(() => {
    const r = window.__ironHorizon?.renderer;
    const gs = window.__ironHorizon?.gameState;
    const u = gs?.getSelectedUnit();
    if (!u) return { error: 'No unit' };

    const mesh = r.unitMeshes.get(u.id);
    if (!mesh) return { error: 'No mesh' };

    const cam = r.camera;
    mesh.updateMatrixWorld(true);

    // Compute bounding boxes of mesh components in WORLD space
    const THREE = window.THREE;
    const worldBox = new THREE.Box3().setFromObject(mesh);

    // Get model mesh
    const modelMesh = mesh.getObjectByName('unitModelMesh');
    let noseGearWorld = null;
    let topDoorWorld = null;
    let vertStabWorld = null;

    if (modelMesh) {
      const ng = modelMesh.getObjectByName('noseGear_45');
      if (ng) {
        const v = new THREE.Vector3();
        ng.getWorldPosition(v);
        noseGearWorld = { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) };
      }
      const td = modelMesh.getObjectByName('topLiftDoor_29');
      if (td) {
        const v = new THREE.Vector3();
        td.getWorldPosition(v);
        topDoorWorld = { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) };
      }
      const vs = modelMesh.getObjectByName('vertStab_2');
      if (vs) {
        const v = new THREE.Vector3();
        vs.getWorldPosition(v);
        vertStabWorld = { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) };
      }
    }

    // Local up vector of the aircraft transformed to world space
    const localUp = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion);
    const localFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);

    return {
      unitType: u.type,
      unitPos: u.position,
      heading: u.heading,
      pitch: u.pitch,
      roll: u.roll,
      quaternion: u.quaternion,
      meshQuat: { x: mesh.quaternion.x, y: mesh.quaternion.y, z: mesh.quaternion.z, w: mesh.quaternion.w },
      camPos: { x: cam.position.x, y: cam.position.y, z: cam.position.z },
      camUp: { x: cam.up.x, y: cam.up.y, z: cam.up.z },
      localUp: { x: localUp.x, y: localUp.y, z: localUp.z },
      localFwd: { x: localFwd.x, y: localFwd.y, z: localFwd.z },
      noseGearWorld,
      topDoorWorld,
      vertStabWorld,
      worldBox: { min: worldBox.min, max: worldBox.max }
    };
  })()`);

  console.log('Fighter Diagnostics:', JSON.stringify(diag, null, 2));

  server.kill();
  chrome.kill();
  process.exit(0);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
