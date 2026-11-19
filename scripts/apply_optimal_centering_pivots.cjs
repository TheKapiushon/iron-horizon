const fs = require('fs');
const pivotsAnalysis = JSON.parse(fs.readFileSync('D:/IronHorizon/scripts/raw_pivots_analysis.json', 'utf8'));
const modelsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));
const unitsConfig = JSON.parse(fs.readFileSync('D:/IronHorizon/data/units.json', 'utf8'));

let updated = 0;

for (const [id, data] of Object.entries(pivotsAnalysis)) {
  if (!data.optimalPivot || !modelsCatalog.models[id]) continue;
  const m = modelsCatalog.models[id];
  const opt = data.optimalPivot;

  // Round to 3 decimal places
  const newPivot = [
    Math.round(opt[0] * 1000) / 1000,
    Math.round(opt[1] * 1000) / 1000,
    Math.round(opt[2] * 1000) / 1000
  ];

  m.pivot = newPivot;
  if (unitsConfig.units[id]) {
    unitsConfig.units[id].modelOffset = newPivot;
  }
  updated++;
}

fs.writeFileSync('D:/IronHorizon/data/models.json', JSON.stringify(modelsCatalog, null, 2));
fs.writeFileSync('D:/IronHorizon/data/units.json', JSON.stringify(unitsConfig, null, 2));
console.log(`Applied optimal centering pivots to ${updated} models in models.json and units.json.`);
