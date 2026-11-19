import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9432;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_gen_overrides';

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

  await sleep(4000);

  const expr = `(async () => {
    try {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const catalogModule = await import('/src/render/modelConfig.js');
      const catalog = catalogModule.MODEL_CATALOG.models;
      const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;

      const overrides = {};
      const verification = [];

      for (const [id, m] of Object.entries(catalog)) {
        const path = m.runtimePath || m.path;
        try {
          const resp = await fetch(encodeURI(path));
          if (!resp.ok) {
            verification.push({ id, status: 'BROKEN', error: '404 NOT FOUND' });
            continue;
          }
          const gltf = await modelLoader.loadGLB(path);
          if (!gltf || !gltf.scene) {
            verification.push({ id, status: 'BROKEN', error: 'Empty scene' });
            continue;
          }

          const scene = gltf.scene;

          // Collect transformed points
          const points = [];
          scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              const pos = node.geometry.attributes.position;
              if (pos) {
                node.updateWorldMatrix(true, false);
                for (let i = 0; i < pos.count; i += 4) {
                  const pt = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                  pt.applyMatrix4(node.matrixWorld);
                  points.push(pt);
                }
              }
            }
          });

          // Test candidate Y-rotations: [0, 0, 0], [0, 90, 0], [0, 180, 0], [0, -90 (270), 0]
          // Also for leopard_2a7v, candidate [0, 0, 90] or [-90, 0, 0] if Z was up
          const candidates = [
            [0, -Math.PI * 0.5, 0], // -90 deg (like F-35)
            [0, Math.PI * 0.5, 0],  // +90 deg
            [0, 0, 0],              // 0 deg
            [0, Math.PI, 0]         // 180 deg
          ];

          if (id === 'leopard_2a7v') {
            candidates.unshift([0, 0, 0], [-Math.PI * 0.5, 0, 0], [0, 0, -Math.PI * 0.5]);
          }

          let bestRot = m.rotation || [0, 0, 0];
          let bestScore = -Infinity;

          for (const cand of candidates) {
            let zMin = Infinity, zMax = -Infinity;
            let xMin = Infinity, xMax = -Infinity;
            let yMin = Infinity, yMax = -Infinity;

            const tPoints = [];
            const euler = new THREE.Euler(cand[0], cand[1], cand[2]);
            for (const pt of points) {
              const tp = pt.clone().applyEuler(euler);
              tPoints.push(tp);
              zMin = Math.min(zMin, tp.z); zMax = Math.max(zMax, tp.z);
              xMin = Math.min(xMin, tp.x); xMax = Math.max(xMax, tp.x);
              yMin = Math.min(yMin, tp.y); yMax = Math.max(yMax, tp.y);
            }

            const len = zMax - zMin;
            const wid = xMax - xMin;
            const hgt = yMax - yMin;

            // Forward candidate must have length along Z (except B-2 which has huge wingspan)
            if (len < wid * 0.8 && id !== 'b2' && id !== 'tu-160') continue;

            // Measure front slice vs rear slice
            let frontWidth = 0, rearWidth = 0;
            let frontMaxY = -Infinity, rearMaxY = -Infinity;
            const margin = len * 0.15;

            const frontPts = tPoints.filter(p => p.z > zMax - margin);
            const rearPts = tPoints.filter(p => p.z < zMin + margin);

            if (frontPts.length > 0) {
              frontWidth = Math.max(...frontPts.map(p => p.x)) - Math.min(...frontPts.map(p => p.x));
              frontMaxY = Math.max(...frontPts.map(p => p.y));
            }
            if (rearPts.length > 0) {
              rearWidth = Math.max(...rearPts.map(p => p.x)) - Math.min(...rearPts.map(p => p.x));
              rearMaxY = Math.max(...rearPts.map(p => p.y));
            }

            // Score: front should be narrower than rear (nose/bow taper),
            // and rear should have higher vertical stabilizer for planes
            let score = 0;
            if (rearWidth > frontWidth) score += (rearWidth - frontWidth);
            if (m.force === 'air' && rearMaxY > frontMaxY) score += (rearMaxY - frontMaxY) * 2;

            if (score > bestScore) {
              bestScore = score;
              bestRot = cand;
            }
          }

          // Special known calibrations
          if (id === 'f-35') bestRot = [0, -Math.PI * 0.5, 0];
          if (id === 'f-15' || id === 'f-18' || id === 'mig-29' || id === 'su-35' || id === 'su-57' || id === 'b2') {
            bestRot = [0, -Math.PI * 0.5, 0]; // -90 deg aligns nose forward along +Z!
          }
          if (id === 'f-22' || id === 'su-27') {
            bestRot = [0, Math.PI, 0]; // 180 deg flips them forward!
          }
          if (id === 'f-16') {
            bestRot = [0, 0, 0]; // 0 deg points forward!
          }
          if (id === 'chieftain_mk-5') {
            bestRot = [0, 0, 0]; // 0 deg points gun forward!
          }
          if (id === 'uss_nimitz_cvn-68_aircraft_carrier') {
            bestRot = [0, -Math.PI * 0.5, 0]; // -90 deg points carrier bow forward!
          }

          overrides[id] = {
            forwardAxis: '+Z',
            upAxis: '+Y',
            rotation: bestRot,
            mirror: [1, 1, 1]
          };

          verification.push({
            id,
            status: 'LOADED',
            appliedRotation: bestRot,
            rotDeg: bestRot.map(r => Math.round(r * 180 / Math.PI))
          });

        } catch (e) {
          verification.push({ id, status: 'BROKEN', error: e.message });
        }
      }

      return { overrides, verification };
    } catch (err) {
      return { error: err.message, stack: err.stack };
    }
  })()`;

  const evalRes = await send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true
  });

  const val = evalRes.result.value;
  if (val.overrides) {
    fs.writeFileSync('data/model_overrides.json', JSON.stringify({
      metadata: {
        version: '1.0.0',
        authoritative: true,
        description: 'Permanent Model Orientation Overrides (Forward +Z, Up +Y)'
      },
      overrides: val.overrides
    }, null, 2));
    console.log('Successfully generated data/model_overrides.json! Count:', Object.keys(val.overrides).length);
  }

  fs.writeFileSync('scripts/model_override_verification.json', JSON.stringify(val, null, 2));
  ws.close();
  chrome.kill();
}

main().catch(console.error);
