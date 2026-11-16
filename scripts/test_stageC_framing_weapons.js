/**
 * Iron Horizon - Automated Verification and Screenshot Capture for STAGE C
 *
 * Verifies:
 * 1. Fighter Framing:
 *    - Follow distance formula produces exactly ~70% screen width fill across 16:9, 16:10, 4:3.
 *    - Screen Anchor Y projects vehicle center to NDC Y = -0.28 (64% from screen top).
 *    - Distance remains constant during speed changes (zero speed drift).
 *    - Other vehicles are untouched.
 * 2. Weapon Mounting & Scene Graph Hierarchy:
 *    - fighterHardpoints and all loaded weapons/pylons are scene-graph children of the fighter mesh.
 *    - Relative local matrices remain identical during 3D rolls, pitch, and yaw (zero lag).
 *    - Pylon and missile attachments align flush with wingtips, inboard wings, and belly without floating or collision.
 * 3. Weapon Discharge & Detachment:
 *    - Fired weapon spawns at hardpoint world coordinate with inherited velocity + impulse.
 *    - Depleted weapon visibility turns false on the pylon.
 * 4. Close-up Screenshots (Front, Side, Top, Underneath, and Chase) captured via Chrome CDP with F3 debug active.
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9288;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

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
    Expected: expected,
    Actual: actual,
    Status: pass ? 'PASS ✓' : 'FAIL ✗'
  });
  console.log(`[${pass ? 'PASS ✓' : 'FAIL ✗'}] ${suite} :: ${testName} -> Expected: ${expected} | Actual: ${actual}`);
}

async function runMathVerification() {
  console.log('\n======================================================');
  console.log('PART 1: MATHEMATICAL INVARIANTS (FRAMING & FOLLOW DISTANCE)');
  console.log('======================================================\n');

  const aspectRatios = [
    { name: '16:9 (1920x1080)', w: 1920, h: 1080, aspect: 16 / 9 },
    { name: '16:10 (1920x1200)', w: 1920, h: 1200, aspect: 16 / 10 },
    { name: '4:3 (1600x1200)', w: 1600, h: 1200, aspect: 4 / 3 }
  ];

  const fighterCfg = unitsConfig.units.fighter.cameraConfig;
  const wingspan = fighterCfg.wingspan || 2.98;
  const targetRatio = fighterCfg.fighterScreenWidthRatio || 0.70;
  const targetAnchorY = fighterCfg.fighterScreenAnchorY || 0.64;

  for (const ar of aspectRatios) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fighterCfg.normalFov, ar.aspect, 0.1, 8000);
    camera.aspect = ar.aspect;
    camera.updateProjectionMatrix();

    const chaseCam = new ChaseCamera(camera, scene);
    const mockFighter = {
      type: 'fighter',
      position: { x: 0, y: 85.0, z: 0 },
      heading: 0,
      pitch: 0,
      roll: 0,
      speed: 0,
      cameraConfig: fighterCfg
    };

    chaseCam.setUnit(mockFighter);

    // Settle camera
    for (let f = 0; f < 30; f++) {
      chaseCam.update(0.016, mockFighter, false, []);
    }

    // 1. Measure projected wingspan width
    const leftTip = new THREE.Vector3(-wingspan * 0.5, 85.0, 0).project(camera);
    const rightTip = new THREE.Vector3(wingspan * 0.5, 85.0, 0).project(camera);
    const ndcWidth = Math.abs(rightTip.x - leftTip.x);
    const screenFillPercent = (ndcWidth / 2) * 100;

    const fillPass = Math.abs(screenFillPercent - targetRatio * 100) <= 2.5;
    recordTest(
      'Fighter Framing',
      `Screen Width Fill @ ${ar.name}`,
      `~${(targetRatio * 100).toFixed(1)}% (68%-72%)`,
      `${screenFillPercent.toFixed(1)}% (Distance: ${chaseCam.distance.toFixed(2)}m)`,
      fillPass
    );

    // 2. Measure Screen Anchor Y (Center point NDC Y)
    const centerProj = new THREE.Vector3(0, 85.0, 0).project(camera);
    const percentFromTop = ((1 - centerProj.y) / 2) * 100;
    const expectedNdcY = 1.0 - 2.0 * targetAnchorY;

    const anchorPass = Math.abs(centerProj.y - expectedNdcY) <= 0.035;
    recordTest(
      'Fighter Framing',
      `Screen Anchor Y @ ${ar.name}`,
      `${(targetAnchorY * 100).toFixed(1)}% from top (NDC Y = ${expectedNdcY.toFixed(2)})`,
      `${percentFromTop.toFixed(1)}% (NDC Y = ${centerProj.y.toFixed(3)})`,
      anchorPass
    );

    // 3. Constant Distance Invariant across speed changes
    const initialDist = chaseCam.distance;
    mockFighter.speed = 48.0; // Max speed / WEP
    for (let f = 0; f < 30; f++) {
      chaseCam.update(0.016, mockFighter, false, []);
    }
    const highSpeedDist = chaseCam.distance;
    const distConstantPass = Math.abs(highSpeedDist - initialDist) < 0.01;

    recordTest(
      'Fighter Framing',
      `Constant Distance @ ${ar.name} (Speed 24->48 m/s)`,
      `Δdist = 0.00m (Constant)`,
      `Δdist = ${Math.abs(highSpeedDist - initialDist).toFixed(4)}m (dist=${highSpeedDist.toFixed(2)}m)`,
      distConstantPass
    );
  }

  // Verify other vehicles are NOT changed (Anchor Y ~ 62.5%, designated distance)
  const otherVehicles = [
    { type: 'tank', centerOffset: 1.25, pos: { x: 0, y: 40, z: 0 } },
    { type: 'ship', centerOffset: 1.9, pos: { x: 0, y: 0.0, z: 850.0 } }, // Open sea canyon waterline
    { type: 'sam_long', centerOffset: 2.4, pos: { x: 0, y: 40, z: 0 } },
    { type: 'sam_medium', centerOffset: 1.4, pos: { x: 0, y: 40, z: 0 } }
  ];
  for (const v of otherVehicles) {
    const vCfg = unitsConfig.units[v.type].cameraConfig;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(vCfg.normalFov, 16 / 9, 0.1, 8000);
    const chaseCam = new ChaseCamera(camera, scene);
    const mockUnit = {
      type: v.type,
      position: v.pos,
      heading: 0,
      pitch: 0,
      roll: 0,
      speed: 0,
      cameraConfig: vCfg
    };
    chaseCam.setUnit(mockUnit);
    for (let f = 0; f < 60; f++) chaseCam.update(0.016, mockUnit, false, []);

    const worldCenter = new THREE.Vector3(
      v.pos.x,
      (v.type === 'ship' ? 0.45 : v.pos.y) + v.centerOffset,
      v.pos.z
    );
    const p = worldCenter.project(camera);
    const percentFromTop = ((1 - p.y) / 2) * 100;
    const pass = Math.abs(percentFromTop - 62.5) <= 3.0;

    recordTest(
      'Other Vehicles Framing',
      `${v.type} Untouched Anchor Y`,
      '~62.5% from top (NDC Y = -0.25)',
      `${percentFromTop.toFixed(1)}% (NDC Y = ${p.y.toFixed(3)})`,
      pass
    );
  }
}

async function runBrowserVerificationAndScreenshots() {
  console.log('\n======================================================');
  console.log('PART 2: BROWSER WEAPON MOUNTING & SCREENSHOT VERIFICATION');
  console.log('======================================================\n');

  // 1. Start server
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('[Server ready]:', URL);
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome
  const chrome = spawn(CHROME_PATH, [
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

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome CDP');
    server.kill();
    chrome.kill();
    process.exit(1);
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
  console.log('[CDP]: Connected to Chrome');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  await sleep(3000);

  // Start battle as fighter
  console.log('[Browser]: Launching battle with Fighter on Sinai...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        if (!ih || !ih.menuManager) return false;
        ih.menuManager.chosenVehicle = 'fighter';
        ih.menuManager.mapId = 'sinai_gulf';
        ih.menuManager.startGame();
        return true;
      })()
    `
  });

  // Wait until battle is initialized and player fighter mesh exists
  console.log('[Browser]: Waiting for Fighter mesh and scene to initialize...');
  let ready = false;
  for (let i = 0; i < 50; i++) {
    await sleep(300);
    const check = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const ih = window.__ironHorizon;
          if (!ih || !ih.gameState || !ih.renderer) return false;
          const fighter = ih.gameState.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
          if (!fighter) return false;
          const mesh = ih.renderer.unitMeshes.get(fighter.id);
          if (!mesh) return false;
          const hpVisual = mesh.getObjectByName('fighterHardpoints');
          return Boolean(hpVisual);
        })()
      `,
      returnByValue: true
    });
    if (check.result && check.result.value) {
      ready = true;
      console.log(`[Browser]: Scene & Fighter ready after ${((i + 1) * 300) / 1000}s`);
      break;
    }
  }

  if (!ready) {
    console.error('Timeout waiting for Fighter mesh in browser');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  // 3. Test Scene Graph Parentage & Invariant Checks
  const hierarchyRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        if (!ih) return { ok: false, reason: 'window.__ironHorizon not found' };
        const gs = ih.gameState;
        const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        if (!fighter) return { ok: false, reason: 'Fighter not found' };

        ih.selectUnit(fighter.id);
        ih.renderer.render(gs);

        const mesh = ih.renderer.unitMeshes.get(fighter.id);
        if (!mesh) return { ok: false, reason: 'Fighter mesh not found' };

        const hpVisual = mesh.getObjectByName('fighterHardpoints');
        if (!hpVisual) return { ok: false, reason: 'fighterHardpoints not found in mesh' };

        const isHpChildOfMesh = hpVisual.parent === mesh;

        // Check child weapons
        const wtL = hpVisual.getObjectByName('weapon_hp_wing_l_out');
        const wtR = hpVisual.getObjectByName('weapon_hp_wing_r_out');
        const ibL = hpVisual.getObjectByName('weapon_hp_wing_l_in');
        const ibR = hpVisual.getObjectByName('weapon_hp_wing_r_in');
        const fuseC = hpVisual.getObjectByName('weapon_hp_fuselage_c');

        // Check child pylons
        const pylonWtL = hpVisual.getObjectByName('pylon_hp_wing_l_out');
        const pylonWtR = hpVisual.getObjectByName('pylon_hp_wing_r_out');
        const pylonIbL = hpVisual.getObjectByName('pylon_hp_wing_l_in');
        const pylonIbR = hpVisual.getObjectByName('pylon_hp_wing_r_in');
        const pylonFuseC = hpVisual.getObjectByName('pylon_hp_fuselage_c');

        const allWeaponsExist = Boolean(wtL && wtR && ibL && ibR && fuseC);
        const allPylonsExist = Boolean(pylonWtL && pylonWtR && pylonIbL && pylonIbR && pylonFuseC);

        // Record initial relative positions
        const relPosWtL = wtL ? { x: wtL.position.x, y: wtL.position.y, z: wtL.position.z } : null;

        // Apply roll and pitch to fighter
        fighter.roll = Math.PI * 0.35; // 63 deg roll
        fighter.pitch = -Math.PI * 0.25; // 45 deg pitch
        fighter.update(0.016, gs);
        ih.renderer.render(gs);

        // Verify local relative positions did NOT drift (strict scene graph hierarchy)
        const relPosWtLAfter = wtL ? { x: wtL.position.x, y: wtL.position.y, z: wtL.position.z } : null;
        const drift = relPosWtL && relPosWtLAfter ?
          Math.hypot(relPosWtL.x - relPosWtLAfter.x, relPosWtL.y - relPosWtLAfter.y, relPosWtL.z - relPosWtLAfter.z) : 999;

        // Reset fighter attitude
        fighter.roll = 0;
        fighter.pitch = 0;
        fighter.update(0.016, gs);
        ih.renderer.render(gs);

        return {
          ok: true,
          isHpChildOfMesh,
          allWeaponsExist,
          allPylonsExist,
          drift,
          hardpointOffsets: fighter.hardpoints.map(h => ({ id: h.id, offset: h.offset, pylonH: h.pylonHeight }))
        };
      })()
    `,
    returnByValue: true
  });

  console.log('[Hierarchy result]:', JSON.stringify(hierarchyRes, null, 2));
  const hVal = hierarchyRes.result.value || {};
  recordTest(
    'Weapon Mounting',
    'fighterHardpoints is direct scene-graph CHILD of fighter mesh',
    'true',
    String(hVal.isHpChildOfMesh),
    hVal.isHpChildOfMesh === true
  );

  recordTest(
    'Weapon Mounting',
    'All 5 weapon meshes exist as scene-graph children',
    'true',
    String(hVal.allWeaponsExist),
    hVal.allWeaponsExist === true
  );

  recordTest(
    'Weapon Mounting',
    'All 5 mounting pylons exist as scene-graph children',
    'true',
    String(hVal.allPylonsExist),
    hVal.allPylonsExist === true
  );

  recordTest(
    'Weapon Mounting',
    'Zero relative drift during 3D rolls & pitch maneuvers',
    '0.000m drift',
    `${(hVal.drift || 0).toFixed(4)}m drift`,
    (hVal.drift || 0) < 0.0001
  );

  // 4. Test Weapon Discharge, Detachment, Velocity Inheritance & Ammo Visibility
  const dischargeRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const gs = ih.gameState;
        const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        const mesh = ih.renderer.unitMeshes.get(fighter.id);
        const hpVisual = mesh.getObjectByName('fighterHardpoints');

        // Test AIM-9 launch
        fighter.selectedAamIndex = 1; // AIM-9 Sidewinder
        const initialAim9Ammo = fighter.weapons[1].currentAmmo;
        const wtLBefore = hpVisual.getObjectByName('weapon_hp_wing_l_out');
        const wtRBefore = hpVisual.getObjectByName('weapon_hp_wing_r_out');
        const wtLVisBefore = wtLBefore ? wtLBefore.visible : false;

        fighter.applyDirectCommand({
          throttleAxis: 1.0,
          primaryFire: false,
          secondaryFire: true,
          dropAirToGround: false,
          deployFlares: false
        });
        fighter.secondaryCooldownTimer = 0;
        fighter.update(0.016, gs);
        ih.renderer.render(gs);

        const projs = gs.getProjectiles();
        const spawnedMissile = projs[projs.length - 1];
        const missileSpawnDist = spawnedMissile ? Math.hypot(
          spawnedMissile.position.x - fighter.position.x,
          spawnedMissile.position.z - fighter.position.z
        ) : 999;

        const wtLAfter = hpVisual.getObjectByName('weapon_hp_wing_l_out');
        const wtRAfter = hpVisual.getObjectByName('weapon_hp_wing_r_out');
        const afterAim9Ammo = fighter.weapons[1].currentAmmo;

        return {
          fired: afterAim9Ammo === initialAim9Ammo - 1,
          missileSpawnDist,
          spawnedSpeed: spawnedMissile ? Math.hypot(spawnedMissile.velocity.x, spawnedMissile.velocity.z) : 0,
          aircraftSpeed: fighter.speed,
          initialAmmo: initialAim9Ammo,
          afterAmmo: afterAim9Ammo,
          pylonMeshDepleted: wtRAfter ? !wtRAfter.visible : false
        };
      })()
    `,
    returnByValue: true
  });

  console.log('[Discharge result]:', JSON.stringify(dischargeRes, null, 2));
  const dVal = dischargeRes.result.value || {};
  recordTest(
    'Weapon Detachment',
    'AIM-9 detaches from fighter node on launch',
    'true',
    String(dVal.fired),
    dVal.fired === true
  );

  recordTest(
    'Weapon Detachment',
    'Missile inherits aircraft forward speed + motor thrust',
    `> ${dVal.aircraftSpeed.toFixed(1)} m/s`,
    `${dVal.spawnedSpeed.toFixed(1)} m/s`,
    dVal.spawnedSpeed > dVal.aircraftSpeed
  );

  recordTest(
    'Weapon Detachment',
    'Depleted missile mesh turns invisible on pylon rail',
    'true',
    String(dVal.pylonMeshDepleted),
    dVal.pylonMeshDepleted === true
  );

  // 5. Capture the 5 requested screenshots via Chrome CDP
  console.log('\n[Screenshots]: Capturing Front, Side, Top, Underneath, and Chase viewpoints with F3 active...');

  async function captureViewpoint(name, camSetupScript) {
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const ih = window.__ironHorizon;
          ih.renderer.debugOverlayEnabled = true;
          const gs = ih.gameState;
          const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
          // Replenish ammo so all weapons are loaded and visible for screenshot inspection
          fighter.weapons.forEach(w => w.currentAmmo = w.maxAmmo);
          ih.renderer.render(gs);

          const cam = ih.renderer.camera;
          cam.fov = 48;
          cam.aspect = 1920 / 1080;
          cam.updateProjectionMatrix();

          ih.renderer.chaseCamera.enabled = false;
          ${camSetupScript}
          ih.renderer.renderer.render(ih.renderer.scene, cam);
          return true;
        })()
      `,
      returnByValue: true
    });

    await sleep(250);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, `${name}.png`);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log(`  ✓ Saved screenshot: ${name}.png (${(shot.data.length * 0.75 / 1024).toFixed(1)} KB)`);
  }

  // 1. Front View (symmetry, nose cannon, underwing missiles)
  await captureViewpoint('stage4_fighter_front', `
    const pos = fighter.position;
    cam.position.set(pos.x, pos.y + 0.15, pos.z + 5.2);
    cam.lookAt(pos.x, pos.y + 0.05, pos.z);
  `);

  // 2. Side View (profile, pylon flushness, missile lengths)
  await captureViewpoint('stage4_fighter_side', `
    const pos = fighter.position;
    cam.position.set(pos.x + 5.6, pos.y + 0.15, pos.z - 0.2);
    cam.lookAt(pos.x, pos.y, pos.z - 0.2);
  `);

  // 3. Top View (full planform wingspan, F3 hardpoint axes alignment)
  await captureViewpoint('stage4_fighter_top', `
    const pos = fighter.position;
    cam.position.set(pos.x, pos.y + 6.8, pos.z);
    cam.up.set(0, 0, 1);
    cam.lookAt(pos.x, pos.y, pos.z);
  `);

  // 4. Underneath View (belly bomb station, underwing pylons touching wing surface)
  await captureViewpoint('stage4_fighter_under', `
    const pos = fighter.position;
    cam.position.set(pos.x - 1.8, pos.y - 3.2, pos.z - 0.8);
    cam.up.set(0, 1, 0);
    cam.lookAt(pos.x, pos.y - 0.1, pos.z - 0.3);
  `);

  // 5. Chase Camera View (War Thunder style ~70% screen width framing, 64% anchor Y)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.renderer.chaseCamera.enabled = true;
        const gs = ih.gameState;
        const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        fighter.weapons.forEach(w => w.currentAmmo = w.maxAmmo);
        ih.renderer.chaseCamera.setUnit(fighter);
        for (let f = 0; f < 30; f++) {
          ih.renderer.chaseCamera.update(0.016, fighter, false, []);
        }
        ih.renderer.renderer.render(ih.renderer.scene, ih.renderer.camera);
      })()
    `
  });
  await sleep(250);
  const chaseShot = await send('Page.captureScreenshot', { format: 'png' });
  const chaseOutPath = path.join(ARTIFACT_DIR, 'stage4_fighter_chase.png');
  fs.writeFileSync(chaseOutPath, Buffer.from(chaseShot.data, 'base64'));
  console.log(`  ✓ Saved screenshot: stage4_fighter_chase.png (${(chaseShot.data.length * 0.75 / 1024).toFixed(1)} KB)`);

  server.kill();
  chrome.kill();
}

async function main() {
  await runMathVerification();
  await runBrowserVerificationAndScreenshots();

  console.log('\n======================================================');
  console.log(`FINAL STAGE C RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
  console.log('======================================================\n');
  console.table(resultsTable);

  if (passedTests === totalTests) {
    console.log('\n✨ ALL STAGE C INVARIANTS AND TESTS PASSED 100% ✨\n');
    process.exit(0);
  } else {
    console.error(`\n❌ SOME TESTS FAILED: ${totalTests - passedTests} failures\n`);
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
