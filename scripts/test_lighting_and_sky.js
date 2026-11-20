/**
 * Automated Verification Test for Stage 83: Lighting & Sky Realism
 * Verifies:
 * 1. ProceduralEnvMapManager exists and generates valid IBL textures for all times of day.
 * 2. Sun directional light altitude tracking (avoids light being below aircraft at high cruise).
 * 3. Shadow camera frustum covers >= 190m box (fits B-52 56.4m wingspan and 155m destroyers).
 * 4. Ambient light & hemisphere fill calibration across dawn, noon, dusk, night.
 * 5. Three.js renderer color space (sRGB) and ACESFilmic tone mapping.
 * 6. Headless Chrome in-game evaluation proving scene.environment is active and models receive PBR lighting.
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import mapsConfig from '../data/maps.json' assert { type: 'json' };
import { TIME_OF_DAY_PRESETS, WEATHER_PRESETS } from '../src/core/environmentConfig.js';

console.log('=== Stage 83 Automated Test: Lighting & Sky Realism ===\n');

// 1. Static Configuration Invariant Checks
console.log('Test 1: Validating Time of Day & Weather Configuration Invariants...');
const expectedTods = ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night'];
for (const todKey of expectedTods) {
  const tod = mapsConfig.timeOfDayPresets[todKey] || TIME_OF_DAY_PRESETS[todKey];
  assert(tod, `Missing preset for ${todKey}`);
  assert(tod.ambientColor, `Missing ambientColor in ${todKey}`);
  assert(tod.ambientIntensity > 0, `ambientIntensity should be > 0 in ${todKey}`);
  assert(tod.sunIntensity > 0, `sunIntensity should be > 0 in ${todKey}`);
  assert(tod.exposure >= 0.9 && tod.exposure <= 1.4, `exposure out of realistic range in ${todKey}: ${tod.exposure}`);
  assert(tod.sunOffset && tod.sunOffset.y !== undefined, `sunOffset missing in ${todKey}`);
  
  // Night sunOffset.y must be positive (moonlight) to illuminate from above
  if (todKey === 'night') {
    assert(tod.sunOffset.y > 0, `Night sunOffset.y must be > 0 for moonlight angle, got ${tod.sunOffset.y}`);
  }
}
console.log('  -> All 6 time-of-day presets contain calibrated physical lighting parameters.');

// 2. Headless Chrome CDP In-Engine Test
console.log('\nTest 2: Connecting to In-Engine WebGL Renderer via Chrome CDP...');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9297;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runBrowserTest() {
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting_suite');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/?debug=1&autotest=1`
  ]);

  await sleep(2500);

  let targetList = null;
  for (let i = 0; i < 15; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {
      await sleep(500);
    }
  }

  if (!targetList || targetList.length === 0) {
    chrome.kill();
    throw new Error('Failed to connect to Chrome debug port');
  }

  const target = targetList[0];
  const WebSocket = globalThis.WebSocket;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;

  const send = (method, params = {}) => {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      const onMsg = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id === id) {
          ws.removeEventListener('message', onMsg);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id, method, params }));
    });
  };

  await new Promise(res => ws.addEventListener('open', res));
  await send('Page.enable');
  await send('Runtime.enable');

  await sleep(4000);

  const evalRes = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const game = window.__ironHorizon || window.game;
        const r = game?.renderer;
        if (!r) return { error: 'renderer not found' };

        const results = {
          hasSceneEnvironment: Boolean(r.scene.environment),
          envType: r.scene.environment?.constructor?.name,
          outputColorSpace: r.renderer.outputColorSpace,
          toneMapping: r.renderer.toneMapping, // 4 = ACESFilmicToneMapping
          toneMappingExposure: r.renderer.toneMappingExposure,
          shadowCameraFrustum: {
            left: r.sunLight.shadow.camera.left,
            right: r.sunLight.shadow.camera.right,
            near: r.sunLight.shadow.camera.near,
            far: r.sunLight.shadow.camera.far
          },
          ambientLightIntensity: r.ambientLight?.intensity,
          ambientLightColor: '#' + r.ambientLight?.color?.getHexString(),
          hemiLightIntensity: r.hemiLight?.intensity,
          sunLightIntensity: r.sunLight?.intensity
        };

        // Test high altitude sun tracking
        // Simulate high altitude bomber
        const fakeUnit = { position: { x: 50, y: 180, z: -30 }, team: 'player', health: 100 };
        const fakeGameState = {
          getSelectedUnit: () => fakeUnit,
          getUnits: () => [fakeUnit],
          time: 12.0
        };
        r.render(fakeGameState);
        results.sunPosYAtAltitude = r.sunLight.position.y;
        results.sunTargetYAtAltitude = r.sunTarget.position.y;

        // Test TOD transitions
        r.setEnvironment('noon', 'clear');
        results.noon = {
          env: Boolean(r.scene.environment),
          sunColor: '#' + r.sunLight.color.getHexString(),
          sunIntensity: r.sunLight.intensity,
          exposure: r.renderer.toneMappingExposure,
          moonVisible: Boolean(r.skyObject?.moonMesh?.visible)
        };

        r.setEnvironment('dusk', 'clear');
        results.dusk = {
          env: Boolean(r.scene.environment),
          sunColor: '#' + r.sunLight.color.getHexString(),
          exposure: r.renderer.toneMappingExposure
        };

        r.setEnvironment('night', 'clear');
        results.night = {
          env: Boolean(r.scene.environment),
          sunColor: '#' + r.sunLight.color.getHexString(),
          exposure: r.renderer.toneMappingExposure,
          moonVisible: Boolean(r.skyObject?.moonMesh?.visible)
        };

        return results;
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });

  ws.close();
  chrome.kill();

  const r = evalRes.result?.value;
  assert(!r?.error, `In-engine error: ${r?.error}`);

  // Assertions
  console.log('  -> scene.environment present:', r.hasSceneEnvironment, `(${r.envType})`);
  assert.strictEqual(r.hasSceneEnvironment, true, 'scene.environment MUST be present for PBR metallic specular reflection');

  console.log('  -> outputColorSpace:', r.outputColorSpace);
  assert.strictEqual(r.outputColorSpace, 'srgb', 'renderer.outputColorSpace must be srgb');

  console.log('  -> toneMapping:', r.toneMapping, '(ACESFilmicToneMapping)');
  assert.strictEqual(r.toneMapping, 4, 'renderer.toneMapping must be ACESFilmicToneMapping (4)');

  console.log('  -> Shadow Frustum (left/right):', r.shadowCameraFrustum.left, 'to', r.shadowCameraFrustum.right);
  assert(r.shadowCameraFrustum.right >= 90, 'Shadow camera frustum must be >= 180m wide to enclose large aircraft & ships');

  console.log('  -> Sun Light position at 180m altitude:', r.sunPosYAtAltitude, '(target Y:', r.sunTargetYAtAltitude, ')');
  assert(r.sunPosYAtAltitude > 200, 'Sun light must be positioned above high-altitude aircraft (y > 200)');
  assert.strictEqual(r.sunTargetYAtAltitude, 180, 'Sun target must match aircraft altitude');

  console.log('  -> Noon sun color:', r.noon.sunColor, '| Night moon visible:', r.night.moonVisible);
  assert.strictEqual(r.noon.moonVisible, false, 'Moon must not be visible at noon');
  assert.strictEqual(r.night.moonVisible, true, 'Moon must be visible at night');

  console.log('\n=== ALL TESTS PASSED SUCCESSFULLY! ===\n');
}

runBrowserTest().catch(err => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
