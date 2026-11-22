import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9249;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/58f76eb7-1402-4266-895b-87ed2d8a805b';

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
    return res && res.result ? res.result.value : null;
  }
  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    if (res && res.data) {
      fs.writeFileSync(outputPath, Buffer.from(res.data, 'base64'));
      console.log(`Saved screenshot: ${outputPath}`);
    }
  }
}

async function captureAllScreenshots() {
  console.log('Launching Chrome for Stage 88 Screenshot Capture...');
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    '--window-size=1920,1080',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2500));

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
    if (!target) throw new Error('No target page found');

    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('Connected to Chrome via CDP!');

    await new Promise(r => setTimeout(r, 2000));

    // Base scene setup
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        if (!game) throw new Error('window.game not found');
        const renderer = game.renderer;
        const THREE = await import('/node_modules/.vite/deps/three.js');

        if (renderer.chaseCamera) {
          renderer.chaseCamera.enabled = false;
        }

        // Add visual water plane at y = 0
        let waterPlane = renderer.scene.getObjectByName('debugWaterVisualPlane');
        if (!waterPlane) {
          const wGeo = new THREE.PlaneGeometry(4000, 4000);
          wGeo.rotateX(-Math.PI * 0.5);
          const wMat = new THREE.MeshStandardMaterial({
            color: 0x1a5276,
            roughness: 0.15,
            metalness: 0.85,
            transparent: true,
            opacity: 0.85
          });
          waterPlane = new THREE.Mesh(wGeo, wMat);
          waterPlane.name = 'debugWaterVisualPlane';
          waterPlane.position.y = 0.0;
          renderer.scene.add(waterPlane);
        }

        // Helper to clear existing photo ships
        window._clearPhotoShips = () => {
          ['photoShipCarrier', 'photoShipFrigate', 'photoShipDestroyer', 'photoShipCruiser'].forEach(name => {
            const obj = renderer.scene.getObjectByName(name);
            if (obj) renderer.scene.remove(obj);
          });
        };

        return { ready: true };
      })()
    `, true);

    // 1. CARRIER SIDE WATERLINE VIEW
    console.log('Capturing Carrier Side Waterline View...');
    await cdp.evaluate(`
      (async () => {
        window._clearPhotoShips();
        const game = window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const carrierUnit = {
          id: 'photo_carrier',
          type: 'uss_nimitz_cvn-68_aircraft_carrier',
          modelId: 'uss_nimitz_cvn-68_aircraft_carrier',
          team: 'player',
          heading: 0,
          position: { x: 0, y: 13.80, z: 0 },
          health: 1200,
          maxHp: 1200,
          waterlineOffset: 13.80
        };

        const group = createUnitMesh(carrierUnit);
        group.name = 'photoShipCarrier';
        group.position.set(0, 13.80, 0);
        renderer.scene.add(group);

        // Position camera for side waterline profile view of USS Nimitz
        // Length 332m, height 73m. Camera side elevation looking right at the waterline
        renderer.camera.position.set(240, 6.0, 15);
        renderer.camera.lookAt(0, 10.0, 0);

        // Wait 3.5s for Draco model and deck instanced aircraft to finish loading
        await new Promise(r => setTimeout(r, 3500));
        return true;
      })()
    `, true);

    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage88_carrier_side_waterline.png'));

    // 2. CARRIER TOP-DOWN DECK AIRCRAFT VIEW
    console.log('Capturing Carrier Top-Down Deck Aircraft View...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        // Position camera high above carrier looking straight down onto the flight deck
        renderer.camera.position.set(0, 280, 0);
        renderer.camera.lookAt(0, 8.6, 0);
        return true;
      })()
    `, true);

    await new Promise(r => setTimeout(r, 500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage88_carrier_deck_topdown.png'));

    // 3. FRIGATE SIDE WATERLINE VIEW
    console.log('Capturing Frigate Side Waterline View...');
    await cdp.evaluate(`
      (async () => {
        window._clearPhotoShips();
        const game = window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const frigateUnit = {
          id: 'photo_frigate',
          type: 'brandenburg_class_frigate',
          modelId: 'brandenburg_class_frigate',
          team: 'player',
          heading: 0,
          position: { x: 0, y: 1.55, z: 0 },
          health: 300,
          maxHp: 300,
          waterlineOffset: 1.55
        };

        const group = createUnitMesh(frigateUnit);
        group.name = 'photoShipFrigate';
        group.position.set(0, 1.55, 0);
        renderer.scene.add(group);

        // Brandenburg length 139m. Camera at water level looking at side profile
        renderer.camera.position.set(95, 3.5, 0);
        renderer.camera.lookAt(0, 4.0, 0);

        await new Promise(r => setTimeout(r, 2500));
        return true;
      })()
    `, true);

    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage88_frigate_side_waterline.png'));

    // 4. DESTROYER SIDE WATERLINE VIEW
    console.log('Capturing Destroyer Side Waterline View...');
    await cdp.evaluate(`
      (async () => {
        window._clearPhotoShips();
        const game = window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const destroyerUnit = {
          id: 'photo_destroyer',
          type: 'sovremenny-class_destroyer',
          modelId: 'sovremenny-class_destroyer',
          team: 'player',
          heading: 0,
          position: { x: 0, y: 2.55, z: 0 },
          health: 350,
          maxHp: 350,
          waterlineOffset: 2.55
        };

        const group = createUnitMesh(destroyerUnit);
        group.name = 'photoShipDestroyer';
        group.position.set(0, 2.55, 0);
        renderer.scene.add(group);

        renderer.camera.position.set(110, 3.5, 0);
        renderer.camera.lookAt(0, 4.5, 0);

        await new Promise(r => setTimeout(r, 2500));
        return true;
      })()
    `, true);

    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage88_destroyer_side_waterline.png'));

    // 5. CRUISER SIDE WATERLINE VIEW
    console.log('Capturing Cruiser Side Waterline View...');
    await cdp.evaluate(`
      (async () => {
        window._clearPhotoShips();
        const game = window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const cruiserUnit = {
          id: 'photo_cruiser',
          type: 'kirov-class_cruiser',
          modelId: 'kirov-class_cruiser',
          team: 'player',
          heading: 0,
          position: { x: 0, y: 13.0, z: 0 },
          health: 500,
          maxHp: 500,
          waterlineOffset: 13.0
        };

        const group = createUnitMesh(cruiserUnit);
        group.name = 'photoShipCruiser';
        group.position.set(0, 13.0, 0);
        renderer.scene.add(group);

        // Kirov length 252m. Camera positioned for side waterline view
        renderer.camera.position.set(175, 5.0, 0);
        renderer.camera.lookAt(0, 6.0, 0);

        await new Promise(r => setTimeout(r, 2500));
        return true;
      })()
    `, true);

    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage88_cruiser_side_waterline.png'));

    console.log('All 5 Stage 88 screenshots successfully captured and saved to brain directory!');
  } finally {
    chromeProc.kill();
  }
}

captureAllScreenshots().catch(console.error);
