/**
 * scripts/launcher_prep.js
 * Iron Horizon - Automated Build Pipeline, Test Runner & Launcher Orchestrator
 *
 * Supported flags:
 *   node scripts/launcher_prep.js                 -> Standard launch
 *   node scripts/launcher_prep.js clean           -> Wipe cache, dist, kill orphan listeners, clean launch
 *   node scripts/launcher_prep.js --clean         -> (alias for clean)
 *   node scripts/launcher_prep.js test            -> Run all headless automated test suites & exit
 *   node scripts/launcher_prep.js --headless      -> (alias for test)
 */

import fs from 'fs';
import path from 'path';
import net from 'net';
import http from 'http';
import { fileURLToPath } from 'url';
import { spawn, execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2).map(a => a.toLowerCase());
const isClean = args.includes('clean') || args.includes('--clean');
const isHeadlessTest = args.includes('test') || args.includes('--headless') || args.includes('headless');

async function main() {
  const startTime = Date.now();
  console.log('================================================================');
  console.log('          IRON HORIZON - UNIFIED LAUNCHER PIPELINE              ');
  console.log('================================================================\n');

  try {
    // MODE 1: Headless Automated Test Suites
    if (isHeadlessTest) {
      await runHeadlessTestSuites();
      return;
    }

    // MODE 2: Clean Launch / Standard Launch
    if (isClean) {
      console.log('[STEP 0/6] Clean Mode Requested: Purging caches, dist & orphan processes...');

      // 1. Kill orphan processes on game port (5173)
      await killPortListeners(5173);

      // 2. Wipe build and cache directories
      const pathsToClean = [
        path.join(ROOT, 'dist'),
        path.join(ROOT, 'node_modules', '.cache'),
        path.join(ROOT, 'node_modules', '.vite')
      ];
      for (const p of pathsToClean) {
        if (fs.existsSync(p)) {
          fs.rmSync(p, { recursive: true, force: true });
          console.log(`  Purged directory: ${path.relative(ROOT, p)}`);
        }
      }
      console.log('  [OK] Clean mode purge completed.\n');
    } else {
      // Normal launch: ensure port 5173 doesn't have a dead/stuck process
      await checkAndClearStalePort(5173);
    }

    // 1. Dependency freshness check
    console.log('[STEP 1/6] Checking Node dependencies...');
    const nodeModulesDir = path.join(ROOT, 'node_modules');
    const lockFile = path.join(ROOT, 'package-lock.json');
    const installStamp = path.join(ROOT, '.install_stamp');
    let needInstall = false;

    if (!fs.existsSync(nodeModulesDir)) {
      console.log('  node_modules missing. Triggering npm install...');
      needInstall = true;
    } else if (fs.existsSync(lockFile)) {
      if (!fs.existsSync(installStamp)) {
        needInstall = true;
      } else {
        const lockMtime = fs.statSync(lockFile).mtimeMs;
        const stampMtime = fs.statSync(installStamp).mtimeMs;
        if (lockMtime > stampMtime) {
          console.log('  package-lock.json updated. Triggering npm install...');
          needInstall = true;
        }
      }
    }

    if (needInstall) {
      execSync('npm install', { cwd: ROOT, stdio: 'inherit' });
      fs.writeFileSync(installStamp, new Date().toISOString());
      console.log('  [OK] Dependencies installed successfully.\n');
    } else {
      console.log('  [OK] Dependencies up to date.\n');
    }

    // 2. Data Validation & Sync
    console.log('[STEP 2/6] Validating Game Data (physics, units, weapons, maps)...');
    execSync('node scripts/validate_data.js', { cwd: ROOT, stdio: 'inherit' });
    console.log('  [OK] All data files verified and synchronized.\n');

    // 3. Terrain Height Grid Precompute Check
    console.log('[STEP 3/6] Checking Terrain Height Grid Cache...');
    const glbMapPath = path.join(ROOT, 'assets', 'map', 'new_map.glb');
    const heightGridPath = path.join(ROOT, 'data', 'desert_map_heights.json');
    let needsHeightBuild = false;

    if (!fs.existsSync(heightGridPath)) {
      needsHeightBuild = true;
    } else if (fs.existsSync(glbMapPath)) {
      const glbStat = fs.statSync(glbMapPath);
      const gridStat = fs.statSync(heightGridPath);
      if (glbStat.mtimeMs > gridStat.mtimeMs) {
        needsHeightBuild = true;
      }
    }

    if (needsHeightBuild) {
      console.log('  Height grid missing or outdated. Precomputing from GLB triangles...');
      execSync('node scripts/build_height_grid.js', { cwd: ROOT, stdio: 'inherit' });
      console.log('  [OK] Height grid rasterization complete.\n');
    } else {
      console.log('  [OK] Height grid cache up-to-date (256x256 rasterized).\n');
    }

    // 4. Optimized Model Check
    console.log('[STEP 4/6] Verifying 3D Assets & Draco Optimization...');
    const optimizedMapPath = path.join(ROOT, 'public', 'models', 'maps', 'desert_map.glb');
    const legacyMapPath = path.join(ROOT, 'public', 'models', 'desert_map.glb');
    if (!fs.existsSync(optimizedMapPath) && !fs.existsSync(legacyMapPath)) {
      console.log('  Notice: Optimized desert_map.glb not found, rebuilding theater maps...');
      execSync('node scripts/build_maps.js', { cwd: ROOT, stdio: 'inherit' });
    }
    console.log('  [OK] Theater GLB maps ready (6 Draco-compressed maps + Sinai Gulf).\n');

    // 5. Build Stamp Generation
    console.log('[STEP 5/6] Generating Build Stamp...');
    execSync('node scripts/generate_build_stamp.js', { cwd: ROOT, stdio: 'inherit' });
    console.log('  [OK] Build stamp generated and linked into UI.\n');

    // 6. Port Allocation & Dev Server Launch
    console.log('[STEP 6/6] Allocating Free TCP Port...');
    const port = await findFreePort(5173, 5190);
    console.log(`  [OK] Allocated port: ${port}`);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    const cacheBuster = Date.now();
    const gameUrl = `http://localhost:${port}/?t=${cacheBuster}`;

    console.log('\n================================================================');
    console.log(`  DEV SERVER STARTING ON PORT ${port}`);
    console.log(`  Target URL: ${gameUrl}`);
    console.log('  Polling localhost until HTTP 200 is responding before browser launch...');
    console.log('================================================================\n');

    // Launch Vite Dev Server
    const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    const viteProcess = spawn(process.execPath, [viteBin, '--port', port.toString(), '--strictPort'], {
      cwd: ROOT,
      stdio: 'inherit'
    });

    viteProcess.on('error', (err) => {
      console.error('[FATAL ERROR] Failed to start Vite process:', err);
      process.exit(1);
    });

    // Active readiness polling: Poll HTTP response from dev server before launching browser
    pollServerReady(port, 15000).then((ready) => {
      if (ready) {
        console.log(`\n  [SERVER READY] Dev server responded with HTTP 200 OK!`);
        console.log(`  Opening browser to: ${gameUrl}`);
        console.log(`  Press Ctrl+C in this terminal to stop the server.\n`);
        openBrowser(gameUrl);
      } else {
        console.warn(`\n  [WARNING] Server readiness poll timed out; please open manually: ${gameUrl}\n`);
      }
    });

    viteProcess.on('exit', (code) => {
      process.exit(code || 0);
    });

  } catch (err) {
    console.error('\n[BUILD/LAUNCH FAILED]');
    console.error(err.message || err);
    process.exit(1);
  }
}

