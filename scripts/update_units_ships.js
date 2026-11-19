import fs from 'fs';

const unitsPath = 'data/units.json';
const unitsData = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));
const realDims = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf8')).models;
const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;

const shipKeys = [
  'ship',
  'arleigh_burke_destroyer',
  'admiral_gorshkov_frigate',
  'slava_class_cruiser',
  'brandenburg_class_frigate',
  'makin-island',
  'roose-type-054a_class_frigate',
  'sovremenny-class_destroyer',
  'kirov-class_cruiser',
  'steregushchiy_class_corvette',
  'uss_nimitz_cvn-68_aircraft_carrier',
  'charles_de_gaulle_aircraft_carrier'
];

for (const key of shipKeys) {
  const u = unitsData.units[key];
  if (!u) continue;

  const real = realDims[key] || (modelsCatalog[key] && modelsCatalog[key].realDimensions) || {};
  const len = real.length || 155.0;
  const wid = real.width || 20.0;
  const hgt = real.height || 40.0;

  u.length = len;
  u.width = wid;
  u.height = hgt;
  u.draftRatio = 0.20;
  u.waterlineOffset = 0.0;
  u.selectionRadius = Number((len * 0.55).toFixed(1));

  // If cameraConfig exists, adjust chase distances to encompass full ship length
  if (u.cameraConfig) {
    u.cameraConfig.chaseDistance = Number((len * 1.05).toFixed(1));
    u.cameraConfig.chaseHeight = Number((hgt * 0.75).toFixed(1));
    u.cameraConfig.minDistance = Number((len * 0.55).toFixed(1));
    u.cameraConfig.maxDistance = Number((len * 2.2).toFixed(1));
  }

  // Model scale calibration
  if (key === 'ship') {
    // ship maps to arleigh burke / brandenburg
    u.modelId = 'arleigh_burke_destroyer';
    u.modelScale = 1.0;
  }
}

fs.writeFileSync(unitsPath, JSON.stringify(unitsData, null, 2), 'utf8');
console.log('Successfully updated all ship definitions in data/units.json!');
