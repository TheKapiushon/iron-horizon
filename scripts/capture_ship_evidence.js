import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9247;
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

async function captureEvidence() {
  console.log('Launching Chrome for Ship Visual Evidence Capture...');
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

    // Wait for engine, scene and assets to initialize
    await new Promise(r => setTimeout(r, 3000));

    // Setup visual scene in game engine
    const setupScript = `
      (async () => {
        const game = window.game;
        if (!game) throw new Error('window.game not found');

        const renderer = game.renderer;
        const gameState = game.gameState;
        const THREE = await import('/node_modules/.vite/deps/three.js');

        // Stop direct control camera override during photo shoot
        if (renderer.chaseCamera) {
          renderer.chaseCamera.enabled = false;
        }

        // Add a gentle sea water plane if needed
        let waterPlane = renderer.scene.getObjectByName('debugWaterVisualPlane');
        if (!waterPlane) {
          const wGeo = new THREE.PlaneGeometry(3000, 3000);
          wGeo.rotateX(-Math.PI * 0.5);
          const wMat = new THREE.MeshStandardMaterial({
            color: 0x144e75,
            roughness: 0.25,
            metalness: 0.85,
            transparent: true,
            opacity: 0.82
          });
          waterPlane = new THREE.Mesh(wGeo, wMat);
          waterPlane.name = 'debugWaterVisualPlane';
          waterPlane.position.y = 0.0;
          renderer.scene.add(waterPlane);
        }

        return { ready: true };
      })()
    `;

    await cdp.evaluate(setupScript, true);
    console.log('Scene setup ready.');

    // 1. Waterline Side-View: Destroyer (Sovremenny / Arleigh Burke)
    console.log('Capturing Waterline Side-View: Destroyer...');
    const viewDestroyerCode = `
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        const THREE = await import('/node_modules/.vite/deps/three.js');

        // Load / position destroyer at (0, 0, 0)
        let group = renderer.scene.getObjectByName('photoShipDestroyer');
        if (!group) {
          const { createUnitMesh } = await import('/src/render/unitMesh.js');
          const fakeUnit = {
            id: 'photo_destroyer',
            type: 'ship',
            baseClass: 'ship',
            modelId: 'sovremenny-class_destroyer',
            team: 'player',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: 0, y: 0, z: 0 },
            health: 200,
            maxHp: 200,
            length: 156,
            width: 17.3,
            height: 42,
            draftRatio: 0.20,
            waterlineOffset: 0.0
          };
          group = createUnitMesh(fakeUnit);
          group.name = 'photoShipDestroyer';
          renderer.scene.add(group);
        }

        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);

        // Side-view at water level looking directly at the waterline
        // Destroyer length ~156m, width ~17m, height ~42m
        // Camera positioned to the side: X=110, Y=3.5, Z=0 looking at (0, 4.0, 0)
        renderer.camera.position.set(110, 4.0, 10);
        renderer.camera.lookAt(0, 5.0, 0);

        return true;
      })()
    `;
    await cdp.evaluate(viewDestroyerCode, true);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_waterline_destroyer_side.png'));

    // 2. Waterline Side-View: Cruiser (Kirov / Slava)
    console.log('Capturing Waterline Side-View: Battlecruiser...');
    const viewCruiserCode = `
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        const THREE = await import('/node_modules/.vite/deps/three.js');

        let dGroup = renderer.scene.getObjectByName('photoShipDestroyer');
        if (dGroup) dGroup.visible = false;

        let group = renderer.scene.getObjectByName('photoShipCruiser');
        if (!group) {
          const { createUnitMesh } = await import('/src/render/unitMesh.js');
          const fakeUnit = {
            id: 'photo_cruiser',
            type: 'ship',
            baseClass: 'ship',
            modelId: 'kirov-class_cruiser',
            team: 'player',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: 0, y: 0, z: 0 },
            health: 350,
            maxHp: 350,
            length: 252,
            width: 28.5,
            height: 59,
            draftRatio: 0.20,
            waterlineOffset: 0.0
          };
          group = createUnitMesh(fakeUnit);
          group.name = 'photoShipCruiser';
          renderer.scene.add(group);
        }
        group.visible = true;
        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);

        // Side-view at water level: Cruiser length 252m, camera at X=165, Y=6.0, Z=0
        renderer.camera.position.set(165, 6.0, 15);
        renderer.camera.lookAt(0, 8.0, 0);

        return true;
      })()
    `;
    await cdp.evaluate(viewCruiserCode, true);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_waterline_cruiser_side.png'));

    // 3. Waterline Side-View: Frigate (Brandenburg / Type 054A)
    console.log('Capturing Waterline Side-View: Frigate...');
    const viewFrigateCode = `
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        let cGroup = renderer.scene.getObjectByName('photoShipCruiser');
        if (cGroup) cGroup.visible = false;

        let group = renderer.scene.getObjectByName('photoShipFrigate');
        if (!group) {
          const { createUnitMesh } = await import('/src/render/unitMesh.js');
          const fakeUnit = {
            id: 'photo_frigate',
            type: 'ship',
            baseClass: 'ship',
            modelId: 'brandenburg_class_frigate',
            team: 'player',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: 0, y: 0, z: 0 },
            health: 198,
            maxHp: 198,
            length: 139,
            width: 16.7,
            height: 35,
            draftRatio: 0.20,
            waterlineOffset: 0.0
          };
          group = createUnitMesh(fakeUnit);
          group.name = 'photoShipFrigate';
          renderer.scene.add(group);
        }
        group.visible = true;
        group.position.set(0, 0, 0);

        // Side-view at water level: Frigate length 139m, camera at X=95, Y=3.0, Z=0
        renderer.camera.position.set(95, 3.2, 10);
        renderer.camera.lookAt(0, 4.0, 0);

        return true;
      })()
    `;
    await cdp.evaluate(viewFrigateCode, true);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_waterline_frigate_side.png'));

    // 4. SIZE COMPARISON: Destroyer (156m) + Cruiser (252m) + Aircraft Jet (F-15, 19.4m)
    console.log('Capturing Size Comparison: 2 Ships + Aircraft...');
    const comparisonCode = `
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        // Hide all previous photo groups
        ['photoShipDestroyer', 'photoShipCruiser', 'photoShipFrigate'].forEach(n => {
          const g = renderer.scene.getObjectByName(n);
          if (g) g.visible = false;
        });

        let compGroup = renderer.scene.getObjectByName('photoSizeComparisonGroup');
        if (!compGroup) {
          compGroup = new THREE.Group();
          compGroup.name = 'photoSizeComparisonGroup';

          // 1. Cruiser (Kirov, Length 252m) on the left (X = -45)
          const cruiser = createUnitMesh({
            id: 'comp_cruiser',
            type: 'ship',
            baseClass: 'ship',
            modelId: 'kirov-class_cruiser',
            team: 'enemy',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: -45, y: 0, z: 0 },
            length: 252,
            width: 28.5,
            height: 59,
            draftRatio: 0.20
          });
          cruiser.position.set(-45, 0, 0);
          compGroup.add(cruiser);

          // 2. Destroyer (Sovremenny, Length 156m) in the middle (X = 35)
          const destroyer = createUnitMesh({
            id: 'comp_destroyer',
            type: 'ship',
            baseClass: 'ship',
            modelId: 'sovremenny-class_destroyer',
            team: 'player',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: 35, y: 0, z: 0 },
            length: 156,
            width: 17.3,
            height: 42,
            draftRatio: 0.20
          });
          destroyer.position.set(35, 0, 0);
          compGroup.add(destroyer);

          // 3. Aircraft (F-15 Fighter Jet, Length 19.4m, Wingspan 13.1m) parked on floating pontoon / flight pad at (X = 85, Y = 1.0, Z = 20)
          const fighter = createUnitMesh({
            id: 'comp_fighter',
            type: 'fighter',
            baseClass: 'fighter',
            modelId: 'f-15',
            team: 'player',
            heading: 0,
            pitch: 0,
            roll: 0,
            position: { x: 80, y: 1.5, z: 15 },
            gearState: 'DOWN'
          });
          fighter.position.set(80, 1.5, 15);
          compGroup.add(fighter);

          // Pad under fighter
          const padGeo = new THREE.BoxGeometry(22, 1.2, 28);
          const padMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.8 });
          const pad = new THREE.Mesh(padGeo, padMat);
          pad.position.set(80, 0.6, 15);
          compGroup.add(pad);

          renderer.scene.add(compGroup);
        }
        compGroup.visible = true;

        // Elevated 3/4 perspective showing both ships side-by-side with the aircraft
        renderer.camera.position.set(160, 65, 140);
        renderer.camera.lookAt(10, 12, 0);

        return true;
      })()
    `;
    await cdp.evaluate(comparisonCode, true);
    await new Promise(r => setTimeout(r, 2000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ships_and_aircraft_scale_comparison.png'));

    console.log('All screenshots captured successfully!');
  } finally {
    chromeProc.kill();
  }
}

captureEvidence().catch(console.error);
