import { spawn } from 'child_process';

const PORT = 5174;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9225;

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function run() {
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], { cwd: 'D:\\IronHorizon', shell: true });
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try { const res = await fetch(URL); if (res.ok) break; } catch (e) {}
  }
  const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1920,1080',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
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

  await sleep(1000);

  const vehicleTypes = ['fighter', 'tank', 'ship', 'sam_long', 'sam_medium'];
  const results = {};

  for (const vType of vehicleTypes) {
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon?.menuManager;
        if (mm) {
          mm.chosenVehicle = '${vType}';
          mm.startGame();
        }
      })()`,
      returnByValue: true
    });

    await sleep(2500);

    const diag = await send('Runtime.evaluate', {
      expression: `(() => {
        const r = window.__ironHorizon?.renderer;
        const gs = window.__ironHorizon?.gameState;
        const u = gs?.getSelectedUnit();
        if (!u) return { error: 'No unit' };
        const mesh = r?.unitMeshes?.get(u.id);
        if (!mesh) return { error: 'No mesh' };
        const THREE = window.THREE;
        mesh.updateMatrixWorld(true);
        const cam = r.camera;
        cam.updateMatrixWorld(true);

        // Find visual mesh (exclude healthBar and team indicator)
        const visualObjects = [];
        mesh.traverse(c => {
          if (c.isMesh && c.name !== 'healthBarFill' && !c.name.includes('healthBar') && !c.name.includes('teamIndicator')) {
            visualObjects.push(c);
          }
        });

        const b = new THREE.Box3();
        visualObjects.forEach(obj => b.expandByObject(obj));

        const size = new THREE.Vector3();
        b.getSize(size);
        const center = new THREE.Vector3();
        b.getCenter(center);

        // Center projection in NDC
        const centerNDC = center.clone().project(cam);
        const percentFromTop = ((1 - centerNDC.y) / 2) * 100;

        // Vertices projection to compute true visual screen width
        let minX = Infinity, maxX = -Infinity;
        visualObjects.forEach(obj => {
          const geom = obj.geometry;
          if (geom && geom.attributes && geom.attributes.position) {
            const posAttr = geom.attributes.position;
            const v = new THREE.Vector3();
            for (let i = 0; i < posAttr.count; i++) {
              v.fromBufferAttribute(posAttr, i);
              v.applyMatrix4(obj.matrixWorld);
              v.project(cam);
              if (v.z > 0 && v.z < 1) {
                if (v.x < minX) minX = v.x;
                if (v.x > maxX) maxX = v.x;
              }
            }
          }
        });

        const ndcWidth = maxX - minX;
        const screenWidthPercent = (ndcWidth / 2) * 100;

        return {
          vehicle: u.type,
          boxSize: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) },
          centerWorld: { x: +center.x.toFixed(2), y: +center.y.toFixed(2), z: +center.z.toFixed(2) },
          centerNDC: { x: +centerNDC.x.toFixed(3), y: +centerNDC.y.toFixed(3), z: +centerNDC.z.toFixed(3) },
          percentFromTop: +percentFromTop.toFixed(1),
          screenWidthPercent: +screenWidthPercent.toFixed(1)
        };
      })()`,
      returnByValue: true
    });

    results[vType] = diag.result?.value;
  }

  console.log('Framing Diagnostics Across All Vehicles:\n', JSON.stringify(results, null, 2));

  server.kill();
  chrome.kill();
  process.exit(0);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
