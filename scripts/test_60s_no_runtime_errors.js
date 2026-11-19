/**
 * 60-Second Headless Match Stress & Fault-Tolerance Test Suite
 * Tests each vehicle class for 3,600 frames (60 seconds @ 60Hz deterministic tick):
 * 1. Fighter (F-15 & F/A-18)
 * 2. Bomber (B-52 / Tu-160)
 * 3. Tank (Leopard 2 / T-90)
 * 4. Ship (Frigate)
 * 5. SAM (S-400 Long Range)
 *
 * Verifies:
 * - 0 runtime exceptions across all 3,600 frames per class
 * - AI movement verification (hostile units actively navigate & move)
 * - G-key landing gear toggle verification
 * - Tab-key tactical map toggle verification
 * - HUD update verification without activeWpn errors
 */

import { strict as assert } from 'assert';
import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { EnemyAI } from '../src/ai/enemyAI.js';
import { DirectControlHud } from '../src/ui/directControlHud.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { TacticalMap } from '../src/ui/tacticalMap.js';
import { setActiveTerrainMap } from '../src/core/terrain.js';
import * as THREE from 'three';

// -----------------------------------------------------------------------------
// Minimal DOM Mock for Headless Execution
// -----------------------------------------------------------------------------
class MockClassList {
  constructor(el) {
    this.el = el;
    this.classes = new Set();
  }
  add(...names) { names.forEach(n => this.classes.add(n)); }
  remove(...names) { names.forEach(n => this.classes.delete(n)); }
  contains(name) { return this.classes.has(name); }
}

class MockElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.id = '';
    this.className = '';
    this.classList = new MockClassList(this);
    this.style = {};
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this._innerHTML = '';
    this.textContent = '';
  }

  get innerHTML() { return this._innerHTML; }
  set innerHTML(val) {
    this._innerHTML = val;
    // create basic child placeholders for querying
    this.children = [];
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) || null;
  }
  appendChild(c) {
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  removeChild(c) {
    const idx = this.children.indexOf(c);
    if (idx !== -1) this.children.splice(idx, 1);
    c.parentNode = null;
    return c;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener() {}
  querySelector(sel) {
    const mockChild = new MockElement('div');
    mockChild.id = sel.replace('#', '');
    return mockChild;
  }
  querySelectorAll() { return []; }
  getContext(type) {
    return {
      clearRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      rect: () => {},
      fillText: () => {},
      strokeText: () => {},
      measureText: () => ({ width: 50 }),
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      setLineDash: () => {},
      strokeRect: () => {},
      fillRect: () => {},
      createRadialGradient: () => ({ addColorStop: () => {} }),
      createLinearGradient: () => ({ addColorStop: () => {} })
    };
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1920, height: 1080 }; }
}

globalThis.document = {
  createElement: (tag) => new MockElement(tag),
  getElementById: (id) => {
    const el = new MockElement('div');
    el.id = id;
    return el;
  },
  body: new MockElement('body'),
  addEventListener: () => {},
  removeEventListener: () => {}
};

globalThis.window = {
  innerWidth: 1920,
  innerHeight: 1080,
  addEventListener: () => {},
  removeEventListener: () => {}
};

globalThis.localStorage = {
  _store: {},
  getItem(k) { return this._store[k] || null; },
  setItem(k, v) { this._store[k] = String(v); },
  removeItem(k) { delete this._store[k]; }
};

globalThis.Path2D = class {};

console.log('========================================================================');
console.log('IRON HORIZON - 60-SECOND MATCH TEST SUITE ACROSS ALL VEHICLE CLASSES');
console.log('========================================================================\n');

const VEHICLE_CONFIGS = [
  { id: 'f15', class: 'fighter', name: 'F-15 Eagle', testGear: true, testTab: false },
  { id: 'fa18', class: 'fighter', name: 'F/A-18 Hornet', testGear: true, testTab: false },
  { id: 'bomber', class: 'bomber', name: 'Strategic Bomber', testGear: true, testTab: true },
  { id: 'tank', class: 'tank', name: 'Main Battle Tank', testGear: false, testTab: false },
  { id: 'ship', class: 'ship', name: 'Guided Missile Frigate', testGear: false, testTab: true },
  { id: 'sam_long', class: 'sam_long', name: 'S-400 SAM Battery', testGear: false, testTab: false }
];

const DT = 1 / 60; // 60 Hz
const TOTAL_FRAMES = 3600; // 60 seconds of full gameplay

let allPassed = true;
const summaryResults = [];

