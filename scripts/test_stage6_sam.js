import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { TacticalExecutor } from '../src/ai/tactics.js';
import unitsData from '../data/units.json' assert { type: 'json' };
import weaponsData from '../data/weapons.json' assert { type: 'json' };

console.log('=== Stage 6 Automated Verification: SAM Air Defense Units ===');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`[PASS] ${message}`);
    passCount++;
  } else {
    console.error(`[FAIL] ${message}`);
    failCount++;
  }
}

// -------------------------------------------------------------
// PART 1: S-400 Long-Range SAM Playability & Stats
// -------------------------------------------------------------
console.log('\n--- Part 1: S-400 Long-Range SAM (sam_long) ---');
const gs = new GameState({ mapName: 'desert_outpost' });

const s400 = new Unit({
  id: 'sam_s400_p1',
  type: 'sam_long',
  team: 'player',
  x: 0,
  z: 0,
  heading: 0,
  customSpec: unitsData.units.sam_long
});
s400.isDirectControlled = true;
gs.addEntity(s400);

assert(s400.isSam === true, 'S-400 flagged as SAM air defense unit');
assert(s400.radarDetectionRange === 160, `S-400 radar detection range is 160m (got ${s400.radarDetectionRange})`);
assert(s400.minEngagementRange === 25, `S-400 blind zone minimum range is 25m (got ${s400.minEngagementRange})`);
assert(s400.radarLockTime === 2.5, `S-400 radar lock delay is 2.5s (got ${s400.radarLockTime})`);
assert(s400.weapons && s400.weapons.length > 0 && s400.weapons[0].id === 'sam_missile_long', 'S-400 armed with 48N6E long-range SAM missiles');
assert(s400.weapons[0].targetDomains.length === 1 && s400.weapons[0].targetDomains[0] === 'air', 'S-400 missiles strictly target aircraft only');

// Radar sweep animation
const initialSweep = s400.radarSweepAngle || 0;
s400.directCommand = { fire: false, primaryFire: false, secondaryFire: false };
s400.update(0.1, gs);
assert(s400.radarSweepAngle !== initialSweep, 'Radar sweep animation rotates over time');

// -------------------------------------------------------------
// PART 2: Lock-on Sequence & Time Delay
// -------------------------------------------------------------
console.log('\n--- Part 2: Radar Lock-on Sequence & Time Delay ---');

const enemyFighter = new Unit({
  id: 'enemy_jet_1',
  type: 'fighter',
  team: 'enemy',
  x: 0,
  z: 80, // 80m away: well inside 160m radar and outside 25m blind zone
  heading: 0,
  customSpec: unitsData.units.fighter
});
enemyFighter.position.y = 45; // in flight
gs.addEntity(enemyFighter);

// Step simulation: SAM should acquire and begin locking
s400.directCommand = { aimDirection: { x: 0, y: 0.5, z: 0.86 }, primaryFire: false, fire: false };
s400.update(0.1, gs);
assert(s400.radarTargetId === enemyFighter.id, 'SAM acquired enemy fighter contact');
assert(s400.lockState === 'locking', `Lock state is "locking" during tracking delay (got ${s400.lockState})`);
assert(s400.lockTimer > 0 && s400.lockTimer < s400.radarLockTime, `Lock timer accumulating (${s400.lockTimer.toFixed(2)}s / ${s400.radarLockTime}s)`);

// Advance time until lock is confirmed (2.5s)
for (let t = 0; t < 26; t++) {
  s400.update(0.1, gs);
}
assert(s400.lockState === 'locked', `Lock state is "locked" after ${s400.radarLockTime}s delay (got ${s400.lockState})`);

// -------------------------------------------------------------
// PART 3: Blind Zone Enforcement
// -------------------------------------------------------------
console.log('\n--- Part 3: SAM Blind Zone Enforcement ---');

// Move enemy fighter directly into blind zone (15m < 25m)
enemyFighter.position.x = 0;
enemyFighter.position.y = 12;
enemyFighter.position.z = 15;

s400.update(0.1, gs);
assert(s400.lockState === 'blind_zone', `Target in blind zone breaks lock (lockState: ${s400.lockState})`);

// Attempt to fire while in blind zone -> must NOT fire
gs.projectiles = [];
s400.directCommand = { primaryFire: true, fire: true, secondaryFire: false };
s400.update(0.1, gs);
assert(gs.getProjectiles().length === 0, 'SAM cannot fire at targets inside blind zone');

// -------------------------------------------------------------
// PART 4: Tube Launch, Proportional Navigation & Flares
// -------------------------------------------------------------
console.log('\n--- Part 4: Tube Launch, Missiles & Flare Decoy ---');

// Move fighter back to valid engagement zone (70m away)
enemyFighter.position.x = 0;
enemyFighter.position.y = 40;
enemyFighter.position.z = 70;

// Relock (ensure trigger is released while locking)
s400.directCommand = { primaryFire: false, fire: false, secondaryFire: false };
for (let t = 0; t < 28; t++) {
  s400.update(0.1, gs);
}
assert(s400.lockState === 'locked', 'Target relocked at 70m');

