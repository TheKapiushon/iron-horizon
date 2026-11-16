import { spawn } from 'child_process';

const PORT = 5174;
const URL = 'http://127.0.0.1:' + PORT + '/';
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
    '--remote-debugging-port=' + DEBUG_PORT,
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try {
      const res = await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/list');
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
  await send('Runtime.evaluate', {
    expression: `(() => {
      const mm = window.__ironHorizon?.menuManager;
      if (mm) {
        mm.chosenVehicle = 'fighter';
        mm.startGame();
      }
    })()`,
    returnByValue: true
  });
  await sleep(3000);

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon?.renderer;
      const gs = window.__ironHorizon?.gameState;
      const u = gs?.getSelectedUnit();
      const mesh = r?.unitMeshes?.get(u?.id);
      if (!mesh) return { error: 'No mesh' };

      const children = [];
      mesh.traverse(c => {
        children.push({ name: c.name, type: c.type, pos: { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) } });
      });

      const modelMesh = mesh.getObjectByName("unitModelMesh");
      const inner = modelMesh?.getObjectByName("innerModelTransform");
      const ng = modelMesh?.getObjectByName("noseGear_45");
      const vs = modelMesh?.getObjectByName("vertStab_2");
      const td = modelMesh?.getObjectByName("topLiftDoor_29");

      const THREE = window.THREE;
      const ngP = new THREE.Vector3();
      const vsP = new THREE.Vector3();
      const tdP = new THREE.Vector3();
      if (ng) ng.getWorldPosition(ngP);
      if (vs) vs.getWorldPosition(vsP);
      if (td) td.getWorldPosition(tdP);

      return {
        unitType: u?.type,
        childCount: children.length,
        innerRot: inner ? { x: +inner.rotation.x.toFixed(3), y: +inner.rotation.y.toFixed(3), z: +inner.rotation.z.toFixed(3) } : null,
        ngWorld: { x: +ngP.x.toFixed(2), y: +ngP.y.toFixed(2), z: +ngP.z.toFixed(2) },
        vsWorld: { x: +vsP.x.toFixed(2), y: +vsP.y.toFixed(2), z: +vsP.z.toFixed(2) },
        tdWorld: { x: +tdP.x.toFixed(2), y: +tdP.y.toFixed(2), z: +tdP.z.toFixed(2) },
        names: children.map(c => c.name).filter(Boolean).slice(0, 30)
      };
    })()`,
    returnByValue: true
  });

  console.log('Result:', JSON.stringify(res.result?.value, null, 2));
  server.kill();
  chrome.kill();
  process.exit(0);
}
run().catch(e => {
  console.error(e);
  process.exit(1);
});
