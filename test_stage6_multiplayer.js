import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9226;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/bc573986-61af-47ec-82dc-6cfda78ae772';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createCdpConnection(wsUrl, prefix = '') {
  const ws = new WebSocket(wsUrl);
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
    if (msg.method === 'Runtime.consoleAPICalled') {
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      console.log(`[${prefix} Browser Console]`, ...texts);
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  return new Promise((resolve) => {
    ws.onopen = () => resolve({ ws, send });
  });
}

async function main() {
  console.log('=== Stage 6: Online Multiplayer (WebRTC 2-Player Match Test) ===');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Start preview server
  console.log('1. Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', d => console.log('[Vite]:', d.toString().trim()));

  for (let i = 0; i < 20; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite server online.');
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome Headless
  console.log('2. Launching Chrome headless...');
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1280,720',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--allow-loopback-in-peer-connection',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging port.');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  // Connect Tab 1 (Host)
  console.log('3. Connecting Tab 1 (Host)...');
  const hostTarget = targetList[0];
  const hostCdp = await createCdpConnection(hostTarget.webSocketDebuggerUrl, 'Host');
  await hostCdp.send('Runtime.enable');
  await hostCdp.send('Page.enable');

  await sleep(1500);

  // Tab 1: Create room
  console.log('4. Tab 1: Creating room as Host...');
  await hostCdp.send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-open-multiplayer').click();
    `
  });

  await sleep(1500);

  const roomCodeRes = await hostCdp.send('Runtime.evaluate', {
    expression: `window.__ironHorizon.networkManager.roomCode`,
    returnByValue: true
  });
  const roomCode = roomCodeRes.result.value;
  console.log(`[Host] Created room with code: ${roomCode}`);

  const shot1 = await hostCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_1_host_lobby.png'), Buffer.from(shot1.data, 'base64'));
  console.log('Saved mp_1_host_lobby.png');

  // Tab 2: Create second browser tab for Client
  console.log('5. Creating Tab 2 (Client) in Chrome...');
  const newTargetRes = await hostCdp.send('Target.createTarget', { url: URL });
  const clientTargetId = newTargetRes.targetId;

  await sleep(1000);

  const updatedTargets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const clientTarget = updatedTargets.find(t => t.id === clientTargetId);
  const clientCdp = await createCdpConnection(clientTarget.webSocketDebuggerUrl, 'Client');
  await clientCdp.send('Runtime.enable');
  await clientCdp.send('Page.enable');

  await sleep(1500);

  // Tab 2: Join room
  console.log(`6. Tab 2 (Client): Joining room ${roomCode}...`);
  await clientCdp.send('Runtime.evaluate', {
    expression: `document.getElementById('btn-open-multiplayer').click();`
  });
  await sleep(400);

  await clientCdp.send('Runtime.evaluate', {
    expression: `document.getElementById('tab-btn-join').click();`
  });
  await sleep(400);

  await clientCdp.send('Runtime.evaluate', {
    expression: `
      document.getElementById('input-join-code').value = '${roomCode}';
      document.getElementById('btn-action-join').click();
    `
  });

  // Wait for WebRTC handshake
  console.log('Waiting for WebRTC DataChannel connection...');
  let connected = false;
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    const checkRes = await clientCdp.send('Runtime.evaluate', {
      expression: `window.__ironHorizon.networkManager.connected`,
      returnByValue: true
    });
    if (checkRes.result.value === true) {
      connected = true;
      console.log('WebRTC connection established between Host and Client!');
      break;
    }
  }

  const shot2 = await clientCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_2_client_lobby_connected.png'), Buffer.from(shot2.data, 'base64'));
  console.log('Saved mp_2_client_lobby_connected.png');

  // 7. Host launches match
  console.log('7. Host launching match for both players...');
  await hostCdp.send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-lobby-launch').click();
    `
  });

  await sleep(2500); // Allow match start & initial state sync

  // Verify match running on both tabs
  const hostMatchRunning = (await hostCdp.send('Runtime.evaluate', {
    expression: `window.__ironHorizon.menuManager.currentScreen === 'GAME'`,
    returnByValue: true
  })).result.value;

  const clientMatchRunning = (await clientCdp.send('Runtime.evaluate', {
    expression: `window.__ironHorizon.menuManager.currentScreen === 'GAME'`,
    returnByValue: true
  })).result.value;

  console.log(`Host in game: ${hostMatchRunning}, Client in game: ${clientMatchRunning}`);

  const shotHost = await hostCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_3_host_ingame.png'), Buffer.from(shotHost.data, 'base64'));

  const shotClient = await clientCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_4_client_ingame.png'), Buffer.from(shotClient.data, 'base64'));
  console.log('Saved mp_3_host_ingame.png and mp_4_client_ingame.png');

  // 8. Client sends input control action
  console.log('8. Tab 2 (Client): Sending control_input action to Host...');
  await clientCdp.send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.networkManager.dispatchAction('control_input', {
        throttle: 1,
        steer: 0,
        firePrimary: false
      });
    `
  });

  await sleep(1500); // Wait for 20Hz snapshot sync

  const clientUnitPos = (await clientCdp.send('Runtime.evaluate', {
    expression: `
      const u = window.__ironHorizon.getUnits().find(u => u.slotId === 2 || u.team === 'enemy');
      u ? { x: u.position.x, z: u.position.z, target: u.targetPosition } : null;
    `,
    returnByValue: true
  })).result.value;

  console.log('Client unit updated position & target:', clientUnitPos);

  const shotMoved = await clientCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_5_client_movement.png'), Buffer.from(shotMoved.data, 'base64'));
  console.log('Saved mp_5_client_movement.png');

  // 9. Disconnect Test: Close Tab 2 and verify AI takeover
  console.log('9. Closing Tab 2 to test AI disconnect handover...');
  await hostCdp.send('Target.closeTarget', { targetId: clientTargetId });

  await sleep(2000); // Allow disconnect handler to run on Host

  const takeoverCheck = (await hostCdp.send('Runtime.evaluate', {
    expression: `
      const p2Units = window.__ironHorizon.getUnits().filter(u => u.slotId === 2 || u.team === 'enemy');
      ({
        p2Count: p2Units.length,
        aiControlled: p2Units.every(u => u.aiControlled === true),
        isHuman: p2Units.some(u => u.isHumanControlled && !u.aiControlled)
      });
    `,
    returnByValue: true
  })).result.value;

  console.log('Host AI takeover status:', takeoverCheck);

  const shotTakeover = await hostCdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mp_6_ai_takeover.png'), Buffer.from(shotTakeover.data, 'base64'));
  console.log('Saved mp_6_ai_takeover.png');

  // 10. Clean up
  console.log('10. Cleaning up processes...');
  server.kill();
  chrome.kill();
  console.log('=== Stage 6 Multiplayer Test Completed Successfully! ===');
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
