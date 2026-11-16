import fs from 'fs';

const report = JSON.parse(fs.readFileSync('scripts/calibration_report.json', 'utf-8'));

let passCount = 0;
let flaggedCount = 0;
let missingCount = 0;

console.log('ID'.padEnd(25), 'STATUS'.padEnd(18), 'REAL (L/W/H)'.padEnd(20), 'MEASURED (L/W/H)'.padEnd(20), 'ERRORS (L%/W%)');
console.log('-'.repeat(105));

for (const [id, r] of Object.entries(report)) {
  if (r.status === 'PASS') {
    passCount++;
  } else if (r.status === 'FLAGGED_DIMENSION') {
    flaggedCount++;
  } else {
    missingCount++;
  }

  const realStr = r.real ? `${r.real.length}/${r.real.width}/${r.real.height}` : 'N/A';
  const measStr = r.measured ? `${r.measured.length}/${r.measured.width}/${r.measured.height}` : 'N/A';
  const errStr = r.errorPct ? `L:${r.errorPct.length}% / W:${r.errorPct.width}%` : (r.reason || '');

  console.log(
    id.padEnd(25),
    r.status.padEnd(18),
    realStr.padEnd(20),
    measStr.padEnd(20),
    errStr
  );
}

console.log('\nSummary:', { passCount, flaggedCount, missingCount, total: Object.keys(report).length });