/**
 * Run all automated test suites and display pass/fail summary
 */
async function runHeadlessTestSuites() {
  console.log('[MODE: HEADLESS AUTOMATED TEST SUITES]');
  console.log('Running test suites in order without launching browser or dev server...\n');

  const suites = [
    { name: '1. Stage 4 War Thunder Physics', script: 'scripts/test_stage4_physics.js' },
    { name: '2. Stage 5E Headless Balance Sim', script: 'scripts/balanceSimulator.js' },
    { name: '3. Stage 75 Weapon Mounting & Nozzle Calibration', script: 'scripts/test_weapon_mounting_and_nozzles.js' },
    { name: '4. Stage 82 Movement Controls & Tab Map Suite', script: 'scripts/test_controls_movement_and_tabmap.js' },
    { name: '5. Stage 84 Speed & Unit Believability Suite', script: 'scripts/test_speed_headless_60s.js' },
    { name: '6. Stage 85 Aircraft Attachment & Clean Gear Suite', script: 'scripts/test_attachment_validator.js' },
    { name: '7. Stage 87 Mach 2 Flight Feel & Physics Suite', script: 'scripts/test_flight_feel_and_physics.js' },
    { name: '8. Stage 88 Ship Waterline & Carrier Optimization Suite', script: 'scripts/test_carrier_deck_and_waterline.js' },
    { name: '9. Stage 89 Clean Chunked Map Pipeline & Single Map Delivery', script: 'scripts/test_clean_map_pipeline.js' },
    { name: '10. Stage 90 Natural Lighting & Physical Sky Pipeline', script: 'scripts/test_lighting_and_sky.js' },
    { name: '11. Stage 90 Carrier Real Model, Waterline & Tank Contact', script: 'scripts/test_carrier_waterline_tank_contact.js' },
    { name: '12. Stage 93 SAM Launchers & Vehicle Movement Suite', script: 'scripts/test_sam_launchers_and_movement.js' },
    { name: '13. Stage 94 Camera-Relative WASD & War Thunder Orbit Scheme', script: 'scripts/test_camera_relative_wasd.js' },
    { name: '14. Stage 95 Bombers 3000m Altitude, CCIP & Continuous Salvo Release', script: 'scripts/test_bomber_altitude_ccip.js' },
    { name: '15. Stage 96 Fighter Radar Lock & FLIR Targeting Suite', script: 'scripts/test_fighter_radar_flir.js' },
    { name: '16. Stage 97 Ship Tab Map & SAM Radar Lock Suite', script: 'scripts/test_ship_tabmap_sam.js' },
    { name: '17. Stage 98 Controls, Orbit Camera & Flight Physics Suite', script: 'scripts/test_controls_camera_flight.js' },
    { name: '18. Stage 99 Tab Target Map, Line-of-Sight & SAM Firing Suite', script: 'scripts/test_stage99_tab_map_and_sam_firing.js' },
    { name: '19. Stage 100 Aircraft FLIR (Tab) & Bomber CCIP Marker Suite', script: 'scripts/test_stage100_aircraft_flir_bomber_marker.js' },
    { name: '20. Stage 101 Carrier Grounding & Tank Penetration Suite', script: 'scripts/test_ship_grounding_and_tank_penetration.js' },
    { name: '21. Stage 102 F-5 & F-16 Orientation, Hardpoint & Engine Calibration', script: 'scripts/test_f5_f16_orientation_and_weapons.js' },
    { name: '22. Stage 103 Camera Tilt, A/D Signs, W+A/D & Gear Suite', script: 'scripts/test_stage103_camera_tilt_ad_w_gear.js' },
    { name: '23. Stage 104 Geometry Purge, Rigid Hulls & Ship Pitch Suite', script: 'scripts/test_stage104_geometry_cleanup_and_rigid_bodies.js' },
    { name: '24. Stage 105 Tab Fixes (FLIR Cursor, CEP Bombs, Map Zoom) Suite', script: 'scripts/test_stage105_tab_fixes.js' },
    { name: '25. Stage 106 Weapon Accuracy, Range, SAM Artillery & CCIP Suite', script: 'scripts/test_stage106_weapon_accuracy_range_sam.js' },
    { name: '26. Stage 107 Modal Dialog Layering & HUD Isolation Suite', script: 'scripts/test_modal_layering_and_backdrop.js' },
    { name: '27. Stage 108 FLIR Guided Bomb Pinpoint Accuracy Suite', script: 'scripts/test_stage108_flir_guided_bombs.js' },
    { name: '28. Stage 109 Fighter Max Altitude (1200m -> 4500m) Suite', script: 'scripts/test_stage109_fighter_altitude_4500.js' },
    { name: '29. Stage 110 FLIR Lock Guided Bomb Accuracy (structure/unit/point) Suite', script: 'scripts/test_gbu_flir_lock_accuracy.js' },
    { name: '30. Stage 111 Ship-Launched Cruise Missile Launch Profile Suite', script: 'scripts/test_cruise_launch_profile.js' }
  ];

  const results = [];
  let allPassed = true;

  for (const suite of suites) {
    console.log(`\n----------------------------------------------------------------`);
    console.log(`RUNNING: ${suite.name}`);
    console.log(`----------------------------------------------------------------`);
    const fullPath = path.join(ROOT, suite.script);
    try {
      execSync(`node --experimental-websocket "${fullPath}"`, { cwd: ROOT, stdio: 'inherit' });
      results.push({ name: suite.name, status: 'PASS' });
    } catch (err) {
      results.push({ name: suite.name, status: 'FAIL', error: err.message });
      allPassed = false;
    }
  }

  console.log('\n================================================================');
  console.log('         IRON HORIZON - AUTOMATED TEST SUITE SUMMARY            ');
  console.log('================================================================');
  for (const r of results) {
    const statusText = r.status === 'PASS' ? '\x1b[32m[ PASS ]\x1b[0m' : '\x1b[31m[ FAIL ]\x1b[0m';
    console.log(`  ${r.name.padEnd(44)} : ${statusText}`);
  }
  console.log('================================================================');

  if (allPassed) {
    console.log(`  \x1b[32mOVERALL RESULT: ALL ${suites.length} TEST SUITES PASSED (100% SUCCESS)\x1b[0m`);
    console.log('================================================================\n');
    process.exit(0);
  } else {
    console.error(`  \x1b[31mOVERALL RESULT: ONE OR MORE TEST SUITES FAILED\x1b[0m`);
    console.log('================================================================\n');
    process.exit(1);
  }
}

