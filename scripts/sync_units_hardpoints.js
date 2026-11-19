import fs from 'fs';

const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8'));
const baseTankHps = unitsData.units.tank.hardpoints;
const baseShipHps = unitsData.units.ship.hardpoints;
const baseSamMedHps = unitsData.units.sam_medium.hardpoints;
const baseSamLongHps = unitsData.units.sam_long.hardpoints;

for (const [id, u] of Object.entries(unitsData.units)) {
  if (id === 'patriot') {
    // Add hp_sam_box alias to patriot hardpoints
    if (!u.hardpoints.some(h => h.id === 'hp_sam_box')) {
      u.hardpoints.push({
        id: 'hp_sam_box',
        name: 'M901 Launching Station Canisters',
        type: 'launcher',
        pylonHeight: 0.12,
        offset: { x: 0, y: 3.06, z: -2.5 },
        rotation: [-0.65, 0, 0]
      });
    }
  }

  // Tanks without hardpoints
  if (id.includes('tank') || id === 'chieftain_mk-5' || id === 'leopard_2a7v' || id.startsWith('russian_tank_')) {
    if (!u.hardpoints || u.hardpoints.length === 0) {
      u.hardpoints = JSON.parse(JSON.stringify(baseTankHps));
    }
  }

  // Ships without hardpoints
  if (id.includes('frigate') || id.includes('destroyer') || id.includes('cruiser') || id.includes('carrier') || id.includes('corvette') || id === 'makin-island') {
    if (!u.hardpoints || u.hardpoints.length === 0) {
      u.hardpoints = JSON.parse(JSON.stringify(baseShipHps));
    }
  }
}

fs.writeFileSync('data/units.json', JSON.stringify(unitsData, null, 2));
console.log('Fixed units.json hardpoints.');
