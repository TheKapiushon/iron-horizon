import fs from 'fs';

const raw = JSON.parse(fs.readFileSync('data/models.json', 'utf-8'));
const models = raw.models;

console.log('ID'.padEnd(25), 'CATEGORY'.padEnd(10), 'TARGET_LEN'.padEnd(12), 'SCALE'.padEnd(12), 'REAL DIMENSIONS');
console.log('-'.repeat(85));
for (const [id, m] of Object.entries(models)) {
  console.log(
    id.padEnd(25),
    (m.category || '').padEnd(10),
    String(m.targetLength).padEnd(12),
    String(typeof m.scale === 'number' ? m.scale.toFixed(4) : m.scale).padEnd(12),
    JSON.stringify(m.realDimensions || {})
  );
}