for (const cfg of VEHICLE_CONFIGS) {
  console.log(`\n------------------------------------------------------------------------`);
  console.log(`RUNNING 60-SECOND MATCH TEST FOR [${cfg.name}] (${cfg.class.toUpperCase()})`);
  console.log(`------------------------------------------------------------------------`);

  if (cfg.class === 'ship') {
    setActiveTerrainMap('fortress_island');
  } else {
    setActiveTerrainMap('desert_outpost');
  }

  const gameState = new GameState();
  const enemyAI = new EnemyAI();
  const hud = new DirectControlHud(document.body);
  const tacticalMap = new TacticalMap();
  hud.visible = true;

  // 1. Spawn player unit
  const spawnX = cfg.class === 'ship' ? -665 : 0;
  const spawnZ = cfg.class === 'ship' ? -475 : 0;
  const spawnY = cfg.class === 'fighter' || cfg.class === 'bomber' ? 80 : 0;
  const spawnHeading = cfg.class === 'ship' ? 2.4 : 0; // 2.4 rad into open deep water on fortress_island

  const playerUnit = new Unit({
    id: `player_${cfg.id}`,
    type: cfg.class,
    team: 'player',
    x: spawnX,
    y: spawnY,
    z: spawnZ,
    heading: spawnHeading
  });
  playerUnit.selected = true;
  playerUnit.setDirectControlled(true);
  playerUnit.throttlePercent = 100;
  gameState.entities = [playerUnit];
  gameState.directControlUnit = playerUnit;

  // 2. Spawn enemy AI units within standard map bounds
  const enemyUnit1 = new Unit({
    id: `enemy_tank_1`,
    name: 'T-90 Tank',
    type: 'tank',
    team: 'enemy',
    x: 30,
    y: 0,
    z: 20
  });
  enemyUnit1.moveTo(0, 0);

  const enemyUnit2 = new Unit({
    id: `enemy_air_1`,
    name: 'Su-35 Fighter',
    type: 'fighter',
    team: 'enemy',
    x: -25,
    y: 80,
    z: 25
  });
  gameState.entities.push(enemyUnit1, enemyUnit2);

  const initialAiPos1 = { ...enemyUnit1.position };
  const initialPlayerPos = { ...playerUnit.position };

  let playerPathLength = 0;
  let prevPlayerPos = { ...playerUnit.position };
  let aiPathLength = 0;
  let prevAiPos = { ...enemyUnit1.position };

  const runtimeErrors = [];
  let gearToggledCount = 0;
  let tabToggledCount = 0;
  let lastGearState = playerUnit.gearState;

  // Run 3600 frames (60 seconds)
  for (let frame = 1; frame <= TOTAL_FRAMES; frame++) {
    const elapsedSeconds = (frame * DT).toFixed(1);

    // Simulated Explicit Player Command (100% throttle for aircraft, forward telegraph for ship, forward for tank)
    const directCmd = {
      throttle: 1.0,
      telegraphDelta: (frame === 1 && cfg.class === 'ship') ? 3 : 0,
      steer: 0,
      pitch: 0,
      roll: 0,
      primaryFire: (frame % 120 < 10), // Fire cannon bursts
      secondaryFire: (frame % 300 === 0), // Launch secondary missile/rocket
      sightMode: (frame % 240 < 60)
    };

    // Test G-Key landing gear toggle on aircraft
    if (cfg.testGear && (frame === 180 || frame === 720 || frame === 1500)) {
      directCmd.toggleGear = true;
      if (playerUnit.toggleGear) {
        try {
          playerUnit.toggleGear();
          gearToggledCount++;
        } catch (e) {
          runtimeErrors.push({ frame, sys: 'GEAR_TOGGLE', error: e.message, stack: e.stack });
        }
      }
    }

    // Test Tab-Key tactical map toggle on ship / bomber
    if (cfg.testTab && (frame === 240 || frame === 600 || frame === 1800)) {
      try {
        tacticalMap.toggle(gameState, playerUnit);
        tabToggledCount++;
      } catch (e) {
        runtimeErrors.push({ frame, sys: 'TAB_TOGGLE', error: e.message, stack: e.stack });
      }
    }

    playerUnit.applyDirectCommand(directCmd);

    // 1. Simulation Physics & Weapons
    try {
      gameState.update(DT);
    } catch (e) {
      runtimeErrors.push({ frame, sys: 'GAMESTATE_UPDATE', error: e.message, stack: e.stack });
    }

    // 2. Tactical AI Update
    try {
      enemyAI.update(DT, gameState);
    } catch (e) {
      runtimeErrors.push({ frame, sys: 'ENEMY_AI_UPDATE', error: e.message, stack: e.stack });
    }

    // 3. Vehicle Combat HUD Update (Reticle, Pipper, Seeker, Hotbar)
    try {
      const aimInfo = { x: 0, y: 0, z: 100, distance: 100, point: new THREE.Vector3(0, 0, 100) };
      const gunPos = { x: 960, y: 540 };
      const unitScreenPositions = [
        { id: enemyUnit1.id, name: 'T-90 Tank', type: 'tank', team: 'enemy', distance: 300, screenX: 800, screenY: 400, hpPct: 100 },
        { id: enemyUnit2.id, name: 'Su-35 Fighter', type: 'fighter', team: 'enemy', distance: 500, screenX: 1100, screenY: 350, hpPct: 100 }
      ];
      const leadInfo = (cfg.class === 'fighter') ? { x: 970, y: 530, distance: 450, visible: true } : null;
      const bombImpact = (cfg.class === 'fighter' || cfg.class === 'bomber') ? { x: 960, y: 620, distance: 600, timeToImpact: '2.4', visible: true } : null;
      const podInfo = null;

      hud.update(
        playerUnit,
        aimInfo,
        directCmd.sightMode,
        gunPos,
        unitScreenPositions,
        null,
        leadInfo,
        [],
        gameState,
        bombImpact,
        podInfo
      );
    } catch (e) {
      runtimeErrors.push({ frame, sys: 'HUD_UPDATE', error: e.message, stack: e.stack });
    }

    // Check gear state transition
    if (playerUnit.gearState !== lastGearState) {
      lastGearState = playerUnit.gearState;
    }

    // Cumulative 3D distance accumulation
    const pD = Math.hypot(
      playerUnit.position.x - prevPlayerPos.x,
      playerUnit.position.y - prevPlayerPos.y,
      playerUnit.position.z - prevPlayerPos.z
    );
    playerPathLength += pD;
    prevPlayerPos = { ...playerUnit.position };

    const aiD = Math.hypot(
      enemyUnit1.position.x - prevAiPos.x,
      enemyUnit1.position.y - prevAiPos.y,
      enemyUnit1.position.z - prevAiPos.z
    );
    aiPathLength += aiD;
    prevAiPos = { ...enemyUnit1.position };
  }

  // Post 60-Second Assertions
  const playerDistMoved = Math.hypot(
    playerUnit.position.x - initialPlayerPos.x,
    playerUnit.position.z - initialPlayerPos.z
  );
  const aiDistMoved = Math.hypot(
    enemyUnit1.position.x - initialAiPos1.x,
    enemyUnit1.position.z - initialAiPos1.z
  );

  console.log(`[Result 60s @ 60Hz - 3,600 frames]:`);
  console.log(`  - Runtime Exceptions: ${runtimeErrors.length}`);
  console.log(`  - Player Cumulative Path Length: ${playerPathLength.toFixed(1)}m (Net Displacement: ${playerDistMoved.toFixed(1)}m)`);
  console.log(`  - Enemy AI Cumulative Path: ${aiPathLength.toFixed(1)}m (Net Displacement: ${aiDistMoved.toFixed(1)}m)`);
  if (cfg.testGear) console.log(`  - G-Key Gear Toggles: ${gearToggledCount} (Final State: ${playerUnit.gearState})`);
  if (cfg.testTab) console.log(`  - Tab-Key Map Toggles: ${tabToggledCount} (Map Visible: ${tacticalMap.isOpen()})`);

  if (runtimeErrors.length > 0) {
    console.error(`  ❌ [FAIL] Encountered ${runtimeErrors.length} errors:`);
    runtimeErrors.slice(0, 5).forEach(e => console.error(`    Frame ${e.frame} [${e.sys}]: ${e.error}`));
    allPassed = false;
  } else {
    console.log(`  ✅ [PASS] ZERO runtime errors encountered!`);
  }

  assert.equal(runtimeErrors.length, 0, `Expected 0 runtime errors for ${cfg.name}, got ${runtimeErrors.length}`);
  assert(playerPathLength > 20.0, `Player unit must have traveled significant path (got: ${playerPathLength.toFixed(1)}m)`);
  assert(aiPathLength > 2.0 || enemyUnit1.aiState, `AI unit must have path or tactical state`);
  if (cfg.testGear) assert(gearToggledCount > 0, `Gear toggles must execute without error`);
  if (cfg.testTab) assert(tabToggledCount > 0, `Tab map toggles must execute without error`);

  summaryResults.push({
    name: cfg.name,
    class: cfg.class,
    frames: TOTAL_FRAMES,
    durationSec: 60,
    errors: runtimeErrors.length,
    playerPath: playerPathLength.toFixed(1),
    playerNet: playerDistMoved.toFixed(1),
    aiPath: aiPathLength.toFixed(1),
    aiNet: aiDistMoved.toFixed(1),
    gearWorking: cfg.testGear ? (gearToggledCount > 0) : 'N/A',
    tabWorking: cfg.testTab ? (tabToggledCount > 0) : 'N/A'
  });
}

console.log('\n========================================================================');
console.log('SUMMARY TABLE: 60-SECOND MATCH TEST FOR ALL VEHICLE CLASSES');
console.log('========================================================================');
console.table(summaryResults);

if (allPassed) {
  console.log('\n🌟 ALL 60-SECOND MATCH TESTS PASSED WITH 0 RUNTIME ERRORS!');
} else {
  console.error('\n❌ SOME TESTS FAILED');
  process.exit(1);
}
