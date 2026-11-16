import assert from 'assert';
import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { EnemyAI } from '../src/ai/enemyAI.js';

console.log('=== Stage 5D Comprehensive Combat Headless Tests ===');

// 1. Tank Armor Hit Zones and Angle-of-Incidence Ricochet Test
console.log('\n--- Test 1: Tank Armor Hit Zones & Ricochet ---');
{
  const tank = new Unit({
    id: 'test_tank_1',
    type: 'tank',
    team: 'player',
    x: 0,
    z: 0,
    heading: 0 // Heading North (+Z)
  });
  tank.health = 100;
  tank.maxHp = 100;

  // Frontal hit: incoming from North heading South (-Z vector)
  const frontImpact = tank.takeArmorDamage(50, { x: 0, y: 0.5, z: 2 }, { x: 0, y: 0, z: -1 }, 'ap');
  console.log('Front hit result:', frontImpact);
  assert(frontImpact.hitZone === 'front', 'Hit zone should be front');
  assert(frontImpact.damageDealt < 50, 'Front armor should reduce damage');
  assert(tank.health > 50, 'Tank HP should remain above 50 due to heavy front armor');

  // Extreme angle ricochet on front armor (> 66 degrees)
  // Tank heading North (Z), incoming vector nearly perpendicular to nose: 75 deg
  const rad75 = (75 * Math.PI) / 180;
  const ricochetProjDir = { x: -Math.sin(rad75), y: 0, z: -Math.cos(rad75) };
  const ricochetImpact = tank.takeArmorDamage(50, { x: 0, y: 0.5, z: 2 }, ricochetProjDir, 'ap');
  console.log('Steep angle hit result:', ricochetImpact);
  assert(ricochetImpact.ricochet === true, 'Steep angle impact should deflect/ricochet');
  assert(ricochetImpact.damageDealt <= 8, 'Ricochet should deal minimal scratch damage');

  // Rear hit: incoming from South heading North (+Z vector)
  const rearTank = new Unit({ id: 'test_tank_rear', type: 'tank', team: 'player', x: 0, z: 0, heading: 0 });
  rearTank.health = 100;
  const rearImpact = rearTank.takeArmorDamage(40, { x: 0, y: 0.5, z: -2 }, { x: 0, y: 0, z: 1 }, 'ap');
  console.log('Rear hit result:', rearImpact);
  assert(rearImpact.hitZone === 'rear', 'Hit zone should be rear');
  assert(rearImpact.damageDealt > 40, 'Rear hit should deal critical amplified damage');
  assert(rearTank.subsystems.engine < 100, 'Rear hit should damage engine subsystem');
}

// 2. Tank Subsystems Penalty Verification
console.log('\n--- Test 2: Tank Subsystem Degradation ---');
{
  const tank = new Unit({ id: 'test_tank_subsys', type: 'tank', team: 'player', x: 0, z: 0, heading: 0 });
  tank.subsystems.engine = 0; // Destroyed engine
  tank.speed = 10;
  tank.directCommand = { throttle: 1, steer: 0, brake: false };
  for (let step = 0; step < 20; step++) {
    tank._updateTankDirectPhysics(0.1, null);
  }
  assert(tank.speed === 0, 'Zero engine health must immobilize/stall tank');

  tank.subsystems.engine = 50; // Damaged engine
  tank.speed = 0;
  tank.directCommand = { throttle: 1, steer: 0, brake: false };
  for (let step = 0; step < 10; step++) {
    tank._updateTankDirectPhysics(0.1, null);
  }
  const damagedMaxSpeed = tank.speed;
  assert(damagedMaxSpeed < 5.0, 'Damaged engine must restrict tank top speed');
  console.log('Engine subsystem mechanics verified.');
}

// 3. Smoke Shell and Concealment Line of Sight Test
console.log('\n--- Test 3: Smoke Shell & Line of Sight Blocking ---');
{
  const gameState = new GameState();
  gameState.addSmokeScreen({ x: 50, y: 0, z: 50, radius: 15, duration: 15 });

  const smokeScreens = gameState.getSmokeScreens();
  assert.strictEqual(smokeScreens.length, 1, 'Smoke screen must be recorded in gameState');

  // Point A at (50, 0, 20) looking to Point B at (50, 0, 80) passes right through smoke center (50, 0, 50)
  const isBlocked = gameState.isLineOfSightBlocked({ x: 50, z: 20 }, { x: 50, z: 80 });
  assert.strictEqual(isBlocked, true, 'Line of sight through smoke screen must be blocked');

  // Point C looking away (0, 0) to (10, 10)
  const isClear = gameState.isLineOfSightBlocked({ x: 0, z: 0 }, { x: 10, z: 10 });
  assert.strictEqual(isClear, false, 'Line of sight outside smoke screen must not be blocked');
  console.log('Smoke concealment mechanics verified.');
}

