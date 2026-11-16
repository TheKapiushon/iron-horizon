import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };
import weaponsConfig from '../data/weapons.json' assert { type: 'json' };

const vehicleTypes = ['fighter', 'tank', 'ship', 'sam_long', 'sam_medium', 'bomber'];

console.log('=== REPRODUCING WEAPON FIRING ISSUES (Direct Control & Headless) ===\n');

for (const vType of vehicleTypes) {
  console.log(`\n--- Testing Vehicle: ${vType} ---`);
  const spec = unitsConfig.units[vType];
  if (!spec) continue;

  const gs = new GameState();
  const unit = new Unit({ id: `test_${vType}`, type: vType, team: 'player', x: 0, y: 10, z: 0 });
  unit.isDirectControlled = true;
  gs.addEntity(unit);

  const weapons = unit.weapons || [];
  console.log(`Unit has ${weapons.length} weapons loaded:`);
  weapons.forEach((w, i) => {
    console.log(`  [${i}] ${w.id} (${w.displayName}): mag=${w.currentAmmo}/${w.magazineSize}, res=${w.reserveAmmo}, rate=${w.fireRate}, reload=${w.reloadTime}`);
  });

  // Test primary fire held for 180 frames (3 seconds)
  for (let wIdx = 0; wIdx < Math.min(weapons.length, 4); wIdx++) {
    unit.selectWeapon(wIdx);
    const activeW = unit.getActiveWeapon();
    const initAmmo = activeW.currentAmmo;
    const initRes = activeW.reserveAmmo;
    let firedCount = 0;

    // Simulate 300 frames (5.0 seconds) of fire held
    for (let f = 0; f < 300; f++) {
      const projsBefore = gs.getProjectiles().length;
      unit.directCommand = {
        fire: true,
        primaryFire: true,
        secondaryFire: true,
        aimDirection: { x: 0, y: 0, z: 1 }
      };
      unit.update(0.016, gs);
      const projsAfter = gs.getProjectiles().length;
      if (projsAfter > projsBefore) {
        firedCount += (projsAfter - projsBefore);
      }
    }

    console.log(`  -> Weapon [${wIdx}] ${activeW.id}: Initial=${initAmmo}/${initRes}, Fired=${firedCount}, EndAmmo=${activeW.currentAmmo}/${activeW.reserveAmmo}, State=${activeW.state}, cycleTimer=${activeW.cycleTimer?.toFixed(2)}, reloadTimer=${activeW.reloadTimer?.toFixed(2)}, attackCooldown=${unit.attackCooldownTimer?.toFixed(2)}`);
  }
}
