import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9267;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TARGET_DIR = 'public/models/runtime/USA/USA-Navy/Aircraft Carrier';
const OUTPUT_FILE = path.join(TARGET_DIR, 'uss_nimitz_cvn-68_aircraft_carrier.glb');

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = async () => {
        try {
          await this.send('Runtime.enable');
          resolve();
        } catch (e) { resolve(); }
      };
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.id && this.pending.has(data.id)) {
            const { resolve: res, reject: rej } = this.pending.get(data.id);
            this.pending.delete(data.id);
            if (data.error) rej(data.error);
            else res(data.result);
          }
        } catch (e) {}
      };
    });
  }
  async send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res && res.result ? res.result.value : null;
  }
}

async function exportCleanCarrier() {
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    '--window-size=1280,720',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2000));

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    console.log('Loading original carrier in browser and pruning CAD line wires...');
    const b64Glb = await cdp.evaluate(`
      (async () => {
        const THREE = await import('/node_modules/.vite/deps/three.js');
        const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
        const { modelLoader } = await import('/src/render/modelLoader.js');

        const originalUrl = '/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier_original.glb';
        const gltf = await modelLoader.loadGLB(originalUrl);

        // Clean scene group: keep ONLY solid triangle meshes (skip CAD wireframe lines)
        const cleanScene = new THREE.Group();
        cleanScene.name = 'uss_nimitz_cvn-68_aircraft_carrier';

        let keptMeshes = 0;
        let discardedLines = 0;
        let keptTris = 0;

        gltf.scene.traverse(node => {
          if (node.isLine || (node.isMesh && node.geometry && (!node.geometry.index || node.geometry.index.count === 0))) {
            discardedLines++;
            return;
          }
          if (node.isMesh && node.geometry) {
            const tris = node.geometry.index ? node.geometry.index.count / 3 : 0;
            if (tris > 0) {
              keptMeshes++;
              keptTris += tris;
              const clonedMesh = node.clone();
              cleanScene.add(clonedMesh);
            } else {
              discardedLines++;
            }
          }
        });

        console.log('[EXPORTER] Kept meshes:', keptMeshes, 'tris:', keptTris, 'discarded lines:', discardedLines);

        // Export as binary GLB
        const exporter = new GLTFExporter();
        const glbArrayBuffer = await new Promise((res, rej) => {
          exporter.parse(
            cleanScene,
            (buffer) => res(buffer),
            (err) => rej(err),
            { binary: true }
          );
        });

        // Convert ArrayBuffer to base64 for node transfer
        const bytes = new Uint8Array(glbArrayBuffer);
        let binary = '';
        const len = bytes.byteLength;
        for (let i = 0; i < len; i += 8192) {
          const chunk = bytes.subarray(i, Math.min(i + 8192, len));
          binary += String.fromCharCode.apply(null, chunk);
        }
        return {
          b64: btoa(binary),
          keptMeshes,
          keptTris,
          size: bytes.byteLength
        };
      })()
    `);

    if (b64Glb && b64Glb.b64) {
      const buffer = Buffer.from(b64Glb.b64, 'base64');
      fs.writeFileSync(OUTPUT_FILE, buffer);
      console.log(`Successfully generated optimized runtime copy:`);
      console.log(`- Path: ${OUTPUT_FILE}`);
      console.log(`- Size: ${(buffer.length / (1024 * 1024)).toFixed(2)} MB (Original was 16.55 MB)`);
      console.log(`- Solid meshes kept: ${b64Glb.keptMeshes}`);
      console.log(`- Triangles: ${b64Glb.keptTris}`);
    } else {
      console.error('Export failed:', b64Glb);
    }
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

exportCleanCarrier().catch(console.error);
