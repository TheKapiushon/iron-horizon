import assert from 'node:assert';
import { GameState } from './src/core/gameState.js';
import { Unit } from './src/core/unit.js';
import { Projectile } from './src/core/projectile.js';

console.log('--- RUNNING SUB-STAGE 5B FIGHTER LOADOUT TEST SUITE ---');

// 1. Verify Fighter 6-slot loadout
{
  const gs = new GameState();
  const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  assert.ok(fighter, 'Player fighter should exist');
  assert.strictEqual(fighter.weapons.length, 6, 'Fighter should have 6 weapons in loadout');
  assert.strictEqual(fighter.weapons[0].id, 'fighter_cannon_20mm', 'Slot 1: 20mm cannon');
  assert.strictEqual(fighter.weapons[1].id, 'aam_short_heat', 'Slot 2: AIM-9 Sidewinder');
  assert.strictEqual(fighter.weapons[2].id, 'aam_med_radar', 'Slot 3: AIM-120 AMRAAM');
  assert.strictEqual(fighter.weapons[3].id, 'rocket_pod_unguided', 'Slot 4: Hydra Rocket Pod');
  assert.strictEqual(fighter.weapons[4].id, 'bomb_500lb', 'Slot 5: 500lb Bomb');
  assert.strictEqual(fighter.weapons[5].id, 'bomb_2000lb', 'Slot 6: 2000lb Heavy Bomb');
  assert.strictEqual(fighter.flares, 16, 'Fighter should start with 16 flare charges');
  console.log('✓ Test 1 Passed: Fighter has all 6 weapons and 16 flare charges.');
}

// 2. Weight Penalty Test
{
  const gs = new GameState();
  const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  fighter.setDirectControlled(true);

  // Both bombs loaded: 2000lb bomb should apply 0.72 multiplier
  fighter.applyDirectCommand({ throttle: 1.0, aimDirection: { x: 0, y: 0, z: 1 } });
  fighter._updateFighterDirectPhysics(0.016, gs);
  assert.ok(Math.abs(fighter.agilityWeightPenalty - 0.72) < 0.01, `Loaded 2000lb bomb should impose 0.72 penalty (got ${fighter.agilityWeightPenalty})`);

  // Deplete 2000lb bomb
  const b2000 = fighter.weapons.find(w => w.id === 'bomb_2000lb');
  b2000.currentAmmo = 0;
  fighter._updateFighterDirectPhysics(0.016, gs);
  assert.ok(Math.abs(fighter.agilityWeightPenalty - 0.88) < 0.01, `With only 500lb bomb, penalty should be 0.88 (got ${fighter.agilityWeightPenalty})`);

  // Deplete 500lb bomb
  const b500 = fighter.weapons.find(w => w.id === 'bomb_500lb');
  b500.currentAmmo = 0;
  fighter._updateFighterDirectPhysics(0.016, gs);
  assert.strictEqual(fighter.agilityWeightPenalty, 1.0, 'With no bombs loaded, agility penalty should be 1.0 (clean aircraft)');
  console.log('✓ Test 2 Passed: Bomb weight penalties correctly scale agility and restore when dropped.');
}

// 3. Flare deployment
{
  const gs = new GameState();
  const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  assert.strictEqual(gs.getFlares().length, 0);

  const deployed = fighter.deployFlares(gs);
  assert.ok(deployed, 'Flares should deploy successfully');
  assert.strictEqual(fighter.flares, 15, 'Flares count should decrease from 16 to 15');
  assert.strictEqual(gs.getFlares().length, 2, 'Two flare entities should be added to simulation');
  
  // Advance simulation past initial pop apogee to verify gravity fall
  const initY = gs.getFlares()[0].position.y;
  for (let i = 0; i < 20; i++) {
    gs.update(0.05);
  }
  assert.ok(gs.getFlares()[0].position.y < initY, 'Flare should fall downward with gravity after apogee');
  console.log('✓ Test 3 Passed: Flare deployment and physics working correctly.');
}

