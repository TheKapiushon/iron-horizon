import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import unitsData from '../data/units.json' assert { type: 'json' };
import weaponsData from '../data/weapons.json' assert { type: 'json' };

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`✅ ${message}`);
}

console.log('=== TEST SUITE: SUB-STAGE 5C-2 (AIR DEFENSE LOGIC) ===\n');

// 1. Data Verification
console.log('--- 1. DATA VERIFICATION ---');
const s400Spec = unitsData.units.sam_long;
const patriotSpec = unitsData.units.sam_medium;

assert(s400Spec !== undefined, 'sam_long definition exists in units.json');
assert(patriotSpec !== undefined, 'sam_medium definition exists in units.json');
assert(s400Spec.radarDetectionRange === 160, 'sam_long radar detection range is 160m');
assert(patriotSpec.radarDetectionRange === 110, 'sam_medium radar detection range is 110m');
assert(s400Spec.minEngagementRange === 25, 'sam_long min engagement range (blind zone) is 25m');
assert(patriotSpec.minEngagementRange === 15, 'sam_medium min engagement range (blind zone) is 15m');
assert(s400Spec.radarLockTime === 2.5, 'sam_long lock time is 2.5s');
assert(patriotSpec.radarLockTime === 1.8, 'sam_medium lock time is 1.8s');

const s400Wpn = weaponsData.weapons.sam_missile_long;
const patriotWpn = weaponsData.weapons.sam_missile_med;
assert(s400Wpn !== undefined && s400Wpn.guidance === 'radar', 'sam_missile_long is radar guided');
assert(patriotWpn !== undefined && patriotWpn.guidance === 'radar', 'sam_missile_med is radar guided');
assert(s400Wpn.targetDomains.includes('air') && !s400Wpn.targetDomains.includes('land'), 'sam_missile_long only targets air domain');

// 2. Track-then-lock and Launch Sequence Test
console.log('\n--- 2. TRACK-THEN-LOCK AND LAUNCH SEQUENCE ---');
const game = new GameState();
game.entities = [];
game.projectiles = [];

// Spawn player S-400 at (0, 0)
const s400 = new Unit({
  id: 'sam_player_1',
  type: 'sam_long',
  team: 'player',
  x: 0,
  z: 0,
  heading: 0
});
game.entities.push(s400);

// Spawn hostile enemy fighter at (0, 80) flying at altitude 20m (within 160m radar range, outside 25m blind zone)
const enemyFighter = new Unit({
  id: 'fighter_enemy_1',
  type: 'fighter',
  team: 'enemy',
  x: 0,
  z: 135,
  heading: Math.PI
});
enemyFighter.position.y = 20;
enemyFighter.ammo = 0; // disarm fighter so it doesn't fire first
game.entities.push(enemyFighter);

// Step simulation: S-400 should acquire and start locking
game.update(0.1);
assert(s400.targetEnemyId === 'fighter_enemy_1', 'S-400 automatically tracks enemy fighter');
assert(s400.lockState === 'locking' || s400.lockState === 'tracking', `S-400 enters locking/tracking state (current: ${s400.lockState})`);

// Step simulation until S-400 missile fires
let samProj = null;
for (let i = 0; i < 35; i++) {
  game.update(0.1);
  const found = game.getProjectiles().find(p => p.sourceType === 'sam_long');
  if (found) {
    samProj = found;
    break;
  }
}

assert(samProj !== null, 'SAM missile fired after lock acquired');
assert(samProj.sourceType === 'sam_long', 'Fired projectile is from sam_long');
assert(samProj.targetUnitId === 'fighter_enemy_1', 'Missile target is enemy fighter');
assert(samProj.guidance === 'radar', 'Missile guidance is radar');
assert(samProj.velocity.y > 20, `S-400 vertical launch booster physics applied (vy: ${samProj.velocity.y.toFixed(1)} m/s)`);

// 3. Pilot RWR Warning Test
console.log('\n--- 3. PILOT RWR INCOMING MISSILE WARNING ---');
// When missile is in flight, gameState.update calculates incomingMissiles on aircraft
assert(enemyFighter.incomingMissiles.length >= 1, `Hostile pilot received RWR threat warning (${enemyFighter.incomingMissiles.length} incoming)`);
const rwrAlert = enemyFighter.incomingMissiles[0];
assert(rwrAlert.isSam === true, 'RWR identifies threat as SAM');
assert(rwrAlert.guidance === 'radar', 'RWR identifies threat as radar-guided');
assert(rwrAlert.distance > 0 && rwrAlert.eta > 0, `RWR calculates distance (${rwrAlert.distance.toFixed(1)}m) and ETA (${rwrAlert.eta.toFixed(1)}s)`);

