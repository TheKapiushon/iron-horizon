import fs from 'fs';

const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8'));

// s-400
if (unitsData.units['s-400']) {
  unitsData.units['s-400'].hardpoints.push({
    id: 'hp_sam_tubes',
    name: '5P85TE2 4-Tube Transporter Erector Launcher',
    type: 'launcher',
    pylonHeight: 0.12,
    offset: { x: 0, y: 3.2, z: -3.8 },
    rotation: [-0.65, 0, 0]
  });
}

// tu-160
if (unitsData.units['tu-160']) {
  unitsData.units['tu-160'].hardpoints.push({
    id: 'hp_bay_mid',
    name: 'Internal Rotary Launcher Bay',
    type: 'bay',
    pylonHeight: 0.12,
    offset: { x: 0, y: -0.4, z: 0 },
    rotation: [0, 0, 0]
  });
}

// su-57
if (unitsData.units['su-57']) {
  unitsData.units['su-57'].hardpoints.push(
    {
      id: 'hp_wing_l_in',
      name: 'Left Inboard Pylon (Station 3)',
      type: 'pylon',
      pylonHeight: 0.12,
      offset: { x: -2.8, y: -0.25, z: 0.2 },
      rotation: [0, 0, 0]
    },
    {
      id: 'hp_wing_r_in',
      name: 'Right Inboard Pylon (Station 4)',
      type: 'pylon',
      pylonHeight: 0.12,
      offset: { x: 2.8, y: -0.25, z: 0.2 },
      rotation: [0, 0, 0]
    },
    {
      id: 'hp_fuselage_c',
      name: 'Tandem Internal Weapon Bays',
      type: 'bay',
      pylonHeight: 0.12,
      offset: { x: 0, y: -0.35, z: 0 },
      rotation: [0, 0, 0]
    }
  );
}

fs.writeFileSync('data/units.json', JSON.stringify(unitsData, null, 2));
console.log('Fixed final unit hardpoints.');