// 4. Ship Compartment & Bomb Damage Test
console.log('\n--- Test 4: Ship Compartment & Bomb Impact ---');
{
  const ship = new Unit({ id: 'test_ship', type: 'ship', team: 'player', x: 100, z: 100, heading: 0 });
  ship.health = 250;
  ship.maxHp = 250;

  // Bomb direct hit
  const bombHit = ship.takeCompartmentDamage(120, { x: 100, y: 1, z: 100 }, 'bomb');
  console.log('Ship bomb hit result:', bombHit);
  assert(bombHit.isBomb === true, 'Damage handler should recognize bomb type');
  assert(ship.health < 250 - 100, 'Bomb should deal massive structural damage to ship');

  // Test flooding progression
  ship.health = 100;
  const initialHp = ship.health;
  const hullComp = ship.compartments.find(c => c.id === 'hull');
  if (hullComp) hullComp.currentHp = 0;
  ship.update(1.0, null); // 1 sec of flooding
  assert(ship.health < initialHp, 'Breached hull must trigger flooding damage over time');
  console.log('Ship compartment and flooding verified.');
}

// 5. Automated Anti-Air Defense Battery Test
console.log('\n--- Test 5: Automated Ship Anti-Air Battery ---');
{
  const gameState = new GameState();
  const ship = new Unit({ id: 'aa_ship', type: 'ship', team: 'player', x: 0, z: 0, heading: 0 });
  const hostileFighter = new Unit({ id: 'hostile_jet', type: 'fighter', team: 'enemy', x: 20, z: 20, heading: 0 });
  hostileFighter.position.y = 8;
  gameState.entities = [ship, hostileFighter];

  // Ship automated AA burst
  ship.update(0.1, gameState);
  const activeProjs = gameState.getProjectiles();
  console.log('Spawned AA projectiles:', activeProjs.length);
  assert(activeProjs.length > 0, 'Ship AA battery must fire automated flak bursts at nearby aircraft');
  assert.strictEqual(activeProjs[0].sourceType, 'ship_aa', 'Projectile must be flagged as ship_aa');
}

// 6. Persistent Wrecks on Death
console.log('\n--- Test 6: Persistent Battlefield Wrecks ---');
{
  const gameState = new GameState();
  const deadTank = new Unit({ id: 'dead_tank_1', type: 'tank', team: 'enemy', x: 30, z: 40, heading: 1.2 });
  deadTank.health = 0; // Fatal
  gameState.entities = [deadTank];

  gameState.update(0.1);
  const wrecks = gameState.getWrecks();
  console.log('Recorded wrecks:', wrecks.length);
  assert.strictEqual(wrecks.length, 1, 'Destroyed unit must persist as a battlefield wreck');
  assert.strictEqual(wrecks[0].unitType, 'tank', 'Wreck unitType must match');
  assert.strictEqual(wrecks[0].position.x, 30, 'Wreck coordinates must match');
}

// 7. Tactical AI Weapon Selection & Flare Countermeasures
console.log('\n--- Test 7: AI Tactical Weapon Selection & Countermeasures ---');
{
  const ai = new EnemyAI();
  const aiTank = new Unit({ id: 'ai_tank', type: 'tank', team: 'enemy', x: 0, z: 0, heading: 0 });
  const heavyArmorTarget = new Unit({ id: 'heavy_tank', type: 'tank', team: 'player', x: 50, z: 0, heading: 0 });
  const softSamTarget = new Unit({ id: 'soft_sam', type: 'sam_medium', team: 'player', x: 50, z: 0, heading: 0 });

  // AI Tank weapon against heavy tank
  ai._selectTacticalWeaponForUnit(aiTank, heavyArmorTarget, 50);
  assert.strictEqual(aiTank.selectedWeaponIndex, 0, 'AI Tank should choose AP shell against armored tanks');

  // AI Tank weapon against soft SAM
  ai._selectTacticalWeaponForUnit(aiTank, softSamTarget, 50);
  assert.strictEqual(aiTank.selectedWeaponIndex, 1, 'AI Tank should choose HE shell against unarmored SAM');

  // AI Fighter flare deployment against incoming missile
  const gameState = new GameState();
  const aiFighter = new Unit({ id: 'ai_jet', type: 'fighter', team: 'enemy', x: 100, z: 100, heading: 0 });
  aiFighter.flares = 10;
  aiFighter.incomingMissiles = [{ id: 'missile_1', distance: 40, eta: 0.8 }];
  gameState.entities = [aiFighter];

  ai._updateUnitBehavior(aiFighter, 0, [aiFighter], [], true, null, gameState);
  assert(aiFighter.flares < 10, 'AI Fighter must deploy flares when threatened by incoming missile');
  assert(gameState.getFlares().length > 0, 'Flares must appear in gameState');
  console.log('AI tactics and countermeasure reflexes verified.');
}

console.log('\nALL STAGE 5D COMBAT TESTS PASSED SUCCESSFULLY! (100% OK)');
