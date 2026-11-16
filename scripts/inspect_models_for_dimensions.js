import fs from 'fs';

const catalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8'));
const models = catalog.models;

const out = [];
for (const [id, m] of Object.entries(models)) {
  out.push({
    id,
    name: m.name,
    country: m.country,
    category: m.category,
    targetLength: m.targetLength,
    scale: m.scale,
    rotation: m.rotation,
    pivot: m.pivot,
    modelDims: m.modelDimensions,
    realDims: m.realDimensions
  });
}

fs.writeFileSync('scripts/models_summary.json', JSON.stringify(out, null, 2));
console.log(`Audited ${out.length} models to scripts/models_summary.json`);
