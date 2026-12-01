/**
 * Headless Aircraft QA validator (afterburners & weapons).
 * Usage: node scripts/aircraft_qa_validator.mjs [--json]
 *
 * Reads the real data/*.json catalogs from disk, runs the shared validator that
 * src/render/modelLab.js also uses for the ?lab=1 Aircraft QA panel, prints the
 * per-aircraft report and exits non-zero when any check fails.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { validateAllAircraft, formatReport } from '../src/render/aircraftQA.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const load = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', `${name}.json`), 'utf8'));

const catalogs = {
  models: load('models').models,
  units: load('units').units,
  hardpoints: load('hardpoints').models,
  engines: load('engines').models,
  weapons: load('weapons').weapons,
  weaponDimensions: load('weapon_dimensions')
};

const results = validateAllAircraft(catalogs);
const report = formatReport(results);

if (process.argv.includes('--json')) {
  const out = path.join(ROOT, 'scripts', 'aircraft_qa_report.json');
  fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  console.error(`Wrote ${out}`);
}

const manual = results.filter((r) => !r.pass).map((r) => r.id);
console.log(report);
console.log('-'.repeat(78));
console.log(manual.length === 0
  ? 'Overall: ALL PASS — every aircraft is mounted and flames correctly.'
  : `Overall: ${manual.length} aircraft need manual placement: ${manual.join(', ')}`);

process.exit(manual.length === 0 ? 0 : 1);
