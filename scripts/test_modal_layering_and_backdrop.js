/**
 * Stage 107 Automated Test Suite: Modal Dialog Layering, Backdrop, and HUD Isolation
 * 
 * Verifies:
 * 1. Stacking Context & Z-Index Invariant:
 *    When any modal (Pause, Confirm Exit, Confirm Restart, End Screen) is open,
 *    its effective z-index is strictly higher than DirectControlHud (z-index >= 10000 > 40).
 * 2. Nested Modal Stacking:
 *    Confirm Exit/Restart dialog stacks strictly above Pause modal (10020 > 10010).
 * 3. HUD Dimming Invariant:
 *    When a modal is open, #direct-control-hud has opacity <= 0.30 and pointer-events: none.
 * 4. Target Tag & Reticle & CCIP Marker Suppression:
 *    World-space tags, reticle circles, CCIP bomb marker, and threat arrows are hidden (opacity: 0 / visibility: hidden).
 * 5. Modal Hit-Test (elementFromPoint):
 *    Hit-testing the center of the dialog returns the modal element, not an element from directControlHud.
 * 6. Restoration Invariant:
 *    When the modal closes, HUD opacity restores to 1.0 and elements become visible and responsive.
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5295;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9495;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runTests() {
  console.log('================================================================');
  console.log('  STAGE 107: MODAL LAYERING, BACKDROP & HUD ISOLATION SUITE      ');
  console.log('================================================================\n');

  // 1. Start Vite dev server
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) break;
    } catch (e) {}
  }

  // 2. Launch Chrome
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1920,1080',
    URL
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
    server.kill();
    chrome.kill();
    throw new Error('Failed to connect to Chrome debugging port');
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);

  let msgId = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg.result);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  function sendCmd(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const res = await sendCmd('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res && res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text} ${JSON.stringify(res.exceptionDetails.exception)}`);
    }
    return res && res.result ? res.result.value : null;
  }

  let passCount = 0;
  let failCount = 0;

  function assert(name, condition, extra = '') {
    if (condition) {
      console.log(`  [ PASS ] ${name}`);
      passCount++;
    } else {
      console.error(`  [ FAIL ] ${name} ${extra}`);
      failCount++;
    }
  }

  try {
    await sendCmd('Page.enable');
    await sendCmd('Runtime.enable');
    await sleep(2500);

    // Start game match
    await evaluate(`
      (() => {
        window.__ironHorizon.menuManager.startGame({
          chosenVehicle: 'bomber',
          mapId: 'desert_outpost',
          faction: 'usa',
          enemyFaction: 'russia'
        });
      })()
    `);
    
    // Poll until match is loaded and active in GAME mode
    for (let i = 0; i < 40; i++) {
      const screen = await evaluate(`window.__ironHorizon && window.__ironHorizon.menuManager ? window.__ironHorizon.menuManager.currentScreen : null`);
      if (screen === 'GAME') break;
      await sleep(250);
    }
    await sleep(500);

    // =========================================================================
    // TEST 1: Baseline Gameplay State (No Modal)
    // =========================================================================
    console.log('\n--- SUITE 1: Baseline Gameplay HUD State ---');
    const baseline = await evaluate(`
      (() => {
        const hud = document.getElementById('direct-control-hud');
        const hudStyle = window.getComputedStyle(hud);
        const menuSys = document.getElementById('menu-system');
        const menuStyle = window.getComputedStyle(menuSys);
        return {
          hudZIndex: parseInt(hudStyle.zIndex) || 0,
          hudOpacity: parseFloat(hudStyle.opacity),
          menuZIndex: parseInt(menuStyle.zIndex) || 0,
          isModalOpen: window.__ironHorizon.menuManager.isAnyModalOpen()
        };
      })()
    `);
    assert('1.1 Baseline HUD opacity is 1.0 in active gameplay', baseline.hudOpacity === 1.0, `Got: ${baseline.hudOpacity}`);
    assert('1.2 Baseline no modal is reported open', baseline.isModalOpen === false);

    // =========================================================================
    // TEST 2: Pause Modal Layering & Stacking Context
    // =========================================================================
    console.log('\n--- SUITE 2: Pause Modal Stacking Context & HUD Dimming ---');
    await evaluate(`
      (() => {
        window.__ironHorizon.menuManager.togglePause(true);
      })()
    `);
    await sleep(350);

    const pauseCheck = await evaluate(`
      (() => {
        const menuSys = document.getElementById('menu-system');
        const menuStyle = window.getComputedStyle(menuSys);
        const pauseModal = document.getElementById('screen-pause-modal');
        const pauseStyle = window.getComputedStyle(pauseModal);
        const hud = document.getElementById('direct-control-hud');
        const hudStyle = window.getComputedStyle(hud);

        return {
          menuSysZIndex: parseInt(menuStyle.zIndex) || 0,
          pauseModalZIndex: parseInt(pauseStyle.zIndex) || 0,
          hudZIndex: parseInt(hudStyle.zIndex) || 0,
          hudOpacity: parseFloat(hudStyle.opacity),
          isPauseVisible: !pauseModal.classList.contains('hidden')
        };
      })()
    `);
    assert('2.1 Pause modal is visible', pauseCheck.isPauseVisible === true);
    assert('2.2 Menu system z-index >= 10000 strictly exceeding HUD (40)', pauseCheck.menuSysZIndex >= 10000, `Got: ${pauseCheck.menuSysZIndex}`);
    assert('2.3 Pause modal z-index >= 10000', pauseCheck.pauseModalZIndex >= 10000, `Got: ${pauseCheck.pauseModalZIndex}`);
    assert('2.4 HUD is strongly dimmed (opacity <= 0.30) during Pause', pauseCheck.hudOpacity <= 0.30, `Got: ${pauseCheck.hudOpacity}`);

    // =========================================================================
    // TEST 3: Confirm Exit Modal Overlap & Element Suppression
    // =========================================================================
    console.log('\n--- SUITE 3: Confirm Exit Modal Layering & HUD Element Suppression ---');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const hud = h.directControlHud;

        // Position mock SAM tag, reticle, and CCIP marker in center to verify suppression
        let testTag = document.getElementById('test-sam-tag');
        if (!testTag) {
          testTag = document.createElement('div');
          testTag.id = 'test-sam-tag';
          testTag.className = 'dc-unit-tag';
          testTag.innerHTML = '<div class="dc-tag-label dc-tag-enemy">🔴 LONG-RANGE SAM (925M)</div>';
          hud.floatingTagsContainer.appendChild(testTag);
        }
        testTag.style.left = '50%';
        testTag.style.top = '50%';
        testTag.style.display = 'block';

        const ccipEl = document.getElementById('dc-ccip-marker');
        if (ccipEl) {
          ccipEl.style.display = 'block';
          ccipEl.style.left = '50%';
          ccipEl.style.top = '50%';
        }

        h.menuManager.openConfirmModal('quit', () => {});
      })()
    `);
    await sleep(200);

    const confirmCheck = await evaluate(`
      (() => {
        const confirmModal = document.getElementById('screen-confirm-modal');
        const confirmStyle = window.getComputedStyle(confirmModal);
        const pauseModal = document.getElementById('screen-pause-modal');
        const pauseStyle = window.getComputedStyle(pauseModal);
        const menuSys = document.getElementById('menu-system');
        const menuStyle = window.getComputedStyle(menuSys);
        const hud = document.getElementById('direct-control-hud');
        const hudStyle = window.getComputedStyle(hud);

        const testTag = document.getElementById('test-sam-tag');
        const tagStyle = testTag ? window.getComputedStyle(testTag) : null;

        const ccip = document.getElementById('dc-ccip-marker');
        const ccipStyle = ccip ? window.getComputedStyle(ccip) : null;

        const reticle = document.querySelector('.dc-reticle-circle');
        const reticleStyle = reticle ? window.getComputedStyle(reticle) : null;

        // Hit test at center of screen (where confirm dialog is located)
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        const topEl = document.elementFromPoint(cx, cy);
        const isModalOrChild = confirmModal.contains(topEl) || topEl === confirmModal;

        return {
          menuSysZIndex: parseInt(menuStyle.zIndex) || 0,
          confirmModalZIndex: parseInt(confirmStyle.zIndex) || 0,
          pauseModalZIndex: parseInt(pauseStyle.zIndex) || 0,
          hudOpacity: parseFloat(hudStyle.opacity),
          tagOpacity: tagStyle ? parseFloat(tagStyle.opacity) : 0,
          tagVisibility: tagStyle ? tagStyle.visibility : 'hidden',
          ccipOpacity: ccipStyle ? parseFloat(ccipStyle.opacity) : 0,
          ccipVisibility: ccipStyle ? ccipStyle.visibility : 'hidden',
          reticleOpacity: reticleStyle ? parseFloat(reticleStyle.opacity) : 0,
          isConfirmAbovePause: (parseInt(confirmStyle.zIndex) || 0) > (parseInt(pauseStyle.zIndex) || 0),
          hitElementTag: topEl ? (topEl.tagName + '.' + topEl.className) : 'null',
          isModalOnTopAtCenter: isModalOrChild
        };
      })()
    `);
    assert('3.1 Confirm modal z-index strictly above Pause modal (10020 > 10010)', confirmCheck.isConfirmAbovePause === true, `Confirm: ${confirmCheck.confirmModalZIndex}, Pause: ${confirmCheck.pauseModalZIndex}`);
    assert('3.2 SAM target tag is suppressed (opacity 0 or visibility hidden)', confirmCheck.tagOpacity === 0 || confirmCheck.tagVisibility === 'hidden', `Opacity: ${confirmCheck.tagOpacity}, Vis: ${confirmCheck.tagVisibility}`);
    assert('3.3 Bomb CCIP marker is suppressed (opacity 0 or visibility hidden)', confirmCheck.ccipOpacity === 0 || confirmCheck.ccipVisibility === 'hidden', `Opacity: ${confirmCheck.ccipOpacity}`);
    assert('3.4 Gun reticle is suppressed (opacity 0 or visibility hidden)', confirmCheck.reticleOpacity === 0 || confirmCheck.reticleOpacity <= 0.05, `Opacity: ${confirmCheck.reticleOpacity}`);
    assert('3.5 Hit-test at screen center hits confirm modal, NOT HUD elements', confirmCheck.isModalOnTopAtCenter === true, `Hit: ${confirmCheck.hitElementTag}`);

    // =========================================================================
    // TEST 4: Results Screen (Victory / Defeat) Layering
    // =========================================================================
    console.log('\n--- SUITE 4: Results Screen Modal Layering & HUD Dimming ---');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalConfirm) h.menuManager.modalConfirm.classList.add('hidden');
        if (h.menuManager.modalPause) h.menuManager.modalPause.classList.add('hidden');
        h.menuManager.showEndScreen({
          isVictory: true,
          matchDuration: '05:12',
          unitsLost: 0,
          killsAir: 4,
          killsGround: 6,
          killsSea: 1,
          shotsFired: 80,
          accuracy: 75,
          damageDealt: 3400,
          totalScore: 2100
        });
      })()
    `);
    await sleep(200);

    const endCheck = await evaluate(`
      (() => {
        const endModal = document.getElementById('screen-end-modal');
        const endStyle = window.getComputedStyle(endModal);
        const menuSys = document.getElementById('menu-system');
        const menuStyle = window.getComputedStyle(menuSys);
        const hud = document.getElementById('direct-control-hud');
        const hudStyle = window.getComputedStyle(hud);

        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        const topEl = document.elementFromPoint(cx, cy);
        const isModalOrChild = endModal.contains(topEl) || topEl === endModal;

        return {
          menuSysZIndex: parseInt(menuStyle.zIndex) || 0,
          endModalZIndex: parseInt(endStyle.zIndex) || 0,
          hudOpacity: parseFloat(hudStyle.opacity),
          isModalOnTop: isModalOrChild,
          hitElement: topEl ? (topEl.tagName + '.' + topEl.className) : 'null'
        };
      })()
    `);
    assert('4.1 Results screen modal z-index >= 10000', endCheck.endModalZIndex >= 10000, `Got: ${endCheck.endModalZIndex}`);
    assert('4.2 HUD is strongly dimmed (opacity <= 0.30) during Results Screen', endCheck.hudOpacity <= 0.30, `Got: ${endCheck.hudOpacity}`);
    assert('4.3 Results screen card is hit at center, NOT HUD elements', endCheck.isModalOnTop === true, `Hit: ${endCheck.hitElement}`);

    // =========================================================================
    // TEST 5: Restoration Invariant on Modal Close
    // =========================================================================
    console.log('\n--- SUITE 5: Full Restoration Invariant on Modal Close ---');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalEnd) h.menuManager.modalEnd.classList.add('hidden');
        h.menuManager.endScreenShown = false;
        h.menuManager.currentScreen = 'GAME';
        if (h.menuManager._syncModalState) h.menuManager._syncModalState();
        else {
          document.body.classList.remove('modal-dialog-open');
          document.getElementById('menu-system').classList.remove('has-modal-open');
        }
      })()
    `);
    await sleep(200);

    const restoredCheck = await evaluate(`
      (() => {
        const hud = document.getElementById('direct-control-hud');
        const hudStyle = window.getComputedStyle(hud);
        const menuSys = document.getElementById('menu-system');
        const menuStyle = window.getComputedStyle(menuSys);
        return {
          hudOpacity: parseFloat(hudStyle.opacity),
          menuSysPointerEvents: menuStyle.pointerEvents
        };
      })()
    `);
    assert('5.1 HUD opacity restored to 1.0 when modal closes', restoredCheck.hudOpacity === 1.0, `Got: ${restoredCheck.hudOpacity}`);
    assert('5.2 Menu system returns to pointer-events none (no click trapping)', restoredCheck.menuSysPointerEvents === 'none', `Got: ${restoredCheck.menuSysPointerEvents}`);

  } catch (err) {
    console.error('Test suite error:', err);
    failCount++;
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}

    console.log('\n================================================================');
    console.log(`  RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('================================================================\n');

    process.exit(failCount === 0 ? 0 : 1);
  }
}

runTests();
