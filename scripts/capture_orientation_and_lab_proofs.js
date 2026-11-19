import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DEBUG_PORT = 9535;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_lab_proofs';
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('[Proofs] Launching Headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1920,1080',
    'http://127.0.0.1:5173/?lab=1'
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

  console.log('[Proofs] Connected to Chrome CDP. Waiting for Model Lab to load all models...');
  await sleep(6000);

  async function takeScreenshot(fileName, description) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACT_DIR, fileName);
    fs.writeFileSync(outPath, buffer);
    console.log(`  ✓ Saved: ${fileName} - ${description} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  // 1. Model Lab Overview with all models in rows and nose arrows
  console.log('\nCapturing Model Lab Overview...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.modelLab.camera.position.set(0, 140, -180);
      window.modelLab.controls.target.set(0, 10, 60);
      window.modelLab.controls.update();
    })()`
  });
  await sleep(1000);
  await takeScreenshot('model_lab_all_models_nose_arrows.png', 'Model Lab All Models in Rows with Nose Arrow Gizmos');

  // 2. Zoom on Bombers Row showing real B-2 Flying Wing (61,507 tris)
  console.log('Capturing Strategic Bombers Row (Real B-2 Flying Wing)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.modelLab.focusModel('b2');
      window.modelLab.camera.position.set(window.modelLab.camera.position.x + 20, 25, window.modelLab.camera.position.z - 35);
      window.modelLab.controls.update();
    })()`
  });
  await sleep(1200);
  await takeScreenshot('model_lab_bombers_row_b2_real_flying_wing.png', 'Strategic Bombers Row featuring Real B-2 Spirit Flying Wing');

  // 3. Zoom on Fighters Row with Nose Arrows pointing forward
  console.log('Capturing Fighters Row with Forward Nose Arrows...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.modelLab.focusCategory('fighter');
      window.modelLab.camera.position.set(-20, 30, -50);
      window.modelLab.controls.target.set(-20, 5, 0);
      window.modelLab.controls.update();
    })()`
  });
  await sleep(1200);
  await takeScreenshot('model_lab_fighters_row_nose_arrows.png', 'Fighters Row showing Forward (+Z) Cyan Nose Arrows');

  // 4. Model Lab Orientation Fixer Editor Panel with B-2 / F-35 telemetry
  console.log('Capturing Orientation Editor Panel...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.modelLab.orientationEditor.open('b2');
    })()`
  });
  await sleep(800);
  await takeScreenshot('model_lab_orientation_editor_panel.png', 'Model Lab Orientation Fixer Panel with 3D Arrow Gizmo');

  // Close editor for clean previews
  await send('Runtime.evaluate', {
    expression: `(() => { window.modelLab.orientationEditor.close(); })()`
  });

  // 5. Vehicle Previews of Fixed Models
  const testModels = [
    { id: 'b2', name: 'B-2 Spirit Flying Wing', file: 'preview_fixed_b2_spirit.png' },
    { id: 'f-15', name: 'F-15 Eagle', file: 'preview_fixed_f15_eagle.png' },
    { id: 'f-18', name: 'F/A-18 Hornet', file: 'preview_fixed_f18_hornet.png' },
    { id: 'f-22', name: 'F-22 Raptor', file: 'preview_fixed_f22_raptor.png' },
    { id: 'chieftain_mk-5', name: 'Chieftain Mk.5 Tank', file: 'preview_fixed_chieftain_tank.png' },
    { id: 'brandenburg_class_frigate', name: 'Brandenburg-class Frigate', file: 'preview_fixed_warship.png' }
  ];

  for (const m of testModels) {
    console.log(`Capturing Fixed Model Preview for ${m.name}...`);
    await send('Runtime.evaluate', {
      expression: `(() => {
        window.modelLab.focusModel('${m.id}');
        const reg = window.modelLab.modelRegistry.get('${m.id}');
        if (reg) {
          const sz = reg.size;
          const dist = Math.max(sz.z, sz.x, 6) * 1.6;
          window.modelLab.camera.position.set(reg.posX + dist * 0.7, sz.y * 0.8 + dist * 0.4, reg.posZ - dist * 0.8);
          window.modelLab.controls.target.set(reg.posX, sz.y * 0.4, reg.posZ);
          window.modelLab.controls.update();
        }
      })()`
    });
    await sleep(1000);
    await takeScreenshot(m.file, `Fixed Model Preview: ${m.name} Forward Oriented`);
  }

  // 6. In-game / Lab Model Failed Red Label for a truly broken/missing model (e.g. a-10 or m1a2_abrams)
  console.log('Capturing Red "MODEL FAILED" Label on missing model...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.modelLab.focusModel('a-10');
      const reg = window.modelLab.modelRegistry.get('a-10');
      if (reg) {
        window.modelLab.camera.position.set(reg.posX, 10, reg.posZ - 20);
        window.modelLab.controls.target.set(reg.posX, 4, reg.posZ);
        window.modelLab.controls.update();
      }
    })()`
  });
  await sleep(1200);
  await takeScreenshot('ingame_model_failed_red_label.png', 'Stark Red MODEL FAILED Billboard Warning on Missing Model');

  ws.close();
  chrome.kill();
  console.log('[Proofs] All orientation and model lab screenshots captured successfully.');
}

main().catch(console.error);
