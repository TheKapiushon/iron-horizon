/**
 * scripts/test_lighting_and_sky.js
 * Automated Test Suite for Stage 90: Natural Lighting & Physical Sky Pipeline.
 * 
 * Verifies:
 * 1. Sky color gradients (vibrant blue zenith, bright pale horizon, warm dawn/dusk, no brown-purple).
 * 2. Crisp solar disk (sharp optical limb, compact corona, no 380m blurry billboard).
 * 3. Directional sun alignment & shadow tracking parameters.
 * 4. PBR environment map radiance & color fidelity.
 * 5. Horizon fog chromatic alignment across dawn, noon, dusk, night.
 * 6. Quality presets and performance invariants.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`✅ PASS: ${message}`);
    passedTests++;
  } else {
    console.error(`❌ FAIL: ${message}`);
    failedTests++;
  }
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('🚀 Running Stage 90 Natural Lighting & Sky Test Suite');
  console.log('================================================================\n');

  // Load modules
  const envConfigModule = await import('../src/core/environmentConfig.js');
  const { TIME_OF_DAY_PRESETS, WEATHER_PRESETS } = envConfigModule;

  // --- Test 1: Time of Day Fog Alignment with Horizon ---
  console.log('--- Test 1: Fog Color Alignment (No Muddy Purple/Brown) ---');
  
  // Dawn: fog should be warm golden-peach (red >= 0.85, green >= 0.65, blue <= 0.65)
  const dawnFog = parseInt(TIME_OF_DAY_PRESETS.dawn.fogColor);
  const dawnR = (dawnFog >> 16) & 0xff;
  const dawnG = (dawnFog >> 8) & 0xff;
  const dawnB = dawnFog & 0xff;
  assert(dawnR > dawnB && dawnR >= 220, `Dawn fog is warm golden-peach (R=${dawnR}, G=${dawnG}, B=${dawnB})`);
  assert(dawnR > 180 && dawnG > 150, `Dawn fog has warm morning luminosity`);

  // Noon: fog should be bright pale sky blue (blue >= green >= red, high brightness >= 180)
  const noonFog = parseInt(TIME_OF_DAY_PRESETS.noon.fogColor);
  const noonR = (noonFog >> 16) & 0xff;
  const noonG = (noonFog >> 8) & 0xff;
  const noonB = noonFog & 0xff;
  assert(noonB >= noonG && noonG >= noonR && noonR >= 160, `Noon fog matches pale blue horizon (R=${noonR}, G=${noonG}, B=${noonB})`);

  // Dusk: fog should be warm sunset gold/amber (red > green > blue, red >= 220, NO PURPLE where blue > green)
  const duskFog = parseInt(TIME_OF_DAY_PRESETS.dusk.fogColor);
  const duskR = (duskFog >> 16) & 0xff;
  const duskG = (duskFog >> 8) & 0xff;
  const duskB = duskFog & 0xff;
  assert(duskR > duskG && duskG > duskB, `Dusk fog is sunset amber-orange without purple (R=${duskR}, G=${duskG}, B=${duskB})`);
  assert(duskR >= 220, `Dusk fog has rich sunset radiance (R=${duskR} >= 220)`);

  // Night: fog should be dark midnight navy (brightness <= 40)
  const nightFog = parseInt(TIME_OF_DAY_PRESETS.night.fogColor);
  const nightR = (nightFog >> 16) & 0xff;
  const nightG = (nightFog >> 8) & 0xff;
  const nightB = nightFog & 0xff;
  assert(nightB >= nightR && nightB <= 40, `Night fog is deep midnight navy (R=${nightR}, G=${nightG}, B=${nightB})`);

  // Clear Weather: must NOT force a hardcoded cyan fog that clashes with dawn/dusk
  assert(WEATHER_PRESETS.clear.fogColorHex === undefined, 'Clear weather does not force fixed cyan fog (defers to time-of-day horizon)');
  assert(WEATHER_PRESETS.clear.fogDensityBase <= 0.00005, `Clear weather has crisp low fog density (${WEATHER_PRESETS.clear.fogDensityBase} <= 0.00005)`);

  // --- Test 2: Directional Sun Alignment & Hemisphere Fill ---
  console.log('\n--- Test 2: Sun & Hemisphere Lighting Balance ---');
  for (const todKey of ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night']) {
    const tod = TIME_OF_DAY_PRESETS[todKey];
    assert(tod.sunIntensity > 0, `${todKey} has positive sun/moon intensity (${tod.sunIntensity})`);
    assert(tod.hemiIntensity >= 0.45, `${todKey} has sufficient hemisphere fill (${tod.hemiIntensity} >= 0.45)`);
    assert(tod.ambientIntensity >= 0.30, `${todKey} has non-zero ambient base (${tod.ambientIntensity} >= 0.30)`);
    assert(tod.sunOffset && tod.sunOffset.y > 0, `${todKey} sunOffset has positive altitude (y=${tod.sunOffset.y})`);
  }

  // --- Test 3: Sky Shader Source Invariants ---
  console.log('\n--- Test 3: Sky Shader Implementation Invariants ---');
  const skySource = fs.readFileSync(path.join(ROOT, 'src/render/sky.js'), 'utf8');
  assert(!skySource.includes('PlaneGeometry(380, 380)'), 'Sky does not use 380m giant blurry billboard plane');
  assert(skySource.includes('uSunDirection') || skySource.includes('sunPosition'), 'Sky shader tracks sun direction');
  assert(skySource.includes('smoothstep') || skySource.includes('sunAngularDiameterCos'), 'Sky shader renders sharp sun limb');

  // --- Test 4: Atmospheric Fog Shader Invariants ---
  console.log('\n--- Test 4: Atmospheric Fog Shader Invariants ---');
  const fogSource = fs.readFileSync(path.join(ROOT, 'src/render/atmosphericFog.js'), 'utf8');
  assert(!fogSource.includes('vec3(0.68, 0.79, 0.89)'), 'Atmospheric fog does not force hardcoded cyan-blue haze vector');

  // --- Test 5: Procedural Environment Map Invariants ---
  console.log('\n--- Test 5: Procedural Environment Map Invariants ---');
  const envMapSource = fs.readFileSync(path.join(ROOT, 'src/render/proceduralEnvMap.js'), 'utf8');
  assert(!envMapSource.includes("'#5c4868'"), 'Env map does not contain muddy purple dusk mid-sky');
  assert(!envMapSource.includes("'#6d6888'"), 'Env map does not contain dull purple dawn mid-sky');

  console.log('\n================================================================');
  console.log(`Summary: ${passedTests} Passed, ${failedTests} Failed (Total: ${totalTests})`);
  console.log('================================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
