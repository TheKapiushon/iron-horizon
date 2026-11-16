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
    '--window-size=1280,720',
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

  // 1. Inspect Ship
  await send('Runtime.evaluate', {
    expression: 'window.__ironHorizon.menuManager.chosenVehicle = "ship"; window.__ironHorizon.menuManager.startGame();',
    returnByValue: true
  });
  await sleep(3000);

  const shipDiag = await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      const gs = window.__ironHorizon.gameState;
      const u = gs.getSelectedUnit();
      const mesh = r.unitMeshes.get(u.id);
      const objects = [];
      const THREE = window.THREE;

      // Also check other meshes nearby in the scene (particles, wakes, projectiles)
      const scene = r.scene;
      const nearbyObjects = [];
      scene.traverse(c => {
        if (c.isMesh && c !== mesh && !mesh.getObjectById(c.id)) {
          const wPos = new THREE.Vector3();
          c.getWorldPosition(wPos);
          const dist = wPos.distanceTo(new THREE.Vector3(u.position.x, u.position.y, u.position.z));
          if (dist < 40) {
            const b = new THREE.Box3().setFromObject(c);
            const size = new THREE.Vector3();
            b.getSize(size);
            const color = c.material?.color ? "#" + c.material.color.getHexString() : (c.material?.map ? "textured" : "unknown");
            nearbyObjects.push({
              name: c.name || c.parent?.name || "unnamed",
              type: c.type,
              dist: +dist.toFixed(2),
              worldPos: { x: +wPos.x.toFixed(2), y: +wPos.y.toFixed(2), z: +wPos.z.toFixed(2) },
              size: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) },
              color
            });
          }
        }
      });

      mesh.traverse(c => {
        if (c.isMesh) {
          const b = new THREE.Box3().setFromObject(c);
          const size = new THREE.Vector3();
          b.getSize(size);
          const color = c.material?.color ? "#" + c.material.color.getHexString() : (c.material?.map ? "textured" : "unknown");
          objects.push({
            name: c.name || c.parent?.name || "unnamed",
            visible: c.visible,
            color,
            pos: { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) },
            size: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) }
          });
        }
      });

      return {
        unitType: u.type,
        meshCount: objects.length,
        objects: objects.slice(0, 30),
        nearbyObjects
      };
    })()`,
    returnByValue: true
  });

  // 2. Inspect Fighter
  await send('Runtime.evaluate', {
    expression: 'window.__ironHorizon.gameState.resetMatch(); window.__ironHorizon.menuManager.chosenVehicle = "fighter"; window.__ironHorizon.menuManager.startGame();',
    returnByValue: true
  });
  await sleep(3000);

  const fighterDiag = await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      const gs = window.__ironHorizon.gameState;
      const u = gs.getSelectedUnit();
      const mesh = r.unitMeshes.get(u.id);
      const objects = [];
      const THREE = window.THREE;

      const scene = r.scene;
      const nearbyObjects = [];
      scene.traverse(c => {
        if (c.isMesh && c !== mesh && !mesh.getObjectById(c.id)) {
          const wPos = new THREE.Vector3();
          c.getWorldPosition(wPos);
          const dist = wPos.distanceTo(new THREE.Vector3(u.position.x, u.position.y, u.position.z));
          if (dist < 25) {
            const b = new THREE.Box3().setFromObject(c);
            const size = new THREE.Vector3();
            b.getSize(size);
            const color = c.material?.color ? "#" + c.material.color.getHexString() : (c.material?.map ? "textured" : "unknown");
            nearbyObjects.push({
              name: c.name || c.parent?.name || "unnamed",
              type: c.type,
              dist: +dist.toFixed(2),
              worldPos: { x: +wPos.x.toFixed(2), y: +wPos.y.toFixed(2), z: +wPos.z.toFixed(2) },
              size: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) },
              color
            });
          }
        }
      });

      mesh.traverse(c => {
        if (c.isMesh) {
          const b = new THREE.Box3().setFromObject(c);
          const size = new THREE.Vector3();
          b.getSize(size);
          const color = c.material?.color ? "#" + c.material.color.getHexString() : (c.material?.map ? "textured" : "unknown");
          objects.push({
            name: c.name || c.parent?.name || "unnamed",
            visible: c.visible,
            color,
            pos: { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) },
            size: { x: +size.x.toFixed(2), y: +size.y.toFixed(2), z: +size.z.toFixed(2) }
          });
        }
      });

      return {
        unitType: u.type,
        meshCount: objects.length,
        hardpointChildren: mesh.getObjectByName("fighterHardpoints")?.children.map(c => ({ name: c.name, visible: c.visible, pos: c.position })),
        nearbyObjects
      };
    })()`,
    returnByValue: true
  });

  console.log('SHIP DIAGNOSTICS:\n', JSON.stringify(shipDiag.result?.value, null, 2));
  console.log('FIGHTER DIAGNOSTICS:\n', JSON.stringify(fighterDiag.result?.value, null, 2));

  server.kill();
  chrome.kill();
  process.exit(0);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
