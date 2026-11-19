import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

console.log('=== Iron Horizon Data Integrity Validator ===');

let hasErrors = false;

function validateJsonFile(relPath) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`[ERROR] Missing required file: ${relPath}`);
    hasErrors = true;
    return null;
  }
  try {
    const raw = fs.readFileSync(fullPath, 'utf8');
    const data = JSON.parse(raw);
    console.log(`[OK] Valid JSON: ${relPath} (${(raw.length / 1024).toFixed(1)} KB)`);
    return data;
  } catch (err) {
    console.error(`[ERROR] Invalid JSON syntax in ${relPath}: ${err.message}`);
    hasErrors = true;
    return null;
  }
}

// 1. Validate JSON syntax
const unitsData = validateJsonFile('data/units.json');
const weaponsData = validateJsonFile('data/weapons.json');
const mapsData = validateJsonFile('data/maps.json');
const aiData = validateJsonFile('data/ai_personalities.json');
const heightsData = validateJsonFile('data/desert_map_heights.json');

// 2. Validate Cross-References: weapons in loadouts
if (unitsData && weaponsData) {
  const availableWeapons = new Set(Object.keys(weaponsData.weapons || {}));
  for (const [unitId, unitSpec] of Object.entries(unitsData.units || {})) {
    if (unitSpec.loadout && Array.isArray(unitSpec.loadout)) {
      for (const item of unitSpec.loadout) {
        if (!availableWeapons.has(item.weaponId)) {
          console.error(`[ERROR] Unit '${unitId}' references missing weaponId: '${item.weaponId}' in loadout`);
          hasErrors = true;
        }
      }
    }
  }
  console.log(`[OK] All unit loadout weapons verified against weapons.json (${availableWeapons.size} weapons defined)`);
}

// 3. Validate Hardpoints: hardpointIds in loadout match hardpoint definitions
if (unitsData) {
  const hpCatalog = fs.existsSync('data/hardpoints.json') ? (JSON.parse(fs.readFileSync('data/hardpoints.json', 'utf8')).models || {}) : {};
  for (const [unitId, unitSpec] of Object.entries(unitsData.units || {})) {
    if (unitSpec.loadout) {
      const baseTypeSpec = unitsData.units[unitSpec.type] || {};
      const hpList = [
        ...(unitSpec.hardpoints || []),
        ...(baseTypeSpec.hardpoints || []),
        ...(hpCatalog[unitId]?.hardpoints || []),
        ...(hpCatalog[unitSpec.type]?.hardpoints || [])
      ];
      const definedHps = new Set(hpList.map(h => h.id));
      for (const item of unitSpec.loadout) {
        if (item.hardpointIds) {
          for (const hpId of item.hardpointIds) {
            if (!definedHps.has(hpId)) {
              console.error(`[ERROR] Unit '${unitId}' weapon '${item.weaponId}' references undefined hardpoint: '${hpId}'`);
              hasErrors = true;
            }
          }
        }
      }
    }
  }
  console.log('[OK] All hardpoint references verified');
}

// 4. Validate Maps config: GLB assets exist
if (mapsData) {
  for (const mapItem of mapsData.maps || []) {
    if (mapItem.type === 'glb' && mapItem.glbPath) {
      const localPublicPath = path.join(root, 'public', mapItem.glbPath.replace(/^\//, ''));
      if (!fs.existsSync(localPublicPath)) {
        console.error(`[ERROR] Map '${mapItem.id}' references missing GLB at: ${localPublicPath}`);
        hasErrors = true;
      } else {
        const sz = (fs.statSync(localPublicPath).size / (1024 * 1024)).toFixed(2);
        console.log(`[OK] Map '${mapItem.id}' GLB asset verified: ${mapItem.glbPath} (${sz} MB)`);
      }
    }
  }
}

// 5. Sync to public/data if valid
if (!hasErrors) {
  const publicDataDir = path.join(root, 'public', 'data');
  if (!fs.existsSync(publicDataDir)) {
    fs.mkdirSync(publicDataDir, { recursive: true });
  }
  const syncFiles = ['units.json', 'weapons.json', 'maps.json', 'ai_personalities.json'];
  for (const f of syncFiles) {
    const srcF = path.join(root, 'data', f);
    const dstF = path.join(publicDataDir, f);
    if (fs.existsSync(srcF)) {
      fs.copyFileSync(srcF, dstF);
    }
  }
  console.log('[OK] Successfully synchronized data/ -> public/data/');
}

if (hasErrors) {
  console.error('\nFAILED: Data integrity validation failed.');
  process.exit(1);
} else {
  console.log('\nPASSED: All data files, schemas, and references are valid.');
  process.exit(0);
}
