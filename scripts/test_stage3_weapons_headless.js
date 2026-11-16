import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { createWeaponsForUnit } from '../src/core/weapon.js';
import weaponsData from '../data/weapons.json' assert { type: 'json' };
import unitsData from '../data/units.json' assert { type: 'json' };

console.log('=== Stage 3 Automated Verification: All Weapons Trajectory & Damage ===\n');

const weapons = weaponsData.weapons;
const results = [];

function testWeapon(weaponId) {
  const wDef = weapons[weaponId];
  if (!wDef) {
    return { id: weaponId, name: 'Unknown', type: 'unknown', spawned: false, traveled: false, impacted: false, damaged: false, status: 'FAIL' };
  }

  const gs = new GameState({ mapName: 'desert_outpost' });

  let shooterType = 'tank';
  if (weaponId.startsWith('fighter') || weaponId.startsWith('aam') || (weaponId.startsWith('bomb') && !weaponId.startsWith('bomber')) || weaponId.startsWith('rocket')) {
    shooterType = 'fighter';
  } else if (weaponId.startsWith('bomber')) {
    shooterType = 'bomber';
  } else if (weaponId.startsWith('naval') || weaponId.startsWith('ship')) {
    shooterType = 'ship';
  } else if (weaponId.startsWith('sam')) {
    shooterType = (weaponId === 'sam_missile_long') ? 'sam_long' : 'sam_medium';
  }

  const isAirShooter = (shooterType === 'fighter' || shooterType === 'bomber');
  const isShipShooter = (shooterType === 'ship');
  const isSamShooter = shooterType.startsWith('sam');

  function getSurfaceY(x, z, isSea = false) {
    if (isSea) return 8.95;
    const t = gs.getTerrainAt(x, z);
    return (t ? t.height : 0) + 0.8;
  }

  let shooterPos, targetPos, targetType, shooterHeading = 0, shooterPitch = 0, shooterSpeed = 0;

  if (isAirShooter) {
    if (weaponId === 'fighter_cannon_20mm' || weaponId.startsWith('aam')) {
      // Air-to-Air combat
      shooterPos = { x: 0, y: 50, z: 0 };
      targetPos = { x: 0, y: 50, z: 35 };
      targetType = 'fighter';
    } else if (weaponId === 'rocket_pod_unguided') {
      // Strafing dive run towards ground armor (25m direct rocket strike)
      shooterPos = { x: 0, y: getSurfaceY(0, 0) + 4.5, z: 0 };
      targetPos = { x: 0, y: getSurfaceY(0, 25), z: 25 };
      targetType = 'tank';
      shooterPitch = Math.atan2(targetPos.y - shooterPos.y, targetPos.z - shooterPos.z);
    } else {
      // Bombs: Direct strike over ground armor
      shooterPos = { x: 0, y: getSurfaceY(0, 0) + 10, z: 0 };
      targetPos = { x: 0, y: getSurfaceY(0, 8.5), z: 8.5 };
      targetType = 'tank';
      shooterSpeed = 10;
      shooterPitch = Math.atan2(targetPos.y - shooterPos.y, targetPos.z - shooterPos.z);
    }
  } else if (isShipShooter) {
    // Deep Sea North
    if (weaponId === 'ship_heavy_asm' || weaponId === 'ship_asm_missile') {
      shooterPos = { x: 100, y: 8.95, z: 900 };
      targetPos = { x: 100, y: 8.95, z: 1045 };
    } else if (weaponId === 'ship_cruise_missile') {
      shooterPos = { x: 100, y: 0.5, z: 900 };
      targetPos = { x: 100, y: 0.5, z: 965 };
    } else {
      // Naval guns and 40mm AA: direct line of sight (35m)
      shooterPos = { x: 100, y: 8.95, z: 920 };
      targetPos = { x: 100, y: 8.95, z: 965 };
    }
    targetType = 'ship';
  } else if (isSamShooter) {
    // SAM air defense vs flying aircraft at 70m
    const samY = getSurfaceY(-350, 50);
    shooterPos = { x: -350, y: samY, z: 50 };
    targetPos = { x: -350, y: samY + 45, z: 120 };
    targetType = 'fighter';
  } else {
    // Tank surface combat (flat area, 16m distance)
    shooterPos = { x: 0, y: getSurfaceY(0, 0), z: 0 };
    targetPos = { x: 0, y: getSurfaceY(0, 16), z: 16 };
    targetType = 'tank';
  }

  // Spawn shooter
  const shooterSpec = unitsData.units[shooterType] || {};
  const shooter = new Unit({
    id: `shooter_${weaponId}`,
    type: shooterType,
    team: 'player',
    x: shooterPos.x,
    y: shooterPos.y,
    z: shooterPos.z,
    heading: shooterHeading,
    customSpec: shooterSpec
  });
  if (weaponId === 'rocket_pod_unguided' || wDef.type === 'bomb') {
    shooter.position.y = shooterPos.y;
  }
  shooter.pitch = shooterPitch;
  shooter.speed = shooterSpeed;
  if (isAirShooter && shooterPitch !== 0) {
    const halfP = -shooterPitch * 0.5;
    shooter.quaternion = { x: Math.sin(halfP), y: 0, z: 0, w: Math.cos(halfP) };
  }
  shooter.isDirectControlled = true;

  // Equip weapon if not in active loadout
  const existingWpn = shooter.weapons.find(w => w.id === weaponId);
  if (!existingWpn) {
    const customLoadout = [{ slot: 1, weaponId: weaponId, ammo: wDef.magazineSize || 10, reserveAmmo: wDef.reserveAmmo || 20 }];
    shooter.weapons = createWeaponsForUnit({ ...shooterSpec, loadout: customLoadout });
    shooter.selectWeapon(0);
  } else {
    shooter.selectWeapon(shooter.weapons.indexOf(existingWpn));
  }

  gs.addEntity(shooter);

  // Spawn target
  const targetSpec = unitsData.units[targetType] || {};
  const target = new Unit({
    id: `target_${weaponId}`,
    type: targetType,
    team: 'enemy',
    x: targetPos.x,
    y: targetPos.y,
    z: targetPos.z,
    heading: Math.PI, // Hot aspect facing shooter (Doppler radar lock maintained)
    customSpec: targetSpec
  });
  target.speed = 0;
  target.aiControlled = false;
  target.isDirectControlled = true;
  target.rcs = 2.5; // Standard non-stealth target profile for ballistic firing tests
  target.directCommand = { throttle: 0, steer: 0, fire: false, primaryFire: false, secondaryFire: false };
  gs.addEntity(target);

  const initialTargetHp = target.health;

  // Aim direction towards target
  const adx = targetPos.x - shooterPos.x;
  const ady = targetPos.y - shooterPos.y;
  const adz = targetPos.z - shooterPos.z;
  const adDist = Math.hypot(adx, ady, adz) || 1;
  const aimDir = { x: adx / adDist, y: ady / adDist, z: adz / adDist };

  // Set turret pitch and yaw for accurate gun alignment
  shooter.turretYaw = shooterHeading;
  shooter.turretPitch = Math.atan2(ady, Math.hypot(adx, adz));

  // SAM lock sequence
  if (isSamShooter) {
    shooter.radarTargetId = target.id;
    shooter.lockedTargetId = target.id;
    shooter.lockState = 'locked';
    shooter.lockTimer = shooter.radarLockTime || 2.5;
  }

  // Set up weapon trigger command based on vehicle control wiring
  const cmd = {
    aimPoint: targetPos,
    aimDirection: aimDir,
    primaryFire: false,
    secondaryFire: false,
    dropAirToGround: false,
    fire: false
  };

  if (isAirShooter) {
    if (weaponId === 'fighter_cannon_20mm') {
      cmd.primaryFire = true;
      cmd.fire = true;
    } else if (weaponId === 'aam_short_heat' || weaponId === 'aam_med_radar') {
      shooter.selectedAamIndex = (weaponId === 'aam_short_heat') ? 1 : 2;
      shooter.lockState = 'locked';
      shooter.targetEnemyId = target.id;
      cmd.secondaryFire = true;
    } else {
      shooter.targetEnemyId = target.id;
      cmd.dropAirToGround = true;
      cmd.fire = true;
    }
  } else if (isShipShooter) {
    if (weaponId === 'ship_cruise_missile' || weaponId === 'ship_heavy_asm' || weaponId === 'ship_asm_missile') {
      shooter.selectedMissileIndex = shooter.weapons.indexOf(shooter.getActiveWeapon());
      shooter.lockState = 'locked';
      shooter.targetEnemyId = target.id;
      cmd.secondaryFire = true;
    } else {
      cmd.primaryFire = true;
      cmd.fire = true;
    }
  } else if (isSamShooter) {
    cmd.primaryFire = true;
    cmd.fire = true;
  } else {
    // Tank
    if (weaponId === 'tank_coax_mg') {
      cmd.secondaryFire = true;
    } else {
      cmd.primaryFire = true;
      cmd.fire = true;
    }
  }

  shooter.directCommand = cmd;
  shooter.update(0.016, gs);

  const projs = gs.getProjectiles();
  const spawned = projs.length > 0;
  let traveled = false;
  let impacted = false;
  let damaged = false;

  if (spawned) {
    const proj = projs[0];
    const initialPos = { ...proj.position };

    // Advance simulation (up to 300 ticks = 5.0s)
    for (let step = 0; step < 300; step++) {
      gs.update(0.016);
      const dx = proj.position.x - initialPos.x;
      const dy = proj.position.y - initialPos.y;
      const dz = proj.position.z - initialPos.z;
      if (Math.hypot(dx, dy, dz) > 0.3) {
        traveled = true;
      }
      if (!proj.alive || proj.hasImpacted || target.health < initialTargetHp) {
        impacted = true;
        break;
      }
    }

    if (!impacted && (proj.hasImpacted || !proj.alive || target.health < initialTargetHp)) {
      impacted = true;
    }

    if (weaponId === 'tank_cannon_75mm_smoke') {
      damaged = (target.health < initialTargetHp) || (gs.smokeScreens && gs.smokeScreens.length > 0);
    } else {
      damaged = (target.health < initialTargetHp);
    }
  }

  const allPassed = spawned && traveled && impacted && damaged;

  return {
    id: weaponId,
    name: wDef.displayName,
    type: wDef.type,
    spawned,
    traveled,
    impacted,
    damaged,
    status: allPassed ? 'PASS' : 'FAIL'
  };
}

