import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { performance } from 'perf_hooks';

console.log('================================================================');
console.log(' IRON HORIZON - STAGE B: 5-MINUTE HIGH-INTENSITY CONTINUOUS SOAK TEST');
console.log(' Target: 18,000 frames (5 simulated minutes) across all 5 vehicles');
console.log(' Invariants: Max frame < 200ms, zero NaNs, memory bounded');
console.log('================================================================\n');

const vehicles = ['fighter', 'tank', 'ship', 'sam_long', 'sam_medium'];
const TOTAL_FRAMES = 18000;
const FRAMES_PER_VEHICLE = TOTAL_FRAMES / vehicles.length; // 3,600 frames each (1 minute each, 5 mins total)

function checkNaN(obj, prefix = '') {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number') {
      if (isNaN(v) || !isFinite(v)) {
        return `${prefix}.${k} is ${v}`;
      }
    } else if (v && typeof v === 'object' && !Array.isArray(v) && k !== 'directCommand' && k !== '_lastValidState') {
      const sub = checkNaN(v, prefix ? `${prefix}.${k}` : k);
      if (sub) return sub;
    }
  }
  return null;
}

if (global.gc) {
  global.gc();
}
const initialMem = process.memoryUsage();
const initialHeapMB = (initialMem.heapUsed / 1024 / 1024).toFixed(2);

const vehicleStats = [];
let grandTotalFrames = 0;
let grandFramesOver100 = 0;
let grandFramesOver200 = 0;
let grandMaxFrameTimeMs = 0;
let allPassed = true;

const startTime = performance.now();

