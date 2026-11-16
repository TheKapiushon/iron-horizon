import fs from 'fs';

const currentCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8'));
const realDimensions = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf-8')).models;
const browserAudit = JSON.parse(fs.readFileSync('scripts/browser_audit_results.json', 'utf-8'));

// Tank gun-forward lengths (meters)
const tankGunForwardLengths = {
  'chieftain_mk-5': 10.8,
  'is-7_heavy_tank': 11.17,
  't29_heavy_tank': 11.57,
  'leopard_2a7v': 10.97,
  'russian_tank_kv-122_prototype': 9.8,
  'russian_tank_kv-1s': 6.75,
  'russian_tank_kv1_up-_armored': 6.75
};

const updatedModels = {};

for (const [id, m] of Object.entries(currentCatalog.models)) {
  const real = realDimensions[id];
  const audit = browserAudit[id];

  if (!real) {
    updatedModels[id] = m;
    continue;
  }

  if (m.isPlaceholder || !audit || audit.status === 'MISSING_SOURCE') {
    // Missing model keeping procedural placeholder visual
    updatedModels[id] = {
      ...m,
      scale: 1.0,
      targetLength: real.length,
      realDimensions: { length: real.length, width: real.width, height: real.height },
      modelDimensions: { dx: real.width, dy: real.height, dz: real.length },
      groundOffset: (m.category === 'ship') ? 0 : 0.08,
      waterlineOffset: (m.category === 'ship') ? 0.45 : 0
    };
    continue;
  }

  // Determine correct scale and rotation
  let scale = audit.recommendedScale;
  let rotation = audit.recommendedRotation;
  let pivot = audit.recommendedPivot;
  let groundOffset = audit.recommendedGroundOffset;
  let waterlineOffset = m.waterlineOffset || 0;

  // Handle tanks where longest 3D axis is hull+gun barrel
  if (tankGunForwardLengths[id]) {
    const gunLen = tankGunForwardLengths[id];
    // raw longest axis in tank is Z or X
    const rawLongest = Math.max(audit.rawSize.x, audit.rawSize.y, audit.rawSize.z);
    scale = Number((gunLen / rawLongest).toFixed(6));
  }

  // Category specific adjustments
  const cat = (m.category || '').toLowerCase();
  const isShip = (cat === 'ship' || cat === 'carrier' || cat === 'cruiser' || cat === 'destroyer' || cat === 'frigate' || cat === 'corvette');
  const isBomber = (cat === 'bomber');
  const isFighter = (cat === 'fighter');
  const isTank = (cat === 'tank');
  const isSam = (cat === 'sam');

  if (isShip) {
    // Realistic ship draft waterline offset
    waterlineOffset = Number((real.height * 0.18).toFixed(2));
    groundOffset = 0;
  } else if (isTank || isSam) {
    // Ground offset for land vehicles so tracks sit on Y=0
    groundOffset = 0.08;
  } else if (isFighter || isBomber) {
    // Landing gear ground offset
    groundOffset = 0.15;
  }

  // Calculate final measured model dimensions in world units (meters)
  const measuredL = audit.measured ? audit.measured.length : real.length;
  const measuredW = audit.measured ? audit.measured.width : real.width;
  const measuredH = audit.measured ? audit.measured.height : real.height;

  updatedModels[id] = {
    ...m,
    scale: scale,
    rotation: rotation,
    pivot: pivot,
    groundOffset: groundOffset,
    waterlineOffset: waterlineOffset,
    targetLength: real.length,
    realDimensions: {
      length: real.length,
      width: real.width,
      height: real.height
    },
    modelDimensions: {
      dx: measuredW,
      dy: measuredH,
      dz: measuredL
    }
  };
}

currentCatalog.models = updatedModels;
currentCatalog.metadata.calibratedWithRealDimensions = true;
currentCatalog.metadata.calibratedAt = new Date().toISOString();
currentCatalog.metadata.metersPerUnit = 1.0;

fs.writeFileSync('data/models.json', JSON.stringify(currentCatalog, null, 2));
console.log('✓ Successfully generated data/models.json with true real-world scaling and orientation.');
