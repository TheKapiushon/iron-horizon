import fs from 'fs';

const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8'));

for (const [id, u] of Object.entries(unitsData.units)) {
  if (u.hardpoints && Array.isArray(u.hardpoints)) {
    // Add aliases
    const existingIds = new Set(u.hardpoints.map(h => h.id));
    const toAdd = [];

    for (const h of u.hardpoints) {
      if (h.id === 'gun_main' && !existingIds.has('hp_main_gun')) {
        toAdd.push({ ...h, id: 'hp_main_gun' });
      }
      if (h.id === 'coax_mg' && !existingIds.has('hp_coax_mg')) {
        toAdd.push({ ...h, id: 'hp_coax_mg' });
      }
      if (h.id === 'turret_main_01' && !existingIds.has('hp_turret_fwd')) {
        toAdd.push({ ...h, id: 'hp_turret_fwd' });
      }
      if (h.id === 'turret_main_02' && !existingIds.has('hp_turret_aft')) {
        toAdd.push({ ...h, id: 'hp_turret_aft' });
      }
      if (h.id === 'turret_aa_01' && !existingIds.has('hp_aa_mid')) {
        toAdd.push({ ...h, id: 'hp_aa_mid' });
      }
      // Reverse aliases
      if (h.id === 'hp_main_gun' && !existingIds.has('gun_main')) {
        toAdd.push({ ...h, id: 'gun_main' });
      }
      if (h.id === 'hp_coax_mg' && !existingIds.has('coax_mg')) {
        toAdd.push({ ...h, id: 'coax_mg' });
      }
      if (h.id === 'hp_turret_fwd' && !existingIds.has('turret_main_01')) {
        toAdd.push({ ...h, id: 'turret_main_01' });
      }
      if (h.id === 'hp_turret_aft' && !existingIds.has('turret_main_02')) {
        toAdd.push({ ...h, id: 'turret_main_02' });
      }
      if (h.id === 'hp_aa_mid' && !existingIds.has('turret_aa_01')) {
        toAdd.push({ ...h, id: 'turret_aa_01' });
      }
    }

    // Ships specific fallback
    if (id.includes('carrier') || id.includes('cruiser') || id.includes('destroyer') || id.includes('frigate') || id.includes('corvette') || id === 'makin-island') {
      if (!existingIds.has('hp_turret_fwd')) {
        toAdd.push({ id: 'hp_turret_fwd', name: 'Main Battery Forward Turret', type: 'turret', pylonHeight: 0.12, offset: { x: 0, y: 12.0, z: 45.0 }, rotation: [0, 0, 0] });
      }
      if (!existingIds.has('hp_turret_aft')) {
        toAdd.push({ id: 'hp_turret_aft', name: 'Main Battery Aft Turret', type: 'turret', pylonHeight: 0.12, offset: { x: 0, y: 12.0, z: -45.0 }, rotation: [0, Math.PI, 0] });
      }
      if (!existingIds.has('hp_aa_mid')) {
        toAdd.push({ id: 'hp_aa_mid', name: '40mm AA Gun Battery', type: 'turret', pylonHeight: 0.12, offset: { x: 0, y: 14.0, z: 0 }, rotation: [0, 0, 0] });
      }
    }

    u.hardpoints.push(...toAdd);
  }
}

fs.writeFileSync('data/units.json', JSON.stringify(unitsData, null, 2));
console.log('Fixed hardpoint aliases.');