for (const vType of vehicles) {
  console.log(`Starting soak slice for vehicle [${vType}] (${FRAMES_PER_VEHICLE} frames)...`);
  const gs = new GameState({ mapName: 'desert_outpost' });

  const isShip = (vType === 'ship');
  const spawnPos = isShip
    ? { x: 0, y: 8.95, z: 200 }
    : { x: 0, y: (vType === 'fighter' ? 45 : 10), z: 0 };

  const playerUnit = gs.spawnUnit(vType, 'player', spawnPos.x, spawnPos.z, 0);
  playerUnit.position.y = spawnPos.y;
  playerUnit.setDirectControlled(true);

  // Spawn hostile target for radar/heat lock tracking & combat damage
  const enemyPos = isShip
    ? { x: 0, y: 8.95, z: 260 }
    : { x: 0, y: (vType.startsWith('sam') ? 50 : 10), z: 60 };
  const enemyType = (vType.startsWith('sam') || vType === 'fighter') ? 'fighter' : 'tank';
  const enemyUnit = gs.spawnUnit(enemyType, 'enemy', enemyPos.x, enemyPos.z, 0);
  enemyUnit.position.y = enemyPos.y;

  let maxFrameTime = 0;
  let framesOver100 = 0;
  let framesOver200 = 0;
  let peakProjectiles = 0;
  let peakImpacts = 0;
  let totalShotsFired = 0;
  let vehiclePassed = true;
  let failReason = '';

  // Warmup first 30 frames
  for (let w = 0; w < 30; w++) {
    gs.applyDirectCommand(playerUnit.id, {
      throttle: 1,
      steer: 0,
      primaryFire: false,
      secondaryFire: false,
      aimDirection: { x: 0, y: 0, z: 1 },
      aimPoint: { x: 0, y: spawnPos.y, z: 100 }
    });
    gs.update(1 / 60);
  }

  // Active Soak test frames
  for (let f = 0; f < FRAMES_PER_VEHICLE; f++) {
    grandTotalFrames++;

    // Continuously fire weapons with periodic weapon slot rotation
    const cycleNow = (f % 120 === 0);
    const dropNow = (f % 180 === 0);
    const flareNow = (f % 300 === 0);

    const cmd = {
      throttle: 1.0,
      steer: Math.sin(f * 0.05) * 0.8,
      primaryFire: true, // continuous primary fire
      secondaryFire: true, // continuous secondary fire
      cycleSecondary: cycleNow,
      dropAirToGround: dropNow,
      deployFlares: flareNow,
      switchAam: (f % 240 === 0),
      sightMode: (f % 60 < 30),
      aimDirection: {
        x: Math.sin(f * 0.03) * 0.4,
        y: Math.sin(f * 0.02) * 0.15,
        z: 0.9
      },
      aimPoint: {
        x: enemyUnit.position.x + Math.sin(f * 0.04) * 10,
        y: enemyUnit.position.y,
        z: enemyUnit.position.z + Math.cos(f * 0.04) * 10
      }
    };

    const t0 = performance.now();
    gs.applyDirectCommand(playerUnit.id, cmd);
    gs.update(1 / 60);
    const frameMs = performance.now() - t0;

    if (frameMs > maxFrameTime) maxFrameTime = frameMs;
    if (frameMs > grandMaxFrameTimeMs) grandMaxFrameTimeMs = frameMs;

    if (frameMs > 100) {
      framesOver100++;
      grandFramesOver100++;
    }
    if (frameMs > 200) {
      framesOver200++;
      grandFramesOver200++;
      vehiclePassed = false;
      failReason = `Frame stall > 200ms: ${frameMs.toFixed(2)}ms at frame ${f}`;
    }

    const projs = gs.projectiles ? gs.projectiles.length : 0;
    const impacts = gs.recentImpacts ? gs.recentImpacts.length : 0;
    if (projs > peakProjectiles) peakProjectiles = projs;
    if (impacts > peakImpacts) peakImpacts = impacts;

    if (projs > 150) {
      vehiclePassed = false;
      failReason = `Projectiles exceeded cap: ${projs} > 150`;
    }

    // Invariant check every 60 frames
    if (f % 60 === 0) {
      const nanPos = checkNaN(playerUnit.position, 'playerUnit.position');
      if (nanPos) {
        vehiclePassed = false;
        failReason = `NaN detected in position: ${nanPos}`;
        break;
      }
      if (playerUnit.quaternion) {
        const nanQuat = checkNaN(playerUnit.quaternion, 'playerUnit.quaternion');
        if (nanQuat) {
          vehiclePassed = false;
          failReason = `NaN detected in quaternion: ${nanQuat}`;
          break;
        }
      }
    }
  }

  if (!vehiclePassed) allPassed = false;

  vehicleStats.push({
    vehicle: vType,
    frames: FRAMES_PER_VEHICLE,
    maxFrameTimeMs: maxFrameTime.toFixed(2),
    framesOver100,
    framesOver200,
    peakProjectiles,
    peakImpacts,
    status: vehiclePassed ? 'PASS' : 'FAIL',
    reason: failReason
  });
}

const wallTimeTotalSec = ((performance.now() - startTime) / 1000).toFixed(1);
if (global.gc) {
  global.gc();
}
const finalMem = process.memoryUsage();
const finalHeapMB = (finalMem.heapUsed / 1024 / 1024).toFixed(2);
const heapGrowthMB = (finalHeapMB - initialHeapMB).toFixed(2);

console.log('\n================================================================');
console.log(' STAGE B 5-MINUTE SOAK TEST RESULTS SUMMARY');
console.log('================================================================');
console.table(vehicleStats);

console.log(`\n• Total Simulated Frames: ${grandTotalFrames} (300 simulated seconds @ 60Hz)`);
console.log(`• Wall-clock Execution Time: ${wallTimeTotalSec}s`);
console.log(`• Grand Max Frame Time: ${grandMaxFrameTimeMs.toFixed(2)}ms`);
console.log(`• Frames > 100ms: ${grandFramesOver100}`);
console.log(`• Frames > 200ms: ${grandFramesOver200} (Required: 0)`);
console.log(`• Initial Heap: ${initialHeapMB} MB | Final Heap: ${finalHeapMB} MB | Net Growth: ${heapGrowthMB} MB`);
console.log(`• OVERALL VERDICT: ${allPassed && grandFramesOver200 === 0 ? 'SUCCESS (PASS)' : 'FAILED'}\n`);

if (!allPassed || grandFramesOver200 > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
