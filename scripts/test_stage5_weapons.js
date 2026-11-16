import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import unitsData from '../data/units.json' assert { type: 'json' };
import weaponsData from '../data/weapons.json' assert { type: 'json' };

console.log('=== Stage 5 Automated Verification: Tank & Ship Weapons ===');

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
// PART 1: TANK WEAPONS TEST
// -------------------------------------------------------------
console.log('\n--- Part 1: Tank Main Gun & Coaxial MG ---');

const gsTank = new GameState({ mapName: 'desert_outpost' });
const tankSpec = unitsData.units.tank;
const tank = new Unit({ id: 'tank_p1', type: 'tank', team: 'player', x: 50, z: 50, heading: 0, customSpec: tankSpec });
tank.isDirectControlled = true;
gsTank.addEntity(tank);

// 1. Initial Tank weapon loadout check
assert(tank.weapons && tank.weapons.length >= 4, 'Tank has full weapon loadout (AP, HE, Smoke, Coax MG)');
const initialApAmmo = tank.weapons[0].currentAmmo;
const initialCoaxAmmo = tank.weapons[3].currentAmmo;

// 2. Main Gun Firing with LMB
tank.directCommand = { primaryFire: true, fire: true, secondaryFire: false };
tank.update(0.016, gsTank);

const projsAfterMain = gsTank.getProjectiles();
assert(projsAfterMain.length === 1, 'Tank main gun shell spawned on primary fire');
const mainShell = projsAfterMain[0];
assert(mainShell.projectileType === 'shell', `Projectile type is shell (got ${mainShell.projectileType})`);
assert(mainShell.gravity === 4.2, `Shell has fast flat trajectory with slight drop (gravity: ${mainShell.gravity})`);
assert(tank.barrelRecoil > 0.3, `Gun barrel recoil applied (${tank.barrelRecoil.toFixed(2)})`);
assert(tank.hullRecoilPitch < -0.02, `Hull recoil pitch applied (${tank.hullRecoilPitch.toFixed(3)})`);
assert(tank.attackCooldownTimer > 0, `Reload timer active (${tank.attackCooldownTimer.toFixed(2)}s)`);

// 3. Coaxial Machine Gun Firing with Space
gsTank.projectiles = [];
tank.directCommand = { primaryFire: false, fire: false, secondaryFire: true };
tank.update(0.016, gsTank);

const projsAfterCoax = gsTank.getProjectiles();
assert(projsAfterCoax.length === 1, 'Coaxial MG spawned bullet tracer on Space key');
const coaxBullet = projsAfterCoax[0];
assert(coaxBullet.projectileType === 'bullet', `Projectile type is bullet (got ${coaxBullet.projectileType})`);
assert(coaxBullet.speed === (weaponsData.weapons.tank_coax_mg.speed || 140), `Coax bullet speed matches weapons.json (${coaxBullet.speed} m/s)`);
assert(tank.weapons[3].currentAmmo === initialCoaxAmmo - 1, 'Coaxial MG ammo consumed correctly');

// 4. Ctrl Weapon Switch (AP -> HE -> Smoke -> Coax MG -> AP)
tank.cycleSecondaryWeapon();
assert(tank.selectedWeaponIndex === 1, `Ctrl switched to HE Shell (index 1)`);
tank.cycleSecondaryWeapon();
assert(tank.selectedWeaponIndex === 2, `Ctrl switched to Smoke Shell (index 2)`);
tank.cycleSecondaryWeapon();
assert(tank.selectedWeaponIndex === 3, `Ctrl switched to Coax MG (index 3)`);

// 5. LMB fires Coax MG when selected
gsTank.projectiles = [];
tank.coaxCooldownTimer = 0; // ready to fire
tank.directCommand = { primaryFire: false, fire: true, secondaryFire: false };
tank.update(0.016, gsTank);
const projsLmbCoax = gsTank.getProjectiles();
assert(projsLmbCoax.length === 1 && projsLmbCoax[0].projectileType === 'bullet', 'LMB fires Coax MG when selected');

tank.cycleSecondaryWeapon();
assert(tank.selectedWeaponIndex === 0, `Ctrl cycled back to AP Shell (index 0)`);

// -------------------------------------------------------------
// PART 2: SHIP WEAPONS TEST
// -------------------------------------------------------------
console.log('\n--- Part 2: Ship 40mm AA & Cruise/Heavy Anti-Ship Missiles ---');

const gsShip = new GameState({ mapName: 'desert_outpost' });
const shipSpec = unitsData.units.ship;
const ship = new Unit({ id: 'ship_p1', type: 'ship', team: 'player', x: 100, z: 100, heading: 0, customSpec: shipSpec });
ship.isDirectControlled = true;
gsShip.addEntity(ship);

