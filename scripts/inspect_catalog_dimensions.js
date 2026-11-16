import fs from 'fs';

const catalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8')).models;
const realDims = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf-8')).models;

const rows = [];
for (const [id, m] of Object.entries(catalog)) {
  const r = realDims[id] || {};
  rows.push({
    id,
    category: m.category || '',
    modelDims: m.modelDimensions || null,
    currentScale: m.scale,
    targetLength: m.targetLength,
    currentRotation: m.rotation || [0, 0, 0],
    currentPivot: m.pivot || [0, 0, 0],
    groundOffset: m.groundOffset,
    waterlineOffset: m.waterlineOffset,
    realLength: r.length,
    realWidth: r.width,
    realHeight: r.height,
    longestAxis: r.longestAxis
  });
}

fs.writeFileSync('scripts/catalog_dimensions_dump.json', JSON.stringify(rows, null, 2));
console.log(`Saved catalog dimensions dump for ${rows.length} models.`);