// 4. Heat-Seeking Missile Decoyed by Flares
{
  const gs = new GameState();
  const playerFighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  const enemyFighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'enemy');
  
  // Enemy fires heat missile towards player
  const missile = new Projectile({
    sourceUnitId: enemyFighter.id,
    sourceType: 'fighter',
    targetUnitId: playerFighter.id,
    team: 'enemy',
    startPosition: { x: playerFighter.position.x, y: playerFighter.position.y, z: playerFighter.position.z - 40 },
    velocity: { x: 0, y: 0, z: 90 },
    speed: 90,
    damage: 85,
    projectileType: 'missile',
    guidance: 'heat',
    turnRate: 2.4
  });
  gs.addProjectile(missile);

  // Player deploys flares
  playerFighter.deployFlares(gs);
  const flares = gs.getFlares();
  assert.ok(flares.length > 0, 'Flares should be in air');

  // Advance simulation several steps to let missile seeker detect flare
  let decoyed = false;
  for (let i = 0; i < 20; i++) {
    missile.update(0.05, gs);
    if (missile.decoyedByFlareId) {
      decoyed = true;
      break;
    }
  }
  assert.ok(decoyed, 'Heat-seeking missile should be decoyed by nearby flares');
  console.log('✓ Test 4 Passed: Heat-seeking missile is decoyed by countermeasure flares.');
}

// 5. Radar-Guided Missile Lost Lock on Notch / Cold
{
  const gs = new GameState();
  const playerFighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  const enemyFighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'enemy');

  // Missile coming from south (z = -60) pointing north
  const radarMissile = new Projectile({
    sourceUnitId: enemyFighter.id,
    sourceType: 'fighter',
    targetUnitId: playerFighter.id,
    team: 'enemy',
    startPosition: { x: playerFighter.position.x, y: playerFighter.position.y, z: playerFighter.position.z - 60 },
    velocity: { x: 0, y: 0, z: 120 },
    speed: 120,
    damage: 110,
    projectileType: 'missile',
    guidance: 'radar',
    turnRate: 1.5
  });
  gs.addProjectile(radarMissile);

  // Target notches: flies perpendicular (steer 90 deg / heading = PI/2)
  playerFighter.heading = Math.PI * 0.5; // East
  playerFighter.speed = 30; // Flying fast beam aspect

  for (let i = 0; i < 30; i++) {
    radarMissile.update(0.02, gs);
  }
  assert.strictEqual(radarMissile.guidance, 'none', 'Radar missile should lose lock when target notches (beam aspect)');
  console.log('✓ Test 5 Passed: Radar-guided missile breaks lock on beam notch / cold aspect.');
}

// 6. Bomb Gravity Release
{
  const gs = new GameState();
  const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
  fighter.selectWeapon(4); // bomb_500lb
  fighter.setDirectControlled(true);

  // Trigger drop
  fighter.applyDirectCommand({ fire: true });
  fighter._updateFighterGuns(0.016, gs);
  
  const projs = gs.getProjectiles();
  const bomb = projs.find(p => p.projectileType === 'bomb');
  assert.ok(bomb, 'Bomb projectile should be spawned in simulation');
  assert.strictEqual(bomb.gravity, 14.0, 'Bomb should use gravity 14.0 m/s^2');
  assert.strictEqual(bomb.blastRadius, 8.0, '500lb bomb should have 8.0m blast radius');

  // Step bomb until it impacts ground
  let impacted = false;
  for (let i = 0; i < 200; i++) {
    bomb.update(0.03, gs);
    if (!bomb.alive) {
      impacted = true;
      break;
    }
  }
  assert.ok(impacted, 'Bomb should impact ground surface');
  assert.ok(gs.recentImpacts.length > 0, 'Impact should be recorded in recentImpacts');
  assert.ok(gs.recentImpacts[0].hitDetails.isBomb, 'Hit details should mark isBomb');
  console.log('✓ Test 6 Passed: Bomb release, ballistic trajectory, and ground impact confirmed.');
}

console.log('ALL SUB-STAGE 5B CORE TESTS PASSED WITH 100% SUCCESS!');
