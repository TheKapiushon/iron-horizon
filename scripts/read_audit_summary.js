import fs from 'fs';

const results = JSON.parse(fs.readFileSync('scripts/browser_audit_results.json', 'utf-8'));

let pass = 0;
let flagged = 0;
let missing = 0;

console.log('ID'.padEnd(25), 'STATUS'.padEnd(16), 'MEASURED (L/W/H)'.padEnd(22), 'REAL (L/W/H)'.padEnd(22), '2nd ERR%', 'SCALE'.padEnd(12), 'ROTATION');
console.log('-'.repeat(120));

for (const [id, r] of Object.entries(results)) {
  if (r.status === 'PASS') pass++;
  else if (r.status === 'FLAGGED_SECOND_DIM') flagged++;
  else missing++;

  const measStr = r.measured ? `${r.measured.length}/${r.measured.width}/${r.measured.height}` : 'N/A';
  const realStr = r.real ? `${r.real.length}/${r.real.width}/${r.real.height}` : 'N/A';
  const secErr = r.errorsPct ? `${r.errorsPct.secondDimension}%` : 'N/A';
  const scaleStr = r.recommendedScale ? String(r.recommendedScale) : 'N/A';
  const rotStr = r.recommendedRotation ? JSON.stringify(r.recommendedRotation.map(v => Number((v * 180 / Math.PI).toFixed(0)))) : 'N/A';

  console.log(
    id.padEnd(25),
    r.status.padEnd(16),
    measStr.padEnd(22),
    realStr.padEnd(22),
    secErr.padEnd(9),
    scaleStr.padEnd(12),
    rotStr
  );
}

console.log('\nAudit Summary:', { pass, flagged, missing, total: Object.keys(results).length });