assert(ship.weapons && ship.weapons.length >= 6, `Ship has 6 weapon slots configured (got ${ship.weapons.length})`);
assert(ship.weapons[3].id === 'ship_aa_cannon_40mm', 'Slot 4 is 40mm AA Cannon');
assert(ship.weapons[4].id === 'ship_cruise_missile', 'Slot 5 is Cruise Missile (Tomahawk)');
assert(ship.weapons[5].id === 'ship_heavy_asm', 'Slot 6 is Heavy Anti-Ship Missile');

// 1. Anti-Air Machine Gun (40mm) Firing with LMB when AA selected (Slot 3)
ship.selectWeapon(3);
ship.directCommand = { primaryFire: true, fire: true, secondaryFire: false };
ship.update(0.016, gsShip);

const shipProjs = gsShip.getProjectiles();
assert(shipProjs.length === 1, '40mm AA cannon fires with LMB');
const aaRound = shipProjs[0];
assert(aaRound.projectileType === 'bullet', '40mm AA round is high-velocity bullet');
assert(aaRound.speed === 150, `40mm AA tracer speed is 150 m/s (got ${aaRound.speed})`);
assert(weaponsData.weapons.ship_aa_cannon_40mm.targetDomains.includes('air') &&
       weaponsData.weapons.ship_aa_cannon_40mm.targetDomains.includes('sea'), '40mm AA targets multi-domain (air, land, sea)');

// 2. Cruise Missile Launch with Space Key from Deck Canister
gsShip.projectiles = [];
ship.directCommand = { primaryFire: false, fire: false, secondaryFire: true };
ship.update(0.016, gsShip);

const missileProjs = gsShip.getProjectiles();
assert(missileProjs.length === 1, 'Cruise missile launched with Space key');
const cruiseMissile = missileProjs[0];
assert(cruiseMissile.projectileType === 'missile', 'Projectile type is missile');
assert(cruiseMissile.velocity.y === 28.0, `Cruise missile has vertical climb booster velocity (vy: ${cruiseMissile.velocity.y})`);
assert(cruiseMissile.climbTimer === 0.65, `Cruise missile has initial climb timer (${cruiseMissile.climbTimer}s)`);
assert(cruiseMissile.damage === 140, `Cruise missile damage is 140 (got ${cruiseMissile.damage})`);
assert(Math.abs(cruiseMissile.position.x - (ship.position.x - 0.65)) < 0.2 ||
       Math.abs(cruiseMissile.position.x - (ship.position.x + 0.65)) < 0.2, 'Launched from deck canister position');

// 3. Ctrl switches missile type: Cruise Missile (4) <-> Heavy ASM (5)
ship.cycleSecondaryWeapon();
assert(ship.selectedMissileIndex === 5 && ship.selectedWeaponIndex === 5, 'Ctrl switched missile type to Heavy ASM (index 5)');

// 4. Heavy Anti-Ship Missile Launch with Space Key
gsShip.projectiles = [];
ship.missileCooldownTimer = 0; // reset cooldown for test
ship.directCommand = { primaryFire: false, fire: false, secondaryFire: true };
ship.update(0.016, gsShip);

const heavyProjs = gsShip.getProjectiles();
assert(heavyProjs.length === 1, 'Heavy ASM launched with Space key');
const heavyMissile = heavyProjs[0];
assert(heavyMissile.damage === 240, `Heavy ASM has high damage 240 (got ${heavyMissile.damage})`);
assert(heavyMissile.blastRadius === 12.0, `Heavy ASM has large blast radius 12.0 (got ${heavyMissile.blastRadius})`);
assert(ship.missileCooldownTimer >= 9.9, `Heavy ASM has 10s reload time (${ship.missileCooldownTimer.toFixed(1)}s)`);

// 5. Ctrl toggles back to Cruise Missile
ship.cycleSecondaryWeapon();
assert(ship.selectedMissileIndex === 4 && ship.selectedWeaponIndex === 4, 'Ctrl switched back to Cruise Missile (index 4)');

// 6. Ship 128mm Main Turrets Recoil & Heel
gsShip.projectiles = [];
ship.selectWeapon(0); // 128mm HE
ship.attackCooldownTimer = 0;
ship.directCommand = { primaryFire: true, fire: true, secondaryFire: false };
ship.update(0.016, gsShip);
assert(ship.barrelRecoil > 0.4, `Ship 128mm turrets recoil triggered (${ship.barrelRecoil.toFixed(2)})`);
assert(Math.abs(ship.hullRecoilRoll) > 0.02, `Ship hull heel/roll recoil applied (${ship.hullRecoilRoll.toFixed(3)})`);

// -------------------------------------------------------------
// SUMMARY
// -------------------------------------------------------------
console.log(`\n=== Verification Summary: ${passCount} Passed, ${failCount} Failed ===`);
if (failCount > 0) {
  process.exit(1);
} else {
  console.log('ALL TESTS PASSED SUCCESSFULLY!');
}
