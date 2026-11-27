/**
 * Iron Horizon - Stage 108 Automated Verification Suite
 *
 * Verifies pinpoint FLIR-locked guided bomb accuracy:
 * 1. 0.1s flight instrumentation log (pos, vel, designated pt, target pos, guidance cmd, glide authority, ToF, miss)
 * 2. Release glide range envelope (OUT OF RANGE blocks release; inside range hits)
 * 3. Direct-hit registration & target destruction on designated target
 * 4. 32-drop test matrix (altitudes 500, 1500, 3000, 4500m; varied speeds; static <= 1.0m, moving <= 3.0m; with wind)
 */

import assert from 'assert';
import weaponsConfig from '../data/weapons.json' assert { type: 'json' };
import { Projectile } from '../src/core/projectile.js';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';

const weapons = weaponsConfig.weapons || weaponsConfig;
let passCount = 0;
let failCount = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  [PASS] ${desc}`);
    passCount++;
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    failCount++;
  }
}

function simulateDrop({ weaponId, alt, speed, horizDist, targetSpeed = 0, targetHeading = Math.PI / 2, wind = { x: 0, z: 0 }, terrainHeight = 10, log01s = false }) {
  const wpn = weapons[weaponId];
  assert(wpn, `Weapon ${weaponId} must exist in data/weapons.json`);

  const target = new Unit({
    id: 'tgt_unit',
    type: 'tank',
    domain: 'land',
    team: 'enemy',
    x: 0,
    y: terrainHeight,
    z: horizDist,
    heading: targetHeading,
    speed: targetSpeed,
    health: 120
  });

  const gameState = {
    getUnits: () => [target],
    getUnitById: (id) => (id === target.id ? target : null),
    getTerrainAt: () => ({ height: terrainHeight, type: 'land' }),
    getTerrainHeight: () => terrainHeight,
    getWind: () => wind,
    isLineOfSightBlocked: () => false,
    addRecentImpact: () => {}
  };

  const proj = new Projectile({
    sourceUnitId: 'player_f35',
    sourceType: 'f35',
    targetUnitId: target.id,
    team: 'player',
    startPosition: { x: 0, y: alt, z: 0 },
    targetPosition: { ...target.position },
    speed: wpn.speed,
    damage: wpn.damage,
    projectileType: 'bomb',
    category: wpn.category,
    weaponId: wpn.id,
    warheadWeight: wpn.warheadWeight,
    range: wpn.range,
    fuseType: wpn.fuseType,
    seekerCone: wpn.seekerCone,
    gravity: 14.0,
    drag: 0.0008,
    velocity: { x: 0, y: -2.5, z: speed },
    blastRadius: wpn.blastRadius,
    guidance: wpn.guidance,
    turnRate: wpn.turnRate,
    cep: wpn.cep,
    glideRatio: wpn.glideRatio
  });

  const dt = 1 / 60;
  let nextLog = 0;
  let step = 0;
  const logs = [];
  while (proj.alive && step < 60 * 300) {
    if (targetSpeed > 0 && target.health > 0) {
      target.position.x += Math.sin(targetHeading) * targetSpeed * dt;
      target.position.z += Math.cos(targetHeading) * targetSpeed * dt;
    }
    proj.update(dt, gameState);
    if (log01s && (proj.lifetime >= nextLog - 1e-6 || !proj.alive)) {
      logs.push({
        t: proj.lifetime,
        pos: { ...proj.position },
        vel: { ...proj.velocity },
        des: { ...proj.targetPosition },
        tgt: { ...target.position },
        cmd: { ...proj.lastGuidanceCmd },
        auth: proj.lastGlideAuthority
      });
      nextLog += 0.1;
    }
    step++;
  }

  const missDist = Math.hypot(proj.position.x - target.position.x, proj.position.z - target.position.z);
  return {
    missDist,
    tof: proj.lifetime,
    impactUnitId: proj.impactUnitId,
    targetHealth: target.health,
    hasImpacted: proj.hasImpacted,
    lossOfLock: proj.lossOfLock,
    logs
  };
}

console.log('================================================================');
console.log('   STAGE 108: FLIR-LOCKED GUIDED BOMB PINPOINT ACCURACY SUITE    ');
console.log('================================================================\n');

// ----------------------------------------------------------------
// SUITE 1: 0.1s Flight Instrumentation & Direct Hit Verification
// ----------------------------------------------------------------
console.log('--- SUITE 1: 0.1s Instrumentation Log & Direct Hit ---');

it('Logs bomb trajectory every 0.1s and hits designated moving target directly', () => {
  const res = simulateDrop({
    weaponId: 'gbu_12',
    alt: 1500,
    speed: 140,
    horizDist: 1500,
    targetSpeed: 12,
    wind: { x: 10, z: -5 },
    log01s: true
  });
  assert(res.logs.length >= 10, 'Must capture >= 10 samples at 0.1s intervals');
  console.log(`    [Sample t=0.1s] pos=(${res.logs[1].pos.x.toFixed(1)},${res.logs[1].pos.y.toFixed(1)},${res.logs[1].pos.z.toFixed(1)}) vel=(${res.logs[1].vel.x.toFixed(1)},${res.logs[1].vel.y.toFixed(1)},${res.logs[1].vel.z.toFixed(1)}) cmd=(${res.logs[1].cmd.x.toFixed(1)},${res.logs[1].cmd.y.toFixed(1)},${res.logs[1].cmd.z.toFixed(1)}) auth=${res.logs[1].auth.toFixed(2)}`);
  const last = res.logs[res.logs.length - 1];
  console.log(`    [Sample impact t=${last.t.toFixed(2)}s] pos=(${last.pos.x.toFixed(2)},${last.pos.y.toFixed(2)},${last.pos.z.toFixed(2)}) tgt=(${last.tgt.x.toFixed(2)},${last.tgt.y.toFixed(2)},${last.tgt.z.toFixed(2)}) miss=${res.missDist.toFixed(3)}m`);
  assert.strictEqual(res.hasImpacted, true, 'Bomb must impact');
  assert.strictEqual(res.lossOfLock, false, 'Guidance must stay active until impact');
  assert.strictEqual(res.impactUnitId, 'tgt_unit', 'Must register direct hit on designated target');
  assert.strictEqual(res.targetHealth, 0, 'Target must be destroyed by direct hit');
  assert(res.missDist <= 3.0, `Moving target miss ${res.missDist.toFixed(2)}m must be <= 3.0m`);
});

// ----------------------------------------------------------------
// SUITE 2: Glide Range Envelope & OUT OF RANGE Release Block
// ----------------------------------------------------------------
console.log('\n--- SUITE 2: Glide Range Release Logic (OUT OF RANGE vs VALID) ---');

it('Blocks guided bomb release with OUT OF RANGE when target exceeds glide envelope', () => {
  const gs = new GameState();
  const fighter = new Unit({ id: 'f35_1', type: 'fighter', domain: 'air', team: 'player', x: 0, y: 200, z: 0, speed: 120 });
  fighter.weapons = [{
    id: 'gbu_12', type: 'bomb', category: 'guided bomb', guidance: 'laser',
    currentAmmo: 2, maxAmmo: 2, glideRatio: 4.5, range: 1600,
    isReady() { return this.currentAmmo > 0; },
    discharge() { this.currentAmmo--; }
  }];
  // At alt 200m, speed 120 m/s, glideRatio 4.5: R_glide = 200*4.5 + 120*sqrt(400/14) = 900 + 641 = 1541m
  const farTarget = new Unit({ id: 'far_tgt', type: 'tank', domain: 'land', team: 'enemy', x: 0, y: 0, z: 3000, health: 100 });
  const nearTarget = new Unit({ id: 'near_tgt', type: 'tank', domain: 'land', team: 'enemy', x: 0, y: 0, z: 900, health: 100 });
  gs.entities = [fighter, farTarget, nearTarget];
  gs.projectiles = [];

  fighter.isInPodView = true;
  fighter.selectedGroundTargets = ['far_tgt'];
  fighter.designatedGroundTargetId = 'far_tgt';
  const outStatus = fighter.getGuidedBombStatus(gs);
  assert.strictEqual(outStatus.status, 'OUT_OF_RANGE', `Expected OUT_OF_RANGE, got ${outStatus.status}`);
  assert.strictEqual(outStatus.isValid, false);
  assert(outStatus.message.includes('OUT OF RANGE'), 'HUD message must clearly state OUT OF RANGE');

  fighter.directCommand = { fire: true };
  fighter._updateFighterGuns(0.05, gs);
  assert.strictEqual(gs.projectiles.length, 0, 'Must NOT release bomb when OUT OF RANGE');

  fighter.selectedGroundTargets = ['near_tgt'];
  fighter.designatedGroundTargetId = 'near_tgt';
  const inStatus = fighter.getGuidedBombStatus(gs);
  assert.strictEqual(inStatus.status, 'VALID');
  assert.strictEqual(inStatus.isValid, true);

  fighter.directCommand = { fire: true };
  fighter._updateFighterGuns(0.05, gs);
  assert.strictEqual(gs.projectiles.length, 1, 'Must release bomb when inside glide range');
});

// ----------------------------------------------------------------
// SUITE 3: 32-Drop Precision Matrix (500m - 4500m, Static & Moving, With Wind)
// ----------------------------------------------------------------
console.log('\n--- SUITE 3: 32-Drop Pinpoint Matrix (Static <= 1.0m, Moving <= 3.0m) ---');

const matrix = [
  // Alt 500m
  { w: 'gbu_12', alt: 500, spd: 90,  dist: 600,  tSpd: 0,  wind: { x: 0, z: 0 } },
  { w: 'gbu_12', alt: 500, spd: 120, dist: 1200, tSpd: 0,  wind: { x: 8, z: 0 } },
  { w: 'gbu_31', alt: 500, spd: 150, dist: 1800, tSpd: 0,  wind: { x: -10, z: 5 } },
  { w: 'gbu_39', alt: 500, spd: 140, dist: 3500, tSpd: 0,  wind: { x: 12, z: -6 } },
  { w: 'agm_154',alt: 500, spd: 160, dist: 3000, tSpd: 0,  wind: { x: -8, z: 8 } },
  { w: 'kab_500',alt: 500, spd: 110, dist: 1000, tSpd: 12, wind: { x: 6, z: 0 } },
  { w: 'gbu_12', alt: 500, spd: 140, dist: 1400, tSpd: 15, wind: { x: -10, z: 4 } },
  { w: 'gbu_31', alt: 500, spd: 180, dist: 1600, tSpd: 14, wind: { x: 12, z: 6 } },

  // Alt 1500m
  { w: 'gbu_12', alt: 1500, spd: 100, dist: 800,  tSpd: 0,  wind: { x: 0, z: 0 } },
  { w: 'gbu_12', alt: 1500, spd: 140, dist: 2500, tSpd: 0,  wind: { x: 14, z: -4 } },
  { w: 'gbu_31', alt: 1500, spd: 180, dist: 4200, tSpd: 0,  wind: { x: -15, z: 8 } },
  { w: 'gbu_39', alt: 1500, spd: 200, dist: 9000, tSpd: 0,  wind: { x: 15, z: 10 } },
  { w: 'agm_154',alt: 1500, spd: 220, dist: 8000, tSpd: 0,  wind: { x: -12, z: -8 } },
  { w: 'kab_500',alt: 1500, spd: 150, dist: 3000, tSpd: 15, wind: { x: 10, z: 5 } },
  { w: 'gbu_12', alt: 1500, spd: 170, dist: 2200, tSpd: 18, wind: { x: -14, z: 6 } },
  { w: 'gbu_39', alt: 1500, spd: 210, dist: 6500, tSpd: 16, wind: { x: 12, z: -10 } },

  // Alt 3000m
  { w: 'gbu_12', alt: 3000, spd: 120, dist: 1200,  tSpd: 0,  wind: { x: 0, z: 0 } },
  { w: 'gbu_12', alt: 3000, spd: 160, dist: 5000,  tSpd: 0,  wind: { x: 16, z: -8 } },
  { w: 'gbu_31', alt: 3000, spd: 200, dist: 8500,  tSpd: 0,  wind: { x: -16, z: 10 } },
  { w: 'gbu_39', alt: 3000, spd: 220, dist: 14000, tSpd: 0,  wind: { x: 18, z: 12 } },
  { w: 'agm_154',alt: 3000, spd: 240, dist: 12000, tSpd: 0,  wind: { x: -14, z: -10 } },
  { w: 'kab_500',alt: 3000, spd: 180, dist: 6000,  tSpd: 14, wind: { x: 12, z: 8 } },
  { w: 'gbu_12', alt: 3000, spd: 200, dist: 4500,  tSpd: 16, wind: { x: -15, z: -5 } },
  { w: 'gbu_31', alt: 3000, spd: 230, dist: 7500,  tSpd: 15, wind: { x: 15, z: -12 } },

  // Alt 4500m
  { w: 'gbu_12', alt: 4500, spd: 150, dist: 2000,  tSpd: 0,  wind: { x: 0, z: 0 } },
  { w: 'gbu_12', alt: 4500, spd: 200, dist: 8000,  tSpd: 0,  wind: { x: 18, z: -10 } },
  { w: 'gbu_31', alt: 4500, spd: 240, dist: 12000, tSpd: 0,  wind: { x: -18, z: 12 } },
  { w: 'gbu_39', alt: 4500, spd: 260, dist: 18000, tSpd: 0,  wind: { x: 18, z: 15 } },
  { w: 'agm_154',alt: 4500, spd: 250, dist: 16000, tSpd: 0,  wind: { x: -16, z: -12 } },
  { w: 'kab_500',alt: 4500, spd: 210, dist: 9000,  tSpd: 15, wind: { x: 15, z: 10 } },
  { w: 'gbu_12', alt: 4500, spd: 220, dist: 7000,  tSpd: 18, wind: { x: -18, z: -8 } },
  { w: 'gbu_39', alt: 4500, spd: 260, dist: 15000, tSpd: 16, wind: { x: 16, z: -14 } }
];

it('All 32 drops hit within <= 1.0m (static) and <= 3.0m (moving) across 500-4500m with wind', () => {
  let maxStatic = 0;
  let maxMoving = 0;
  matrix.forEach((c, idx) => {
    const res = simulateDrop({
      weaponId: c.w,
      alt: c.alt,
      speed: c.spd,
      horizDist: c.dist,
      targetSpeed: c.tSpd,
      wind: c.wind
    });
    const limit = c.tSpd > 0 ? 3.0 : 1.0;
    if (c.tSpd > 0) maxMoving = Math.max(maxMoving, res.missDist);
    else maxStatic = Math.max(maxStatic, res.missDist);

    const wSpd = Math.hypot(c.wind.x, c.wind.z);
    console.log(
      `    Drop #${String(idx + 1).padStart(2, '0')} | ${c.w.padEnd(7)} | Alt=${String(c.alt).padStart(4)}m | Spd=${String(c.spd).padStart(3)}m/s | Dist=${String(c.dist).padStart(5)}m | Tgt=${String(c.tSpd).padStart(2)}m/s | Wind=${wSpd.toFixed(0).padStart(2)}m/s | ToF=${res.tof.toFixed(1).padStart(5)}s | Miss=${res.missDist.toFixed(3)}m | Hit=${res.impactUnitId}`
    );
    assert(res.hasImpacted, `Drop #${idx + 1} must impact`);
    assert.strictEqual(res.impactUnitId, 'tgt_unit', `Drop #${idx + 1} must register direct hit`);
    assert(res.missDist <= limit, `Drop #${idx + 1} miss ${res.missDist.toFixed(3)}m exceeds ${limit}m`);
  });
  console.log(`\n    >> MATRIX SUMMARY: 32/32 DIRECT HITS | Max Static Miss = ${maxStatic.toFixed(3)}m (<=1.0m) | Max Moving Miss = ${maxMoving.toFixed(3)}m (<=3.0m)`);
});

console.log('\n================================================================');
console.log(`RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log('================================================================');
if (failCount > 0) process.exit(1);