// Fire SAM missile from tubes
const initialAmmo = s400.weapons[0].currentAmmo;
s400.directCommand = { primaryFire: true, fire: true, secondaryFire: false };
s400.update(0.1, gs);

const projs = gs.getProjectiles();
assert(projs.length === 1, 'SAM missile launched from tube');
const samMissile = projs[0];
assert(samMissile.projectileType === 'missile', 'Projectile is missile');
assert(samMissile.guidance === 'radar', 'Guidance is active radar homing');
assert(samMissile.velocity.y > 50, `VLS vertical ejection booster velocity (vy: ${samMissile.velocity.y.toFixed(1)})`);
assert(s400.weapons[0].currentAmmo === initialAmmo - 1, 'Canister ammo decremented');
assert(s400.attackCooldownTimer > 0, `Reload cooldown activated (${s400.attackCooldownTimer.toFixed(1)}s)`);

// RWR Warning check on target aircraft
gs.update(0.016);
assert(enemyFighter.incomingMissiles && enemyFighter.incomingMissiles.length === 1, 'Target aircraft RWR detected incoming SAM missile');
const rwrAlert = enemyFighter.incomingMissiles[0];
assert(rwrAlert.isSam === true, 'RWR identifies threat as SAM');
assert(rwrAlert.eta > 0, `RWR calculates missile ETA (${rwrAlert.eta}s)`);

// Deploy flares from fighter to fool missile
gs.addFlare({
  id: 'flare_test_1',
  position: { x: enemyFighter.position.x, y: enemyFighter.position.y - 1, z: enemyFighter.position.z - 2 },
  lifetime: 2.5
});

// Update projectile multiple steps near flares: radar lock has chance to be broken/seduced
let lockDecoyed = false;
for (let step = 0; step < 20; step++) {
  samMissile.position.x = enemyFighter.position.x + 5;
  samMissile.position.y = enemyFighter.position.y;
  samMissile.position.z = enemyFighter.position.z + 10;
  samMissile.update(0.05, gs);
  if (samMissile.guidance === 'none') {
    lockDecoyed = true;
    break;
  }
}
assert(lockDecoyed, 'Proportional-navigation SAM missile seduced/fooled by flare bundle (guidance lost)');

// -------------------------------------------------------------
// PART 5: MIM-104 Patriot Medium-Range SAM (sam_medium)
// -------------------------------------------------------------
console.log('\n--- Part 5: MIM-104 Patriot Medium-Range SAM (sam_medium) ---');

const patriot = new Unit({
  id: 'sam_patriot_p1',
  type: 'sam_medium',
  team: 'player',
  x: 10,
  z: 10,
  heading: 0,
  customSpec: unitsData.units.sam_medium
});
patriot.isDirectControlled = true;
gs.addEntity(patriot);

assert(patriot.isSam === true, 'Patriot flagged as SAM');
assert(patriot.radarDetectionRange === 110, `Patriot detection range is 110m (got ${patriot.radarDetectionRange})`);
assert(patriot.minEngagementRange === 15, `Patriot blind zone is 15m (got ${patriot.minEngagementRange})`);
assert(patriot.radarLockTime === 1.8, `Patriot fast lock time is 1.8s (got ${patriot.radarLockTime})`);
assert(patriot.weapons[0].currentAmmo === 8, 'Patriot carries 8 ready missiles');

// -------------------------------------------------------------
// PART 6: AI Usage of SAM Units
// -------------------------------------------------------------
console.log('\n--- Part 6: Tactical AI Usage of SAM Units ---');

const aiSam = new Unit({
  id: 'ai_sam_1',
  type: 'sam_medium',
  team: 'enemy',
  x: 100,
  z: 100,
  heading: Math.PI,
  customSpec: unitsData.units.sam_medium
});
aiSam.aiControlled = true;
gs.addEntity(aiSam);

const playerJet = new Unit({
  id: 'player_jet_1',
  type: 'fighter',
  team: 'player',
  x: 100,
  z: 150, // 50m away from AI SAM
  heading: 0,
  customSpec: unitsData.units.fighter
});
playerJet.position.y = 35;
gs.addEntity(playerJet);

// AI tactics execution on SAM
const tactics = new TacticalExecutor();
tactics.execute('ATTACK_DIRECT', aiSam, 0, playerJet, [aiSam], { isVisible: () => true }, gs, {}, 0.1, 5.0);

// AI SAM should target the player jet and select radar SAM weapon
assert(aiSam.getActiveWeapon().guidance === 'radar', 'Tactical AI selected radar-guided SAM weapon');

// Advance AI combat ticks
for (let t = 0; t < 25; t++) {
  aiSam.update(0.1, gs);
}
assert(aiSam.targetEnemyId === playerJet.id, 'AI SAM tracked player fighter');
assert(aiSam.lockState === 'locked' || aiSam.attackCooldownTimer > 0, 'AI SAM locked onto player fighter and engaged');

// -------------------------------------------------------------
// SUMMARY
// -------------------------------------------------------------
console.log(`\n=== Verification Summary: ${passCount} Passed, ${failCount} Failed ===`);
if (failCount > 0) {
  process.exit(1);
} else {
  console.log('ALL TESTS PASSED SUCCESSFULLY!');
}
