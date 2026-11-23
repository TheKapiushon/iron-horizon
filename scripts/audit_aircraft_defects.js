import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9322;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.id && this.pending.has(data.id)) {
          const { resolve, reject } = this.pending.get(data.id);
          this.pending.delete(data.id);
          if (data.error) reject(data.error);
          else resolve(data.result);
        }
      } catch (e) {}
    };
    if (this.ws.readyState !== 1) {
      await new Promise((resolve, reject) => {
        this.ws.onopen = resolve;
        this.ws.onerror = reject;
      });
    }
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    });
    if (res && res.exceptionDetails) {
      console.error('CDP Evaluate Exception:', res.exceptionDetails);
    }
    return res && res.result ? res.result.value : null;
  }
  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const chromeProcess = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/?lab=1`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const tabs = await resp.json();
      const tab = tabs.find(t => t.webSocketDebuggerUrl && (t.title?.includes('Iron Horizon') || t.url?.includes('5173')));
      if (tab) {
        const c = new CDPClient(tab.webSocketDebuggerUrl);
        await c.connect();
        client = c;
        break;
      }
    } catch (_) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Failed to connect to Chrome');
  }

  console.log('Connected to Chrome. Waiting for Model Lab initialization...');
  await sleep(3000);

  const report = await client.evaluate(`
    (async () => {
      for (let i = 0; i < 50; i++) {
        if (window.__ironHorizon && window.__ironHorizon.THREE && window.__ironHorizon.modelLoader) break;
        await new Promise(r => setTimeout(r, 200));
      }
      const ih = window.__ironHorizon;
      if (!ih) return { error: 'window.__ironHorizon not initialized' };
      const loader = ih.modelLoader;
      const THREE = ih.THREE;
      
      const allAircraft = [
        'f-35', 'f-22', 'f-18', 'f-15', 'b1',
        'f-5', 'f-16', 'f-4', 'su-27', 'su-35', 'su-57', 'mig-29', 'mig-23', 'mig-21',
        'b-52', 'b2', 'tu-95', 'tu-160', 'tu-22', 'a-10'
      ];

      const results = {};

      for (const id of allAircraft) {
        try {
          const template = await loader.loadModel(id);
          if (!template) {
            results[id] = { error: 'Failed to load model template' };
            continue;
          }

          const instance = loader.createInstance(id, 'player');
          const config = instance.userData.config || {};
          const scale = config.scale || 1.0;

          // Find inner mesh and meshVisual
          const innerTransform = instance.getObjectByName('innerModelTransform');
          const meshVisual = instance.getObjectByName('meshVisual');
          
          // Compute bounding box of meshVisual in scaledModelNode space
          const meshBox = new THREE.Box3();
          meshVisual.traverse(child => {
            if (child.isMesh && child.geometry) {
              child.geometry.computeBoundingBox();
              const childBox = child.geometry.boundingBox.clone();
              child.updateWorldMatrix(true, false);
              // Transform child box to innerTransform local space
              // Using temporary mesh
              const m = new THREE.Matrix4().copy(innerTransform.matrixWorld).invert().multiply(child.matrixWorld);
              childBox.applyMatrix4(m);
              meshBox.union(childBox);
            }
          });

          // Convert bounds to meters (multiply by scale)
          const boundsMeters = {
            minX: Number((meshBox.min.x * scale).toFixed(3)),
            maxX: Number((meshBox.max.x * scale).toFixed(3)),
            minY: Number((meshBox.min.y * scale).toFixed(3)),
            maxY: Number((meshBox.max.y * scale).toFixed(3)),
            minZ: Number((meshBox.min.z * scale).toFixed(3)),
            maxZ: Number((meshBox.max.z * scale).toFixed(3)),
            span: Number(((meshBox.max.x - meshBox.min.x) * scale).toFixed(3)),
            length: Number(((meshBox.max.z - meshBox.min.z) * scale).toFixed(3)),
            height: Number(((meshBox.max.y - meshBox.min.y) * scale).toFixed(3))
          };

          // Raycaster from below for each hardpoint
          const hps = config.hardpoints || [];
          const hpAnalysis = [];

          // Meshes inside meshVisual for raycasting
          const raycastMeshes = [];
          meshVisual.traverse(c => {
            if (c.isMesh) raycastMeshes.push(c);
          });

          const raycaster = new THREE.Raycaster();

          for (const hp of hps) {
            const p = hp.localPosition || hp.offset || { x: 0, y: 0, z: 0 };
            const mountType = hp.mountType || hp.type;
            
            // Cast ray upwards in scaled model local space:
            // Point in local space = (p.x / scale, -100, p.z / scale)
            const originLocal = new THREE.Vector3(p.x / scale, -50, p.z / scale);
            const dirLocal = new THREE.Vector3(0, 1, 0);

            // Transform origin & dir to world space to raycast against meshVisual
            innerTransform.updateMatrixWorld(true);
            const originWorld = originLocal.clone().applyMatrix4(innerTransform.matrixWorld);
            const dirWorld = new THREE.Vector3(0, 1, 0).transformDirection(innerTransform.matrixWorld);

            raycaster.set(originWorld, dirWorld);
            const hits = raycaster.intersectObjects(raycastMeshes, true);

            let surfaceHitMeters = null;
            let gapMeters = null;

            if (hits.length > 0) {
              // Convert hit point back to innerTransform local space, then meters
              const hitLocal = hits[0].point.clone().applyMatrix4(new THREE.Matrix4().copy(innerTransform.matrixWorld).invert());
              surfaceHitMeters = {
                x: Number((hitLocal.x * scale).toFixed(3)),
                y: Number((hitLocal.y * scale).toFixed(3)),
                z: Number((hitLocal.z * scale).toFixed(3))
              };
              gapMeters = Number((p.y - surfaceHitMeters.y).toFixed(3));
            }

            hpAnalysis.push({
              id: hp.id,
              mountType,
              pylonHeight: hp.pylonHeight,
              pos: [p.x, p.y, p.z],
              surfaceHit: surfaceHitMeters ? [surfaceHitMeters.x, surfaceHitMeters.y, surfaceHitMeters.z] : null,
              gapY: gapMeters
            });
          }

          // Analyze nozzles
          const eng = config.engines || {};
          const nzs = config.nozzles || eng.nozzles || [];
          const nzAnalysis = [];

          // Find nozzle / exhaust / engine named nodes in template
          const namedNozzleNodes = [];
          template.traverse(child => {
            const name = (child.name || '').toLowerCase();
            if (name.includes('nozzle') || name.includes('exhaust') || name.includes('burner') || name.includes('engine')) {
              namedNozzleNodes.push(child.name);
            }
          });

          for (const nz of nzs) {
            const p = nz.position || nz.offset || { x: 0, y: 0, z: 0 };
            nzAnalysis.push({
              id: nz.id,
              pos: [p.x, p.y, p.z],
              radius: nz.radius
            });
          }

          results[id] = {
            boundsMeters,
            hpCount: hps.length,
            hpAnalysis,
            nozzleCount: nzs.length,
            hasAfterburner: config.hasAfterburner,
            nzAnalysis,
            namedNodes: namedNozzleNodes.slice(0, 10)
          };

        } catch (e) {
          results[id] = { error: e.message };
        }
      }

      return results;
    })()
  `, true);

  fs.writeFileSync('D:/IronHorizon/scripts/aircraft_audit_report.json', JSON.stringify(report, null, 2));
  console.log('Saved audit report to scripts/aircraft_audit_report.json');

  client.close();
  chromeProcess.kill();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
