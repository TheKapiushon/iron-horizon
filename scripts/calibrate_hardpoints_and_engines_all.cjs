const fs = require('fs');
const report = JSON.parse(fs.readFileSync('D:/IronHorizon/scripts/all_vehicles_geometry_report.json', 'utf8'));
const hardpointsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const enginesCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));
const modelsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));

console.log('Total models in catalog:', Object.keys(modelsCatalog.models).length);

// We need to calibrate hardpoints and nozzles so:
// 1. Every weapon touches a pylon or is <= 0.1m from fuselage
// 2. Symmetric stations are mirrored across X=0 (X_r = -X_l, Y_r = Y_l, Z_r = Z_l)
// 3. Flame anchors on nozzle nodes (nozzles at physical exhaust exit)
// 4. Nothing floats > 1m outside airframe bounding box
// 5. Engine counts confirm real aircraft spec

console.log('Script loaded.');
