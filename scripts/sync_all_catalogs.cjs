const fs = require('fs');
const hpCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const engCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));
const modelsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));
const unitsConfig = JSON.parse(fs.readFileSync('D:/IronHorizon/data/units.json', 'utf8'));

for (const [id, m] of Object.entries(modelsCatalog.models)) {
  if (hpCatalog.models[id]) {
    m.hardpoints = hpCatalog.models[id].hardpoints.map(h => ({
      id: h.id,
      name: h.name,
      type: h.type || (h.mountType === 'turret' ? 'gun' : (h.mountType === 'internal_bay' ? 'bay' : 'pylon')),
      pylonHeight: h.pylonHeight !== undefined ? h.pylonHeight : 0.12,
      offset: h.localPosition ? { x: h.localPosition.x, y: h.localPosition.y, z: h.localPosition.z } : (h.offset || { x: 0, y: 0, z: 0 }),
      rotation: h.localOrientation || h.rotation || [0, 0, 0]
    }));
  }

  if (engCatalog.models[id]) {
    const e = engCatalog.models[id];
    m.nozzleCount = e.nozzleCount;
    m.hasAfterburner = e.hasAfterburner;
    m.nozzles = (e.nozzles || []).map(nz => ({
      id: nz.id,
      name: nz.name,
      offset: [
        nz.position ? nz.position.x : (nz.offset ? nz.offset[0] : 0),
        nz.position ? nz.position.y : (nz.offset ? nz.offset[1] : 0),
        nz.position ? nz.position.z : (nz.offset ? nz.offset[2] : 0)
      ],
      radius: nz.radius || 0.45,
      diameter: (nz.radius || 0.45) * 2,
      shape: nz.shape || 'circular'
    }));
  }
}

// Also sync units.json hardpoints for key aircraft
for (const [id, u] of Object.entries(unitsConfig.units)) {
  if (hpCatalog.models[id]) {
    u.hardpoints = hpCatalog.models[id].hardpoints.map(h => ({
      id: h.id,
      name: h.name,
      type: h.type || (h.mountType === 'turret' ? 'gun' : (h.mountType === 'internal_bay' ? 'bay' : 'pylon')),
      pylonHeight: h.pylonHeight !== undefined ? h.pylonHeight : 0.12,
      offset: h.localPosition ? { x: h.localPosition.x, y: h.localPosition.y, z: h.localPosition.z } : (h.offset || { x: 0, y: 0, z: 0 }),
      rotation: h.localOrientation || h.rotation || [0, 0, 0]
    }));
  }
}

fs.writeFileSync('D:/IronHorizon/data/models.json', JSON.stringify(modelsCatalog, null, 2));
fs.writeFileSync('D:/IronHorizon/data/units.json', JSON.stringify(unitsConfig, null, 2));
console.log('Synced data/models.json and data/units.json with hardpoints & engines.');
