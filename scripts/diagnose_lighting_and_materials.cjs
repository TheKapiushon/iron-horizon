const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9295;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function diagnose() {
  console.log('Connecting to dev server on port', PORT);
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting_diag');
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
    `http://127.0.0.1:${PORT}/`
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

  if (!targetList || targetList.length === 0) {
    chrome.kill();
    throw new Error('Failed to connect to Chrome debug port');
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

  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Page.enable');
  await send('Runtime.enable');

  console.log('Waiting for game to load...');
  await sleep(4000);

  // Evaluate lighting and renderer diagnosis
  const diagResult = await send('Runtime.evaluate', {
    returnByValue: true,
    awaitPromise: true,
    expression: `
      (async () => {
        const game = window.__ironHorizon;
        if (!game || !game.renderer) return { error: 'No renderer' };

        const r = game.renderer;
        const scene = r.scene;
        const threeR = r.renderer;

        // 1. Renderer Settings
        const rendererSettings = {
          toneMapping: threeR.toneMapping, // 4 = ACESFilmic
          toneMappingExposure: threeR.toneMappingExposure,
          outputColorSpace: threeR.outputColorSpace || 'undefined',
          shadowMapEnabled: threeR.shadowMap.enabled,
          shadowMapType: threeR.shadowMap.type,
          usePostprocessing: r.usePostprocessing,
          hasComposer: Boolean(r.composer)
        };

        // 2. Scene Environment
        const sceneEnv = {
          hasEnvironment: Boolean(scene.environment),
          hasBackground: Boolean(scene.background),
          backgroundType: scene.background ? (scene.background.isColor ? 'Color' : 'Texture') : 'none'
        };

        // 3. Lights in Scene
        const lights = [];
        scene.traverse(node => {
          if (node.isLight) {
            lights.push({
              name: node.name || node.constructor.name,
              type: node.type,
              color: '#' + node.color.getHexString(),
              intensity: node.intensity,
              position: { x: node.position.x, y: node.position.y, z: node.position.z },
              castShadow: Boolean(node.castShadow),
              target: node.target ? { x: node.target.position.x, y: node.target.position.y, z: node.target.position.z } : null,
              groundColor: node.groundColor ? '#' + node.groundColor.getHexString() : null,
              shadowNear: node.shadow ? node.shadow.camera.near : null,
              shadowFar: node.shadow ? node.shadow.camera.far : null
            });
          }
        });

        // 4. Spawn or find B-52 and Tank to inspect materials
        // Respawn B-52
        if (game.respawnPlayer) game.respawnPlayer('bomber');
        await new Promise(res => setTimeout(res, 1200));

        let b52Materials = [];
        const units = game.gameState.getUnits();
        const bomber = units.find(u => u.type === 'bomber' || u.unitClass === 'bomber');
        if (bomber) {
          const mesh = r.unitMeshes.get(bomber.id);
          if (mesh) {
            mesh.traverse(child => {
              if (child.isMesh && child.material) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach(m => {
                  b52Materials.push({
                    meshName: child.name,
                    matName: m.name,
                    type: m.type,
                    color: '#' + m.color.getHexString(),
                    metalness: m.metalness,
                    roughness: m.roughness,
                    hasMap: Boolean(m.map),
                    hasEnvMap: Boolean(m.envMap),
                    emissive: m.emissive ? '#' + m.emissive.getHexString() : null,
                    emissiveIntensity: m.emissiveIntensity
                  });
                });
              }
            });
          }
        }

        // Respawn Tank
        if (game.respawnPlayer) game.respawnPlayer('tank');
        await new Promise(res => setTimeout(res, 1200));

        let tankMaterials = [];
        const tank = units.find(u => u.type === 'tank' || u.unitClass === 'tank');
        if (tank) {
          const mesh = r.unitMeshes.get(tank.id);
          if (mesh) {
            mesh.traverse(child => {
              if (child.isMesh && child.material) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach(m => {
                  tankMaterials.push({
                    meshName: child.name,
                    matName: m.name,
                    type: m.type,
                    color: '#' + m.color.getHexString(),
                    metalness: m.metalness,
                    roughness: m.roughness,
                    hasMap: Boolean(m.map),
                    hasEnvMap: Boolean(m.envMap),
                    emissive: m.emissive ? '#' + m.emissive.getHexString() : null,
                    emissiveIntensity: m.emissiveIntensity
                  });
                });
              }
            });
          }
        }

        return {
          rendererSettings,
          sceneEnv,
          lights,
          b52MaterialSample: b52Materials.slice(0, 5),
          tankMaterialSample: tankMaterials.slice(0, 5),
          currentTimeOfDay: r.currentTimeOfDay,
          currentWeather: r.currentWeather
        };
      })()
    `
  });

  console.log('\n======================================================');
  console.log('DIAGNOSTIC REPORT: IN-GAME LIGHTING & RENDERER SETUP');
  console.log('======================================================');
  console.log(JSON.stringify(diagResult.result.value, null, 2));

  ws.close();
  chrome.kill();
}

diagnose().catch(err => {
  console.error('Diagnostic error:', err);
  process.exit(1);
});
