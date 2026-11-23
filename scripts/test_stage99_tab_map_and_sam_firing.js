/**
 * scripts/test_stage99_tab_map_and_sam_firing.js
 * Stage 99 Automated Verification Suite:
 * Tab Target Map, Multi-Vehicle Armament, Line-of-Sight & SAM Surface/Air Firing
 */

import assert from 'assert';
import { TacticalMap } from '../src/ui/tacticalMap.js';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { WeaponInstance } from '../src/core/weapon.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let totalTests = 0;
let passedTests = 0;

function it(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  \x1b[32m[PASS]\x1b[0m ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  \x1b[31m[FAIL]\x1b[0m ${name}`);
    console.error(`        Error: ${err.message}`);
    throw err;
  }
}

console.log('================================================================');
console.log('  STAGE 99: TAB TARGET MAP & SAM FIRING AUTOMATED VERIFICATION  ');
console.log('================================================================\n');

// -----------------------------------------------------------------------------
// Suite 1: Tab Chain, Pointer Lock Safety & Input Neutralization
// -----------------------------------------------------------------------------
console.log('Suite 1: Tab Key Chain & Pointer Lock Safety');

it('Tab key toggles map, sets isMapOpen, and neutralizes control inputs', () => {
  const directInput = new DirectInputManager();
  const tacMap = new TacticalMap();
  tacMap.directInput = directInput;

  assert.strictEqual(tacMap.isOpen(), false, 'Map starts closed');
  assert.strictEqual(directInput.isMapOpen, false, 'isMapOpen starts false');

  tacMap.open(new GameState(), new Unit({ id: 'u1', type: 'tank', domain: 'land' }), directInput);
  assert.strictEqual(tacMap.isOpen(), true, 'Map is opened');
  assert.strictEqual(directInput.isMapOpen, true, 'isMapOpen is set to true');

  // Verify inputs are neutralized while map is open
  directInput.keys['KeyW'] = true;
  directInput.keys['KeyA'] = true;
  directInput.keys['Space'] = true;
  directInput.mouseDown = true;

  const cmd = directInput.getCommand();
  assert.strictEqual(cmd.throttle, 0, 'Throttle must be 0 while map isOpen');
  assert.strictEqual(cmd.steer, 0, 'Steer must be 0 while map isOpen');
  assert.strictEqual(cmd.fire, false, 'Fire must be inhibited while map isOpen');
  assert.strictEqual(cmd.secondaryFire, false, 'Secondary fire inhibited while map isOpen');

  // Verify pointer lock trap is bypassed when map is open
  let pointerLockRequested = false;
  directInput.requestPointerLock = () => { pointerLockRequested = true; };
  directInput._onMouseDown({ button: 0, preventDefault: () => {} });
  assert.strictEqual(pointerLockRequested, false, 'Clicking while map is open must NOT request pointer lock');

  // Close map
  tacMap.close();
  assert.strictEqual(tacMap.isOpen(), false, 'Map is closed');
  assert.strictEqual(directInput.isMapOpen, false, 'isMapOpen is reset to false');
});

// -----------------------------------------------------------------------------
// Suite 2: Ship Tab Map & Cruise Missile Salvo
// -----------------------------------------------------------------------------
console.log('\nSuite 2: Ship Tab Map & Cruise Missile / ASM Salvo');

it('Ship Tab Map validates naval targets and launches vertical booster cruise missiles', () => {
  const gs = new GameState();
  const tacMap = new TacticalMap();
  const ship = new Unit({
    id: 'player_destroyer',
    type: 'ship',
    domain: 'sea',
    team: 'player',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [
    {
      id: 'ship_cruise_missile',
      displayName: 'BGM-109 Tomahawk Cruise Missile',
      category: 'cruise missile',
      currentAmmo: 4,
      magazineSize: 4,
      range: 1200,
      speed: 85,
      damage: 250,
      isReady: () => true,
      discharge() { this.currentAmmo--; }
    }
  ];

  const targetShip = { id: 'enemy_corvette', type: 'unit', domain: 'sea', baseClass: 'ship', position: { x: 50, y: 0, z: 70 } };
  const targetBase = { id: 'enemy_fuel_depot', type: 'structure', position: { x: 40, y: 0, z: 90 } };

  tacMap.open(gs, ship);

  // Verify weapon recognized
  const wpn = tacMap.getTacticalWeapon();
  assert(wpn !== null, 'Ship tactical weapon must be recognized');
  assert(wpn.displayName.includes('Tomahawk'), `Weapon name should contain Tomahawk: ${wpn.displayName}`);

  // Select 2 targets with 2 missiles each (total 4 missiles)
  tacMap.selectTarget(targetShip, false);
  tacMap.selectTarget(targetBase, true);
  tacMap.adjustMissileCount(0, targetShip.id); // default 2
  tacMap.adjustMissileCount(0, targetBase.id); // default 2

  assert.strictEqual(tacMap.selectedTargets.length, 2, '2 targets selected');
  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, true, 'Salvo check must be valid');

  tacMap.launchSalvo();

  assert.strictEqual(wpn.currentAmmo, 0, 'All 4 cruise missiles discharged');
  assert.strictEqual(gs.projectiles.length, 4, '4 cruise missiles spawned in gameState');

  const p0 = gs.projectiles[0];
  assert.strictEqual(p0.isCruiseMissile, true, 'Projectile is marked as cruise missile');
  assert.strictEqual(p0.velocity.y, 32.0, 'Ship cruise missile launched with vertical boost (y: 32 m/s)');
});

// -----------------------------------------------------------------------------
// Suite 3: Tank Tab Map, Line of Sight & Ballistic Main Gun Fire
// -----------------------------------------------------------------------------
console.log('\nSuite 3: Tank Tab Map, Ballistic Arc & Line-of-Sight');

it('Tank Tab Map validates main gun range and line-of-sight before turret slew and fire', () => {
  const gs = new GameState();
  const tacMap = new TacticalMap();
  const tank = new Unit({
    id: 'player_abrams',
    type: 'tank',
    baseClass: 'tank',
    domain: 'land',
    team: 'player',
    x: 100,
    y: 25,
    z: 100,
    heading: 0
  });
  tank.weapons = [
    {
      id: 'tank_main_gun_120',
      displayName: '120mm M256 Smoothbore Gun',
      category: 'tank gun',
      currentAmmo: 30,
      magazineSize: 1,
      range: 800,
      speed: 850,
      damage: 220,
      isReady: () => true,
      discharge() { this.currentAmmo--; }
    }
  ];

  tacMap.open(gs, tank);
  const wpn = tacMap.getTacticalWeapon();
  assert(wpn !== null, 'Tank main gun recognized as tactical weapon');
  assert.strictEqual(wpn.displayName, '120mm M256 Smoothbore Gun');

  // Test target with clear line of sight
  const enemyTank = {
    id: 'enemy_t90',
    type: 'unit',
    domain: 'land',
    baseClass: 'tank',
    position: { x: 100, y: 25, z: 500 } // 400m distance (within 800m range)
  };

  tacMap.selectTarget(enemyTank, false);
  assert.strictEqual(tacMap.selectedTargets.length, 1, 'Target selected');
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 1, 'Default round count for tank is 1');

  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, true, 'Salvo should be valid with clear line of sight');

  tacMap.launchSalvo();

  assert.strictEqual(tank.designatedTargetId, 'enemy_t90', 'Target ID designated on tank');
  assert.strictEqual(tank.turretYaw, 0, 'Turret aligned to azimuth (due North, dz=400, dx=0)');
  assert(tank.turretPitch > 0, `Turret elevated for ballistic arc: ${tank.turretPitch.toFixed(4)} rad`);
  assert.strictEqual(wpn.currentAmmo, 29, 'Main gun round discharged');
  assert.strictEqual(gs.projectiles.length, 1, 'Cannon shell projectile added to gameState');
  assert.strictEqual(gs.projectiles[0].projectileType, 'shell', 'Projectile type is shell');

  // Test target blocked by terrain occlusion (simulated obstruction)
  tacMap.open(gs, tank);
  const occludedTarget = {
    id: 'occluded_base',
    type: 'structure',
    position: { x: 100, y: 0, z: 700 }
  };
  // Mock checkLineOfSight returning false
  tacMap.checkLineOfSight = () => false;
  tacMap.selectTarget(occludedTarget, false);
  tacMap.updateTargetDistances();

  const occludedCheck = tacMap._isSalvoValid();
  assert.strictEqual(occludedCheck.isValid, false, 'Salvo must NOT be valid when line-of-sight is occluded');
  assert.strictEqual(occludedCheck.code, 'NO_LINE_OF_SIGHT', 'Error code must be NO_LINE_OF_SIGHT');
});

// -----------------------------------------------------------------------------
// Suite 4: SAM Batteries (Patriot & S-400) Surface Attack Mode
// -----------------------------------------------------------------------------
console.log('\nSuite 4: SAM Batteries Surface Attack Mode');

it('SAM battery Tab Map allows surface strike against ground/naval targets with ballistic booster launch', () => {
  // Check weapons data config
  const weaponsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/weapons.json'), 'utf8'));
  assert.strictEqual(weaponsJson.weapons.sam_missile_long.allowSurfaceAttack, true, 'sam_missile_long allows surface attack');
  assert.strictEqual(weaponsJson.weapons.sam_missile_med.allowSurfaceAttack, true, 'sam_missile_med allows surface attack');
  assert.strictEqual(weaponsJson.weapons.sam_missile_short.allowSurfaceAttack, true, 'sam_missile_short allows surface attack');

  const gs = new GameState();
  const tacMap = new TacticalMap();
  const sam = new Unit({
    id: 'player_s400',
    type: 's-400',
    baseClass: 'sam_long',
    isSam: true,
    team: 'player',
    position: { x: 50, y: 5, z: 50 }
  });
  sam.weapons = [
    {
      id: 'sam_missile_long',
      displayName: '48N6E2 Long-Range SAM',
      category: 'SAM',
      allowSurfaceAttack: true,
      currentAmmo: 4,
      magazineSize: 4,
      range: 1500,
      speed: 110,
      damage: 380,
      isReady: () => true,
      discharge() { this.currentAmmo--; }
    }
  ];

  tacMap.open(gs, sam);
  const wpn = tacMap.getTacticalWeapon();
  assert(wpn !== null, 'SAM weapon recognized in Tab Map');

  const enemyBase = { id: 'enemy_coastal_battery', type: 'structure', position: { x: 500, y: 0, z: 900 } };
  tacMap.selectTarget(enemyBase, false);
  tacMap.adjustMissileCount(0, enemyBase.id); // default 2 missiles

  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, true, 'SAM surface salvo is valid');

  tacMap.launchSalvo();

  assert.strictEqual(sam.designatedGroundTargetId, 'enemy_coastal_battery', 'Ground target designated on SAM unit');
  assert.strictEqual(sam.launcherElevation, 0.85, 'Launcher canisters elevated for surface strike profile');
  assert.strictEqual(wpn.currentAmmo, 2, '2 SAM missiles discharged in salvo');
  assert.strictEqual(gs.projectiles.length, 2, '2 SAM surface attack projectiles added to gameState');

  const samProj = gs.projectiles[0];
  assert.strictEqual(samProj.isSurfaceAttack, true, 'SAM projectile flagged with isSurfaceAttack: true');
  assert.strictEqual(samProj.velocity.y, 38.0, 'SAM projectile fired with vertical booster velocity (y: 38 m/s)');
  assert.strictEqual(samProj.fuseType, 'impact', 'Surface strike SAM uses impact fuze');
  assert.strictEqual(samProj.proximityRadius, 0, 'Surface strike proximity radius set to 0 for direct structure contact');
});

// -----------------------------------------------------------------------------
// Suite 5: SAM Direct Control Firing (Space / LMB)
// -----------------------------------------------------------------------------
console.log('\nSuite 5: SAM Direct Control Firing Logic (Radar Lock vs Ground Tgt vs No Target)');

it('SAM Direct Control fires at air lock or Tab ground target, but shows NO TARGET and rejects fire if neither exists', () => {
  const gs = new GameState();
  const sam = new Unit({
    id: 'player_patriot',
    type: 'patriot',
    baseClass: 'sam_medium',
    isSam: true,
    team: 'player',
    position: { x: 0, y: 0, z: 0 }
  });
  sam.weapons = [
    {
      id: 'sam_missile_med',
      category: 'SAM',
      allowSurfaceAttack: true,
      currentAmmo: 4,
      magazineSize: 4,
      range: 1000,
      speed: 95,
      damage: 320,
      canTargetDomain: () => true,
      isReady: () => true,
      discharge() { this.currentAmmo--; }
    }
  ];

  // CASE 1: No radar air lock AND no Tab ground target
  // Press fire -> Should show "NO TARGET" warning timer and NOT fire
  sam.directCommand = { fire: true, secondaryFire: false };
  sam._updateSamDirectControl(0.1, gs);

  assert(sam.noTargetWarningTimer > 0, `noTargetWarningTimer must be active: ${sam.noTargetWarningTimer}`);
  assert.strictEqual(sam.weapons[0].currentAmmo, 4, 'Ammo must NOT decrease when fire is rejected');
  assert.strictEqual(gs.projectiles.length, 0, 'No projectiles spawned when no target');

  // CASE 2: Tab Ground Target Designated
  sam.noTargetWarningTimer = 0;
  sam.designatedGroundPos = { x: 300, y: 0, z: 400 };
  sam.designatedGroundTargetId = 'bunker_01';
  sam.directCommand = { fire: true, secondaryFire: false };
  sam._updateSamDirectControl(0.1, gs);

  assert.strictEqual(sam.weapons[0].currentAmmo, 3, 'Ammo decreases by 1 on surface attack fire');
  assert.strictEqual(gs.projectiles.length, 1, 'Surface attack projectile spawned in gameState');
  assert.strictEqual(gs.projectiles[0].isSurfaceAttack, true, 'Projectile is surface attack');

  // CASE 3: Radar Air Lock Engaged
  sam.designatedGroundPos = null;
  sam.designatedGroundTargetId = null;
  sam.lockState = 'locked';
  sam.radarTargetId = 'enemy_mig';
  const enemyFighter = new Unit({
    id: 'enemy_mig',
    type: 'mig-29',
    domain: 'air',
    baseClass: 'fighter',
    team: 'enemy',
    position: { x: 200, y: 500, z: 400 },
    health: 100
  });
  gs.entities = [sam, enemyFighter];

  sam.attackCooldownTimer = 0;
  sam.directCommand = { fire: true, secondaryFire: false };
  sam._updateSamDirectControl(0.1, gs);

  assert.strictEqual(sam.weapons[0].currentAmmo, 2, 'Ammo decreases on air target fire');
  assert.strictEqual(gs.projectiles.length, 2, 'Air interception SAM missile spawned');
  assert.strictEqual(gs.projectiles[1].targetUnitId, 'enemy_mig', 'Missile guided to enemy air unit');
});

console.log('\n================================================================');
console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED (100% SUCCESS)`);
console.log('================================================================\n');
process.exit(0);