/**
 * Actively poll localhost HTTP port until server returns HTTP 200 OK
 */
function pollServerReady(port, timeoutMs = 15000) {
  const startTime = Date.now();
  return new Promise((resolve) => {
    function check() {
      if (Date.now() - startTime > timeoutMs) {
        return resolve(false);
      }
      const req = http.get(`http://localhost:${port}/`, (res) => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          resolve(true);
        } else {
          setTimeout(check, 150);
        }
      });
      req.on('error', () => {
        setTimeout(check, 150);
      });
      req.setTimeout(500, () => {
        req.destroy();
        setTimeout(check, 150);
      });
    }
    check();
  });
}

/**
 * Kill any orphan process listening on the specified port
 */
async function killPortListeners(port) {
  try {
    if (process.platform === 'win32') {
      const psCmd = `Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique`;
      const out = execSync(`powershell -NoProfile -Command "${psCmd}"`, { encoding: 'utf8' }).trim();
      if (out) {
        const pids = out.split(/\r?\n/).map(p => p.trim()).filter(Boolean);
        for (const pid of pids) {
          if (parseInt(pid) > 4) { // Don't kill system PID 4
            console.log(`  Terminating orphan process on port ${port} (PID: ${pid})...`);
            try {
              execSync(`taskkill /PID ${pid} /F /T`, { stdio: 'ignore' });
            } catch (e) {
              // Ignore already dead
            }
          }
        }
      }
    }
  } catch (e) {
    // Port clear or command not available
  }
}

/**
 * Check if port is in use and attempt clean clear
 */
async function checkAndClearStalePort(port) {
  const isUsed = await isPortInUse(port);
  if (isUsed) {
    console.log(`  Notice: Port ${port} currently has an active listener. Clearing stale process...`);
    await killPortListeners(port);
    await new Promise(r => setTimeout(r, 400));
  }
}

function isPortInUse(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(true));
    server.once('listening', () => {
      server.close(() => resolve(false));
    });
    server.listen(port, '127.0.0.1');
  });
}

function findFreePort(startPort, maxPort) {
  return new Promise((resolve, reject) => {
    function tryPort(p) {
      if (p > maxPort) {
        return reject(new Error(`No free ports found between ${startPort} and ${maxPort}`));
      }
      const server = net.createServer();
      server.unref();
      server.on('error', () => {
        tryPort(p + 1);
      });
      server.listen(p, '127.0.0.1', () => {
        server.close(() => {
          resolve(p);
        });
      });
    }
    tryPort(startPort);
  });
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) {
    console.log(`[INFO] Please open your browser to: ${url}`);
  }
}

main();
