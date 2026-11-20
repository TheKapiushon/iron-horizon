const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9296;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testLighting() {
  console.log('Starting headless Chrome for lighting integration test...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting_test');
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

  console.log('Waiting 4s for assets and initial render...');
  await sleep(4000);

  const evalRes = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const game = window.__ironHorizon || window.game;
        const r = game?.renderer;
        if (!r) return { error: 'renderer not found' };

        const envPresent = Boolean(r.scene.environment);
        const envType = r.scene.environment ? r.scene.environment.constructor.name : 'null';
        const isTexture = Boolean(r.scene.environment && r.scene.environment.isTexture);
        const colorSpace = r.renderer.outputColorSpace;
        const toneMapping = r.renderer.toneMapping;
        const exposure = r.renderer.toneMappingExposure;
        const ambIntensity = r.ambientLight ? r.ambientLight.intensity : null;
        const hemiIntensity = r.hemiLight ? r.hemiLight.intensity : null;
        const sunIntensity = r.sunLight ? r.sunLight.intensity : null;
        const shadowFrustum = r.sunLight?.shadow?.camera ? {
          left: r.sunLight.shadow.camera.left,
          right: r.sunLight.shadow.camera.right,
          near: r.sunLight.shadow.camera.near,
          far: r.sunLight.shadow.camera.far
        } : null;

        // Test transitions
        r.setEnvironment('dawn', 'clear');
        const dawnEnv = Boolean(r.scene.environment);
        const dawnSunColor = '#' + r.sunLight.color.getHexString();
        const dawnExposure = r.renderer.toneMappingExposure;

        r.setEnvironment('noon', 'clear');
        const noonEnv = Boolean(r.scene.environment);
        const noonSunColor = '#' + r.sunLight.color.getHexString();
        const noonExposure = r.renderer.toneMappingExposure;

        r.setEnvironment('dusk', 'clear');
        const duskEnv = Boolean(r.scene.environment);
        const duskSunColor = '#' + r.sunLight.color.getHexString();
        const duskExposure = r.renderer.toneMappingExposure;

        r.setEnvironment('night', 'clear');
        const nightEnv = Boolean(r.scene.environment);
        const nightSunColor = '#' + r.sunLight.color.getHexString();
        const nightExposure = r.renderer.toneMappingExposure;
        const moonVisible = Boolean(r.skyObject?.moonMesh?.visible);

        return {
          envPresent,
          envType,
          isTexture,
          colorSpace,
          toneMapping,
          exposure,
          ambIntensity,
          hemiIntensity,
          sunIntensity,
          shadowFrustum,
          transitions: {
            dawn: { env: dawnEnv, sunColor: dawnSunColor, exposure: dawnExposure },
            noon: { env: noonEnv, sunColor: noonSunColor, exposure: noonExposure },
            dusk: { env: duskEnv, sunColor: duskSunColor, exposure: duskExposure },
            night: { env: nightEnv, sunColor: nightSunColor, exposure: nightExposure, moonVisible }
          }
        };
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });

  console.log('RESULTS:\n', JSON.stringify(evalRes.result.value, null, 2));

  ws.close();
  chrome.kill();

  const res = evalRes.result.value;
  if (!res.envPresent || !res.isTexture) {
    console.error('FAIL: scene.environment missing or not a texture');
    process.exit(1);
  }
  if (res.shadowFrustum.right < 90) {
    console.error('FAIL: shadow frustum not expanded');
    process.exit(1);
  }
  if (res.transitions.night.moonVisible !== true) {
    console.error('FAIL: night moon not visible');
    process.exit(1);
  }
  console.log('PASS: All lighting and environment integration checks succeeded!');
}

testLighting().catch(err => {
  console.error(err);
  process.exit(1);
});