// 4. Blind Zone (Minimum Engagement Range) Enforcement Test
console.log('\n--- 4. BLIND ZONE ENFORCEMENT (< 25m) ---');
const gameBlind = new GameState();
gameBlind.entities = [];
gameBlind.projectiles = [];

const s400Blind = new Unit({
  id: 'sam_blind_1',
  type: 'sam_long',
  team: 'player',
  x: 0,
  z: 0,
  heading: 0
});
gameBlind.entities.push(s400Blind);

// Spawn enemy fighter right above SAM inside blind zone (distance = 18m < 25m)
const closeFighter = new Unit({
  id: 'fighter_close_1',
  type: 'fighter',
  team: 'enemy',
  x: 5,
  z: 10,
  heading: 0
});
closeFighter.position.y = 10; // hypot(5, 10, 10) = 15m < 25m
closeFighter.speed = 0;
closeFighter.minSpeed = 0;
gameBlind.entities.push(closeFighter);

// Step 3 seconds: S-400 should be in blind_zone state and NOT fire
for (let i = 0; i < 30; i++) {
  gameBlind.update(0.1);
}

assert(gameBlind.getProjectiles().length === 0, 'No missile fired because target is in blind zone (< 25m)');
assert(s400Blind.lockState === 'blind_zone' || s400Blind.lockState === 'searching', `Lock state reflects blind zone / searching (current: ${s400Blind.lockState})`);

// 5. Flare / Decoy Interaction
console.log('\n--- 5. FLARE COUNTERMEASURE DECOY TEST ---');
const gameFlare = new GameState();
gameFlare.entities = [];
gameFlare.projectiles = [];

const trackedFighter = new Unit({
  id: 'f_target',
  type: 'fighter',
  team: 'enemy',
  x: 0,
  z: 50,
  heading: 0
});
trackedFighter.position.y = 20;
gameFlare.entities.push(trackedFighter);

const incomingRadarMissile = new Projectile({
  sourceUnitId: 'sam_test',
  sourceType: 'sam_long',
  targetUnitId: 'f_target',
  team: 'player',
  startPosition: { x: 0, y: 10, z: 0 },
  targetPosition: { x: 0, y: 20, z: 50 },
  speed: 130,
  damage: 85,
  projectileType: 'missile',
  guidance: 'radar',
  turnRate: 3.2,
  velocity: { x: 0, y: 10, z: 80 }
});
gameFlare.addProjectile(incomingRadarMissile);

// Deploy 6 flares near target
for (let f = 0; f < 6; f++) {
  gameFlare.addFlare({
    id: 'flare_' + f,
    position: { x: (Math.random() - 0.5) * 4, y: 19, z: 48 + Math.random() * 4 },
    velocity: { x: (Math.random() - 0.5) * 6, y: -2, z: -10 },
    lifetime: 4.5
  });
}

// Update simulation: radar missile proximity to flares should test lock decoy
let lockBroke = false;
for (let s = 0; s < 15; s++) {
  gameFlare.update(0.05);
  if (incomingRadarMissile.guidance === 'none') {
    lockBroke = true;
    break;
  }
}
assert(lockBroke === true, 'Flares successfully seduced / spoofed radar missile guidance');

// 6. Anti-Surface Limitation Check (SAM cannot engage tanks)
console.log('\n--- 6. ANTI-SURFACE RESTRICTION TEST ---');
const gameSurface = new GameState();
gameSurface.entities = [];
gameSurface.projectiles = [];

const patriot = new Unit({
  id: 'patriot_1',
  type: 'sam_medium',
  team: 'player',
  x: 0,
  z: 0,
  heading: 0
});
gameSurface.entities.push(patriot);

// Hostile tank 40m away
const enemyTank = new Unit({
  id: 'tank_enemy',
  type: 'tank',
  team: 'enemy',
  x: 0,
  z: 40,
  heading: 0
});
gameSurface.entities.push(enemyTank);

// Step 3 seconds: Patriot must not engage ground tank
for (let i = 0; i < 30; i++) {
  gameSurface.update(0.1);
}

assert(gameSurface.getProjectiles().length === 0, 'SAM does NOT fire on ground tanks (air-defense only)');
assert(patriot.targetEnemyId === null, 'SAM does not target ground vehicles');

console.log('\n==================================================');
console.log('🎉 ALL SUB-STAGE 5C-2 HEADLESS TESTS PASSED!');
console.log('==================================================\n');