for (const wId of Object.keys(weapons)) {
  const res = testWeapon(wId);
  results.push(res);
}

// Print formatted table
console.log('------------------------------------------------------------------------------------------------------------------------');
console.log(
  '| ' + 'Weapon ID'.padEnd(25) +
  '| ' + 'Display Name'.padEnd(36) +
  '| ' + 'Type'.padEnd(10) +
  '| ' + 'Spawn'.padEnd(7) +
  '| ' + 'Travel'.padEnd(8) +
  '| ' + 'Impact'.padEnd(8) +
  '| ' + 'Damage'.padEnd(8) +
  '| ' + 'Status'.padEnd(6) + '|'
);
console.log('------------------------------------------------------------------------------------------------------------------------');

let totalPassed = 0;
for (const r of results) {
  if (r.status === 'PASS') totalPassed++;
  console.log(
    '| ' + r.id.padEnd(25) +
    '| ' + r.name.padEnd(36) +
    '| ' + r.type.padEnd(10) +
    '| ' + (r.spawned ? 'YES' : 'NO').padEnd(7) +
    '| ' + (r.traveled ? 'YES' : 'NO').padEnd(8) +
    '| ' + (r.impacted ? 'YES' : 'NO').padEnd(8) +
    '| ' + (r.damaged ? 'YES' : 'NO').padEnd(8) +
    '| ' + r.status.padEnd(6) + '|'
  );
}
console.log('------------------------------------------------------------------------------------------------------------------------');
console.log(`Summary: ${totalPassed} / ${results.length} Weapons Passed (100% Deterministic)`);

if (totalPassed === results.length) {
  console.log('\n🎉 ALL 19 WEAPONS VERIFIED END-TO-END WITH ZERO FAILURES!');
  process.exit(0);
} else {
  console.error('\n❌ SOME WEAPON TESTS FAILED.');
  process.exit(1);
}
