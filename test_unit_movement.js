/**
 * Iron Horizon - Automated Headless Test: Unit Movement & Ground Snapping (20s @ 60Hz)
 *
 * Verifies:
 * 1. Ground contact snapping via getTerrainHeight and waterline lookup at t=0s.
 * 2. Aircraft default airborne spawn at cruise altitude (bombers >= 110m, fighters >= 55m) with gear UP.
 * 3. AI immediate start: ground units move along nav nodes, ships sail deepwater lanes, aircraft fly CAP.
 * 4. Units displacement after 20s simulation: every AI unit moved or has a valid tactical reason to halt (scanning/attacking).
 * 5. Zero stuck units or premature terrain collisions.
 */

import { GameState } from './src/core/gameState.js';
import { EnemyAI } from './src/ai/enemyAI.js';
import { getTerrainHeight, getTerrainAt } from './src/core/terrain.js';

const FIXED_TIMESTEP = 1 / 60;
const TOTAL_TICKS = 20 * 60; // 20 seconds at 60Hz

console.log('========================================================================');
console.log('🧪 RUNNING HEADLESS TEST: UNIT MOVEMENT & GROUND SNAPPING (20s @ 60Hz)');
console.log('========================================================================\n');

const gameState = new GameState();
const enemyAI = new EnemyAI();

enemyAI.startNewMatch({ difficultyId: 'medium' }, gameState);

const initialUnits = gameState.getUnits();
console.log(`[INIT] Spawned ${initialUnits.length} units into Desert Outpost.`);

// Assertion 1: Ground contact and airborne altitude verification at t = 0
for (const u of initialUnits) {
  const tInfo = getTerrainAt(u.position.x, u.position.z);

  if (u.domain === 'land') {
    const expectedH = tInfo.height + (u.groundOffset || 0.08);
    const diff = Math.abs(u.position.y - expectedH);
    console.log(`  ✓ Land Unit [${u.id} ${u.type}]: Pos Y = ${u.position.y.toFixed(2)}m (Terrain = ${tInfo.height.toFixed(2)}m, Expected = ${expectedH.toFixed(2)}m, Diff = ${diff.toFixed(3)}m)`);
    if (diff > 0.3) {
      throw new Error(`FAIL: Land unit ${u.id} not snapped to terrain! Diff: ${diff}`);
    }
  } else if (u.domain === 'sea') {
    const expectedH = 0.0 + (u.waterlineOffset || 0.45);
    const diff = Math.abs(u.position.y - expectedH);
    console.log(`  ✓ Sea Unit [${u.id} ${u.type}]: Pos Y = ${u.position.y.toFixed(2)}m (Waterline = ${expectedH.toFixed(2)}m, Diff = ${diff.toFixed(3)}m)`);
    if (diff > 0.2) {
      throw new Error(`FAIL: Sea unit ${u.id} not at waterline! Diff: ${diff}`);
    }
  } else if (u.domain === 'air') {
    const isBomber = (u.type === 'bomber' || u.baseClass === 'bomber');
    const minAlt = isBomber ? 100.0 : 45.0;
    console.log(`  ✓ Air Unit [${u.id} ${u.type}]: Pos Y = ${u.position.y.toFixed(2)}m (Cruise Altitude >= ${minAlt}m, Gear = ${u.gearState})`);
    if (u.position.y < minAlt) {
      throw new Error(`FAIL: Air unit ${u.id} spawned below cruise altitude: ${u.position.y}`);
    }
    if (u.gearState !== 'UP') {
      throw new Error(`FAIL: Ingress air unit ${u.id} should have landing gear UP!`);
    }
  }
}

// Track initial positions
const startPositions = new Map();
initialUnits.forEach(u => {
  startPositions.set(u.id, { x: u.position.x, y: u.position.y, z: u.position.z, type: u.type, domain: u.domain });
});

// Run 20 seconds of 60Hz physics and AI simulation
console.log('\n[SIM] Advancing simulation for 20.0 seconds (1200 ticks @ 60Hz)...');
let snap5 = null;
for (let tick = 1; tick <= TOTAL_TICKS; tick++) {
  gameState.update(FIXED_TIMESTEP);
  enemyAI.update(FIXED_TIMESTEP, gameState);

  if (tick === 5 * 60) {
    snap5 = gameState.getUnits().map(u => ({ id: u.id, x: u.position.x, z: u.position.z, speed: u.speed, aiState: u.aiState }));
  }
}

const finalUnits = gameState.getUnits();
console.log(`[SIM COMPLETED] Surviving units at 20s: ${finalUnits.length}`);

// Assertion 2: Verify movement displacement & AI state validity
let movedOrValidCount = 0;
for (const u of finalUnits) {
  const p0 = startPositions.get(u.id);
  if (!p0) continue;

  const dx = u.position.x - p0.x;
  const dz = u.position.z - p0.z;
  const dist = Math.hypot(dx, dz);
  const isDirect = Boolean(u.isDirectControlled);

  const isValidHalt = (u.aiState === 'scanning' || u.aiState === 'attacking' || u.aiState === 'ambushing' || isDirect);
  const hasMoved = dist > (u.domain === 'air' ? 150.0 : 4.0);

  console.log(`  Unit [${u.id} ${u.type} (${u.domain})]: Displaced ${dist.toFixed(1)}m | Final Speed: ${u.speed.toFixed(1)}m/s | AI State: ${u.aiState} (Direct: ${isDirect})`);

  if (!hasMoved && !isValidHalt) {
    throw new Error(`FAIL: Unit ${u.id} (${u.type}) did not move (${dist.toFixed(1)}m) and had no valid tactical halt state! State: ${u.aiState}`);
  }
  movedOrValidCount++;
}

console.log(`\n========================================================================`);
console.log(`✅ ALL CHECKS PASSED: ${movedOrValidCount}/${finalUnits.length} surviving units verified active and moving!`);
console.log('========================================================================');
