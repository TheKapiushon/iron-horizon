const fs = require('fs');
const hp = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const eng = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));
const models = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));

console.log('=== F-35 MODEL ===');
console.log(JSON.stringify(models.models['f-35'], null, 2));

console.log('=== F-35 HARDPOINTS ===');
console.log(JSON.stringify(hp.models['f-35'], null, 2));

console.log('=== F-35 ENGINES ===');
console.log(JSON.stringify(eng.models['f-35'], null, 2));
