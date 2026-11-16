import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import modelsCatalog from '../data/models.json' assert { type: 'json' };

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9299;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

let passedTests = 0;
let totalTests = 0;
const resultsTable = [];

function recordTest(suite, testName, expected, actual, pass) {
  totalTests++;
  if (pass) passedTests++;
  resultsTable.push({
    Suite: suite,
    Test: testName,
    Expected: String(expected),
    Actual: String(actual),
    Status: pass ? 'PASS ✓' : 'FAIL ✗'
  });
  console.log(`[${pass ? 'PASS ✓' : 'FAIL ✗'}] ${suite} :: ${testName} -> Expected: ${expected} | Actual: ${actual}`);
}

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
      this.ws.onopen = () => resolve();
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
        } catch (e) {
          console.error('CDP parse error:', e);
        }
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

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outputPath, buffer);
    console.log(`[Screenshot] Saved: ${outputPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function runImportedModelsVerification() {
  console.log('========================================================================');
  console.log(' IRON HORIZON - IMPORTED 3D MODELS, ANIMATIONS & NORMALIZATION TEST SUITE');
  console.log('========================================================================\n');

  // PART 1: Static Verification of data/models.json & Assets
  console.log('--- PART 1: Static Metadata & Catalog Verification ---');
  const catalogModels = modelsCatalog.models || {};
  const realModels = Object.values(catalogModels).filter(m => !m.isPlaceholder);
  const modelKeys = realModels.map(m => m.id);

  recordTest('Catalog Integrity', 'Model count', 35, realModels.length, realModels.length === 35);
  recordTest('Catalog Metadata', 'Metadata exists', true, Boolean(modelsCatalog.metadata), Boolean(modelsCatalog.metadata));
  recordTest('Catalog Compression', 'Compressed total size < 220 MB', true, modelsCatalog.metadata.totalCompressedMB < 220, modelsCatalog.metadata.totalCompressedMB < 220);
  recordTest('Catalog Placeholder', 'Procedural placeholder slot enabled', true, modelsCatalog.placeholderSlot?.enabled, modelsCatalog.placeholderSlot?.enabled === true);

  // Check files on disk in assets/runtime_models and public/models/runtime
  let allRuntimeExist = true;
  for (const m of realModels) {
    const publicPath = path.join('D:/IronHorizon/public', m.runtimePath.replace(/^\//, ''));
    if (!fs.existsSync(publicPath)) {
      allRuntimeExist = false;
      console.warn(`Missing runtime file: ${publicPath}`);
    }
  }
  recordTest('Runtime Files', 'All 35 compressed GLB files exist in public/models/runtime', true, allRuntimeExist, allRuntimeExist);

  // PART 2: Start Vite Dev Server
  console.log('\n--- PART 2: Starting Local Dev Server ---');
  const viteProcess = spawn('npx.cmd', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe',
    shell: true
  });

  viteProcess.stdout.on('data', d => {
    // console.log(`[Vite] ${d}`);
  });
  viteProcess.stderr.on('data', d => {
    // console.error(`[Vite err] ${d}`);
  });

  // Wait for server to be responsive
  let serverReady = false;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const resp = await fetch(URL);
      if (resp.ok) {
        serverReady = true;
        console.log(`Vite server running at ${URL}`);
        break;
      }
    } catch (e) {}
  }

  if (!serverReady) {
    console.error('Failed to start Vite dev server.');
    viteProcess.kill();
    process.exit(1);
  }

  // PART 3: Launch Chrome Headless
  console.log('\n--- PART 3: Launching Headless Chrome for 3D Verification ---');
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--window-size=1600,1000',
    '--no-first-run',
    '--no-default-browser-check',
    '--user-data-dir=' + path.join(process.env.TEMP || 'C:\\Temp', 'chrome_ih_model_test_' + Date.now())
  ]);

  let cdpConnected = false;
  let client = null;

  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      if (resp.ok) {
        const list = await resp.json();
        if (list && list.length > 0 && list[0].webSocketDebuggerUrl) {
          client = new CDPClient(list[0].webSocketDebuggerUrl);
          await client.connect();
          cdpConnected = true;
          console.log(`Connected to Chrome CDP WebSocket: ${list[0].webSocketDebuggerUrl}`);
          break;
        }
      }
    } catch (e) {}
  }

  if (!cdpConnected || !client) {
    console.error('Failed to connect to Chrome CDP.');
    chromeProcess.kill();
    viteProcess.kill();
    process.exit(1);
  }

  try {
    await client.send('Network.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await client.send('Page.navigate', { url: URL });

    // Wait for page load and window.__ironHorizon
    console.log('Waiting for engine initialization in browser...');
    let engineReady = false;
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      try {
        const val = await client.evaluate('Boolean(window.__ironHorizon && window.__ironHorizon.modelLoader)');
        if (val) {
          engineReady = true;
          break;
        }
      } catch (e) {}
    }

    recordTest('Engine Initialization', 'Game engine & ModelLoader loaded on window', true, engineReady, engineReady);

    // PART 4: Test Async Loading of Models Across All Classes
    console.log('\n--- PART 4: In-Browser Model Loading & Draco Decompression ---');
    
    const sampleTestModels = [
      'f-16',
      'f-22',
      'f-35',
      'b-52',
      'tu-160',
      'tu-22',
      'mig-21',
      'su-27',
      'chieftain_mk-5',
      'is-7_heavy_tank',
      'russian_tank_kv-122_prototype',
      's-400',
      'patriot',
      'uss_nimitz_cvn-68_aircraft_carrier',
      'kirov-class_cruiser',
      'roose-type-054a_class_frigate'
    ];

    const loadResults = await client.evaluate(`
      (async () => {
        const loader = window.__ironHorizon.modelLoader;
        const catalog = window.__ironHorizon.modelCatalog.models;
        const testKeys = ${JSON.stringify(sampleTestModels)};
        const results = [];
        
        const memBefore = performance.memory ? performance.memory.usedJSHeapSize : 0;
        const tStart = performance.now();

        for (const key of testKeys) {
          const t0 = performance.now();
          const template = await loader.loadModel(key);
          const t1 = performance.now();
          const conf = window.__ironHorizon.modelConfig[key];

          let meshCount = 0;
          let triCount = 0;
          if (template) {
            template.traverse(child => {
              if (child.isMesh) {
                meshCount++;
                if (child.geometry && child.geometry.attributes.position) {
                  triCount += child.geometry.index ? (child.geometry.index.count / 3) : (child.geometry.attributes.position.count / 3);
                }
              }
            });
          }

          results.push({
            key,
            loaded: Boolean(template),
            loadTimeMs: Number((t1 - t0).toFixed(1)),
            meshCount,
            triCount: Math.round(triCount),
            scale: conf ? conf.scale : 1.0,
            groundOffset: conf ? conf.groundOffset : 0,
            waterlineOffset: conf ? conf.waterlineOffset : 0
          });
        }

        const totalTime = Number((performance.now() - tStart).toFixed(1));
        const memAfter = performance.memory ? performance.memory.usedJSHeapSize : 0;
        const memGrowthMB = Number(((memAfter - memBefore) / 1024 / 1024).toFixed(2));

        return { results, totalTime, memGrowthMB };
      })()
    `);

    recordTest('Model Loading', 'All sampled models loaded successfully', true, loadResults.results.every(r => r.loaded), loadResults.results.every(r => r.loaded));
    console.log(`Total load time for ${sampleTestModels.length} distinct models: ${loadResults.totalTime} ms, Memory growth: ${loadResults.memGrowthMB} MB`);

    // PART 5: Normalization & Proportions Verification
    console.log('\n--- PART 5: Scale Normalization & Proportions Verification ---');
    const normCheck = await client.evaluate(`
      (() => {
        const loader = window.__ironHorizon.modelLoader;
        const fighterInst = loader.createInstance('f-16', 'player');
        const bomberInst = loader.createInstance('b-52', 'player');
        const carrierInst = loader.createInstance('uss_nimitz_cvn-68_aircraft_carrier', 'player');
        const tankInst = loader.createInstance('chieftain_mk-5', 'player');
        const samInst = loader.createInstance('s-400', 'player');

        // Measure pure vehicle geometry bounds (innerModelTransform)
        const innerFighter = fighterInst.getObjectByName('innerModelTransform') || fighterInst;
        const innerBomber = bomberInst.getObjectByName('innerModelTransform') || bomberInst;
        const innerCarrier = carrierInst.getObjectByName('innerModelTransform') || carrierInst;
        const innerTank = tankInst.getObjectByName('innerModelTransform') || tankInst;
        const innerSam = samInst.getObjectByName('innerModelTransform') || samInst;

        const boxFighter = new window.THREE.Box3().setFromObject(innerFighter);
        const boxBomber = new window.THREE.Box3().setFromObject(innerBomber);
        const boxCarrier = new window.THREE.Box3().setFromObject(innerCarrier);
        const boxTank = new window.THREE.Box3().setFromObject(innerTank);
        const boxSam = new window.THREE.Box3().setFromObject(innerSam);

        const sizeFighter = new window.THREE.Vector3(); boxFighter.getSize(sizeFighter);
        const sizeBomber = new window.THREE.Vector3(); boxBomber.getSize(sizeBomber);
        const sizeCarrier = new window.THREE.Vector3(); boxCarrier.getSize(sizeCarrier);
        const sizeTank = new window.THREE.Vector3(); boxTank.getSize(sizeTank);
        const sizeSam = new window.THREE.Vector3(); boxSam.getSize(sizeSam);

        // Max horizontal dimension (length or wingspan)
        const fighterLen = Math.max(sizeFighter.x, sizeFighter.z);
        const bomberLen = Math.max(sizeBomber.x, sizeBomber.z);
        const carrierLen = Math.max(sizeCarrier.x, sizeCarrier.z);
        const tankLen = Math.max(sizeTank.x, sizeTank.z);

        return {
          fighterLen: Number(fighterLen.toFixed(2)),
          bomberLen: Number(bomberLen.toFixed(2)),
          carrierLen: Number(carrierLen.toFixed(2)),
          tankLen: Number(tankLen.toFixed(2)),
          bomberLargerThanFighter: bomberLen > (fighterLen * 2.0),
          carrierLargerThanTank: carrierLen > (tankLen * 5.0)
        };
      })()
    `);

    recordTest('Normalization', 'Bomber visibly larger than fighter (>2x)', true, normCheck.bomberLargerThanFighter, normCheck.bomberLargerThanFighter);
    recordTest('Normalization', 'Carrier visibly larger than tank (>5x)', true, normCheck.carrierLargerThanTank, normCheck.carrierLargerThanTank);
    console.log(`Calculated In-Game Bounds: Fighter=${normCheck.fighterLen}m, Bomber=${normCheck.bomberLen}m, Carrier=${normCheck.carrierLen}m, Tank=${normCheck.tankLen}m`);

    // PART 6: Animation Manager Functionality
    console.log('\n--- PART 6: Model Animation Hooks & State Machine Verification ---');
    const animCheck = await client.evaluate(`
      (() => {
        const loader = window.__ironHorizon.modelLoader;
        const animMgr = window.__ironHorizon.modelAnimationManager;
        
        // 1. Aircraft Landing Gear & G-Key Toggle
        const f35Inst = loader.createInstance('f-35', 'player');
        const dummyJet = { domain: 'air', type: 'fighter', speed: 8, altitude: 2, heading: 0, pitch: 0, roll: 0 };
        
        // Initial state
        animMgr.update(f35Inst, dummyJet, 0.016, null);
        const initGearState = f35Inst.userData.animState.gear.state;
        const initGearProg = f35Inst.userData.animState.gear.progress;

        // Press G key -> starts retracting
        animMgr.update(f35Inst, dummyJet, 0.016, { toggleGear: true });
        const toggleRetracting = f35Inst.userData.animState.gear.state;

        // Retract after high speed / altitude takeoff
        dummyJet.speed = 25; dummyJet.altitude = 35;
        animMgr.update(f35Inst, dummyJet, 0.8, null);
        const takeoffGearState = f35Inst.userData.animState.gear.state;
        const takeoffGearProg = f35Inst.userData.animState.gear.progress;

        // 2. Bomb Bay Doors
        animMgr.update(f35Inst, dummyJet, 0.016, { dropAirToGround: true });
        const bayOpen = f35Inst.userData.animState.bombBay.isOpen;

        // 3. Tank Turret Yaw and Gun Recoil
        const tankInst = loader.createInstance('chieftain_mk-5', 'player');
        const dummyTank = { domain: 'land', type: 'tank', heading: 0, turretYaw: 0.785, turretPitch: 0.15, barrelRecoil: 0.35 };
        animMgr.update(tankInst, dummyTank, 0.016, null);
        const turretYaw = tankInst.userData.animState.artillery.turretNode ? tankInst.userData.animState.artillery.turretNode.rotation.y : 0;
        const barrelRecoil = tankInst.userData.animState.artillery.barrelNode ? tankInst.userData.animState.artillery.barrelNode.position.z : 0;

        // 4. SAM Canister Elevation
        const samInst = loader.createInstance('s-400', 'player');
        const dummySam = { domain: 'land', type: 'sam_long', launcherElevation: 1.0 };
        animMgr.update(samInst, dummySam, 0.5, null);
        const samElev = samInst.userData.animState.missiles.currentElevation;

        // 5. Radar Rotation
        const radarInitial = samInst.userData.animState.radar.angle;
        animMgr.update(samInst, dummySam, 0.5, null);
        const radarRotated = samInst.userData.animState.radar.angle > radarInitial;

        // 6. LOD Distance Optimization
        const dummyCam = new window.THREE.PerspectiveCamera();
        dummyCam.position.set(0, 0, 200); // 200m away (> 140m threshold)
        dummyTank.position = new window.THREE.Vector3(0, 0, 0);
        animMgr.update(tankInst, dummyTank, 0.016, null, dummyCam);
        const isFarLOD = tankInst.userData.animState.lod.isFar;

        return {
          initGearState,
          toggleRetracting,
          takeoffGearState,
          takeoffGearProg,
          bayOpen,
          turretYaw: Number(turretYaw.toFixed(3)),
          barrelRecoil: Number(barrelRecoil.toFixed(3)),
          samElev: Number(samElev.toFixed(3)),
          radarRotated,
          isFarLOD
        };
      })()
    `);

    recordTest('Animation Gear', 'Gear initial state is DOWN', 'DOWN', animCheck.initGearState, animCheck.initGearState === 'DOWN');
    recordTest('Animation Gear', 'G key initiates RETRACTING', 'RETRACTING', animCheck.toggleRetracting, animCheck.toggleRetracting === 'RETRACTING');
    recordTest('Animation Gear', 'Automatic takeoff retraction to UP (progress: 1.0)', true, animCheck.takeoffGearProg >= 0.99, animCheck.takeoffGearProg >= 0.99);
    recordTest('Animation Bay', 'Bomb bay opens on dropAirToGround', true, animCheck.bayOpen, animCheck.bayOpen === true);
    recordTest('Animation Turret', 'Chieftain turret traverses to aim yaw (0.785 rad)', true, Math.abs(animCheck.turretYaw - 0.785) < 0.01, Math.abs(animCheck.turretYaw - 0.785) < 0.01);
    recordTest('Animation SAM', 'S-400 missile canisters erect towards 90 deg', true, animCheck.samElev > 1.0, animCheck.samElev > 1.0);
    recordTest('Animation Radar', 'Radar antenna rotates continuously', true, animCheck.radarRotated, animCheck.radarRotated === true);
    recordTest('Performance LOD', 'Distance > 140m activates LOD Far flag', true, animCheck.isFarLOD, animCheck.isFarLOD === true);

    // PART 7: Visual Scene Construction & Screenshots
    console.log('\n--- PART 7: Visual Scene Construction & Screenshot Capture ---');
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

    // Scene 1: Fleet & Roster Overview
    await client.evaluate(`
      (() => {
        const scene = window.__ironHorizon.renderer.scene;
        const loader = window.__ironHorizon.modelLoader;
        
        // Remove existing ambient units to create a pristine exhibition line-up
        const testFleetGroup = new window.THREE.Group();
        testFleetGroup.name = 'testFleetGroup';

        // 1. Aircraft Formation (F-16, F-22, F-35, Su-27, MiG-29, B-52, Tu-160)
        const planes = ['f-16', 'f-22', 'f-35', 'su-27', 'mig-29', 'b-52', 'tu-160'];
        planes.forEach((id, idx) => {
          const inst = loader.createInstance(id, 'player');
          if (inst) {
            inst.position.set((idx - 3) * 16, 25, 40);
            testFleetGroup.add(inst);
          }
        });

        // 2. Armor & Air Defense Line (Chieftain, IS-7, T29, KV-122, S-400, Patriot)
        const ground = ['chieftain_mk-5', 'is-7_heavy_tank', 't29_heavy_tank', 'russian_tank_kv-122_prototype', 's-400', 'patriot'];
        ground.forEach((id, idx) => {
          const inst = loader.createInstance(id, (idx % 2 === 0) ? 'player' : 'enemy');
          if (inst) {
            inst.position.set((idx - 2.5) * 12, 1.0, 10);
            testFleetGroup.add(inst);
          }
        });

        // 3. Naval Capital Ships & Combatants
        const ships = ['uss_nimitz_cvn-68_aircraft_carrier', 'kirov-class_cruiser', 'roose-type-054a_class_frigate'];
        ships.forEach((id, idx) => {
          const inst = loader.createInstance(id, 'player');
          if (inst) {
            inst.position.set((idx - 1) * 60, 0.45, -80);
            testFleetGroup.add(inst);
          }
        });

        scene.add(testFleetGroup);

        // Position camera for grand overview
        const camera = window.__ironHorizon.renderer.camera;
        camera.position.set(0, 50, 110);
        camera.lookAt(0, 10, 0);
      })()
    `);

    await sleep(800);
    const shotOverview = path.join(ARTIFACT_DIR, 'imported_models_fleet_overview.png');
    await client.captureScreenshot(shotOverview);

    // Scene 2: Close-up Aircraft with Landing Gear
    await client.evaluate(`
      (() => {
        const camera = window.__ironHorizon.renderer.camera;
        const testGroup = window.__ironHorizon.renderer.scene.getObjectByName('testFleetGroup');
        if (testGroup) {
          testGroup.position.set(0, 0, 0);
        }
        // Focus on F-35 and F-22 in mid-flight / approach
        camera.position.set(0, 28, 65);
        camera.lookAt(0, 25, 40);
      })()
    `);

    await sleep(500);
    const shotAir = path.join(ARTIFACT_DIR, 'imported_models_aircraft_gear.png');
    await client.captureScreenshot(shotAir);

    // Scene 3: Close-up Armor, Artillery & SAM Launchers
    await client.evaluate(`
      (() => {
        const camera = window.__ironHorizon.renderer.camera;
        // Focus on Chieftain MBT and S-400 erect canisters
        camera.position.set(5, 5, 26);
        camera.lookAt(0, 2, 10);
      })()
    `);

    await sleep(500);
    const shotGround = path.join(ARTIFACT_DIR, 'imported_models_armor_artillery.png');
    await client.captureScreenshot(shotGround);

  } finally {
    if (client) client.close();
    chromeProcess.kill();
    viteProcess.kill();
  }

  // Summary Table
  console.log('\n========================================================================');
  console.log(` ALL IMPORTED MODEL VERIFICATION TESTS: ${passedTests} / ${totalTests} Passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
  console.log('========================================================================');
  console.table(resultsTable);

  if (passedTests < totalTests) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runImportedModelsVerification().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
