import fs from 'fs';

const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;
const enginesCatalog = JSON.parse(fs.readFileSync('data/engines.json', 'utf8')).models || {};
const hardpointsCatalog = JSON.parse(fs.readFileSync('data/hardpoints.json', 'utf8')).models || {};

const results = [];

for (const [id, m] of Object.entries(modelsCatalog)) {
  const eng = enginesCatalog[id] || {};
  const hp = hardpointsCatalog[id] || {};

  const nozzles = eng.nozzles || [];
  const hardpoints = hp.hardpoints || [];

  let nozzleAvgZ = null;
  if (nozzles.length > 0) {
    const sumZ = nozzles.reduce((acc, n) => acc + (n.position ? n.position[2] : (n.offset ? (Array.isArray(n.offset) ? n.offset[2] : n.offset.z) : 0)), 0);
    nozzleAvgZ = sumZ / nozzles.length;
  }

  let hpAvgZ = null;
  if (hardpoints.length > 0) {
    const sumZ = hardpoints.reduce((acc, h) => acc + (h.position ? h.position[2] : (h.offset ? (Array.isArray(h.offset) ? h.offset[2] : h.offset.z) : 0)), 0);
    hpAvgZ = sumZ / hardpoints.length;
  }

  results.push({
    id,
    force: m.force,
    category: m.category,
    rotation: m.rotation,
    nozzleAvgZ: nozzleAvgZ !== null ? Number(nozzleAvgZ.toFixed(2)) : null,
    hpAvgZ: hpAvgZ !== null ? Number(hpAvgZ.toFixed(2)) : null,
    isProcedural: !!m.proceduralFallback
  });
}

console.log(JSON.stringify(results, null, 2));
