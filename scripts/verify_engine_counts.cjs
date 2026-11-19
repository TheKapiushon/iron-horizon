const fs = require('fs');
const eng = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));

const required = [
  { id: 'f-35', count: 1, ab: true },
  { id: 'f-22', count: 2, ab: true },
  { id: 'f-15', count: 2, ab: true },
  { id: 'f-18', count: 2, ab: true },
  { id: 'f-16', count: 1, ab: true },
  { id: 'f-4', count: 2, ab: true },
  { id: 'f-5', count: 2, ab: true },
  { id: 'a-10', count: 2, ab: false },
  { id: 'su-35', count: 2, ab: true },
  { id: 'su-57', count: 2, ab: true },
  { id: 'mig-29', count: 2, ab: true },
  { id: 'b2', count: 4, ab: false },
  { id: 'b-52', count: 8, ab: false },
  { id: 'b1', count: 4, ab: true },
  { id: 'tu-95', count: 4, ab: false },
  { id: 'tu-160', count: 4, ab: true }
];

let failed = false;
required.forEach(r => {
  const e = eng.models[r.id];
  if (!e) {
    console.log('FAIL: Missing ' + r.id);
    failed = true;
  } else {
    const okCount = (e.nozzleCount === r.count && e.nozzles.length === r.count);
    const okAb = (e.hasAfterburner === r.ab);
    console.log(r.id + ': count=' + e.nozzleCount + ' (expected ' + r.count + ', ok=' + okCount + '), hasAB=' + e.hasAfterburner + ' (expected ' + r.ab + ', ok=' + okAb + ')');
    if (!okCount || !okAb) failed = true;
  }
});

if (failed) {
  console.log('SOME ENGINE CHECKS FAILED');
  process.exit(1);
} else {
  console.log('ALL ENGINE CHECKS PASSED');
}
