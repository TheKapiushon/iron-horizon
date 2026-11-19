import fs from 'fs';

const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8'));
const overridesData = JSON.parse(fs.readFileSync('data/model_overrides.json', 'utf8'));
const overrides = overridesData.overrides || {};

const brokenIds = [
  'm1a2_abrams',
  'm1128_stryker',
  'a-10',
  'arleigh_burke_destroyer',
  'avenger_shorad',
  't-90m',
  't-14_armata',
  'admiral_gorshkov_frigate',
  'slava_class_cruiser',
  'pantsir_s1'
];

for (const [id, m] of Object.entries(modelsCatalog.models)) {
  if (brokenIds.includes(id)) {
    m.status = 'BROKEN';
    m.isPlaceholder = true;
    m.proceduralFallback = true;
    m.error = '404 NOT FOUND: File missing from disk';
  } else {
    m.status = 'LOADED';
    m.isPlaceholder = false;
    m.proceduralFallback = false;
    m.error = null;

    if (overrides[id]) {
      m.rotation = overrides[id].rotation;
      m.forwardAxis = overrides[id].forwardAxis;
      m.upAxis = overrides[id].upAxis;
      m.mirror = overrides[id].mirror;
    }
  }
}

fs.writeFileSync('data/models.json', JSON.stringify(modelsCatalog, null, 2));
console.log('Updated data/models.json successfully.');
