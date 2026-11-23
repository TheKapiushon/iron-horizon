import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9322;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.id && this.pending.has(data.id)) {
          const { resolve, reject } = this.pending.get(data.id);
          this.pending.delete(data.id);
          if (data.error) reject(data.error);
          else resolve(data.result);
        }
      } catch (e) {}
    };
    if (this.ws.readyState !== 1) {
      await new Promise((resolve, reject) => {
        this.ws.onopen = resolve;
        this.ws.onerror = reject;
      });
    }
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    });
    if (res && res.exceptionDetails) {
      console.error('CDP Evaluate Exception:', res.exceptionDetails);
    }
    return res && res.result ? res.result.value : null;
  }
  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const chromeProcess = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/?lab=1`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const tabs = await resp.json();
      const tab = tabs.find(t => t.webSocketDebuggerUrl && (t.title?.includes('Iron Horizon') || t.url?.includes('5173')));
      if (tab) {
        const c = new CDPClient(tab.webSocketDebuggerUrl);
        await c.connect();
        client = c;
        break;
      }
    } catch (_) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Failed to connect to Chrome');
  }

  console.log('Connected to Chrome. Computing surface-snapped hardpoints and nozzle exit planes...');

  const calibration = await client.evaluate(`
    (async () => {
      for (let i = 0; i < 50; i++) {
        if (window.__ironHorizon && window.__ironHorizon.THREE && window.__ironHorizon.modelLoader) break;
        await new Promise(r => setTimeout(r, 200));
      }
      const ih = window.__ironHorizon;
      const loader = ih.modelLoader;
      const THREE = ih.THREE;

      // 5 Reference aircraft (DO NOT MODIFY DATA, USE AS REFERENCE TEMPLATES)
      const refAircraft = ['f-35', 'f-22', 'f-18', 'f-15', 'b1'];

      // Target aircraft to fix
      const targetAircraft = [
        'f-5', 'f-16', 'f-4', 'su-27', 'su-35', 'su-57', 'mig-29', 'mig-23', 'mig-21',
        'b-52', 'b2', 'tu-95', 'tu-160', 'tu-22', 'a-10'
      ];

      // Helper function to find surface Y by casting ray upwards
      function raycastSurfaceY(raycaster, meshes, innerTransform, scale, xMeters, zMeters, defaultY = 0) {
        // Cast upwards from below
        const originLocal = new THREE.Vector3(xMeters / scale, -50, zMeters / scale);
        const dirLocal = new THREE.Vector3(0, 1, 0);

        innerTransform.updateMatrixWorld(true);
        const originWorld = originLocal.clone().applyMatrix4(innerTransform.matrixWorld);
        const dirWorld = dirLocal.clone().transformDirection(innerTransform.matrixWorld);

        raycaster.set(originWorld, dirWorld);
        const hits = raycaster.intersectObjects(meshes, true);

        if (hits.length > 0) {
          const invM = new THREE.Matrix4().copy(innerTransform.matrixWorld).invert();
          const hitLocal = hits[0].point.clone().applyMatrix4(invM);
          return Number((hitLocal.y * scale).toFixed(3));
        }

        // If direct raycast missed, test a small grid search around X and Z
        for (let dx = -0.3; dx <= 0.3; dx += 0.15) {
          for (let dz = -0.5; dz <= 0.5; dz += 0.25) {
            if (dx === 0 && dz === 0) continue;
            const searchOriginLocal = new THREE.Vector3((xMeters + dx) / scale, -50, (zMeters + dz) / scale);
            const searchOriginWorld = searchOriginLocal.clone().applyMatrix4(innerTransform.matrixWorld);
            raycaster.set(searchOriginWorld, dirWorld);
            const searchHits = raycaster.intersectObjects(meshes, true);
            if (searchHits.length > 0) {
              const invM = new THREE.Matrix4().copy(innerTransform.matrixWorld).invert();
              const hitLocal = searchHits[0].point.clone().applyMatrix4(invM);
              return Number((hitLocal.y * scale).toFixed(3));
            }
          }
        }

        return defaultY;
      }

      // Helper function to find wing bounds at given span fraction
      function findWingChordBounds(meshes, innerTransform, scale, xMeters) {
        let minZ = Infinity;
        let maxZ = -Infinity;
        const invM = new THREE.Matrix4().copy(innerTransform.matrixWorld).invert();

        // Sample along Z from -25 to +25 in 0.2m increments
        const raycaster = new THREE.Raycaster();
        const dirWorld = new THREE.Vector3(0, 1, 0).transformDirection(innerTransform.matrixWorld);

        for (let z = -25; z <= 25; z += 0.2) {
          const originLocal = new THREE.Vector3(xMeters / scale, -50, z / scale);
          const originWorld = originLocal.clone().applyMatrix4(innerTransform.matrixWorld);
          raycaster.set(originWorld, dirWorld);
          const hits = raycaster.intersectObjects(meshes, true);
          if (hits.length > 0) {
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
          }
        }

        if (minZ === Infinity) return null;
        return { minZ, maxZ, chord: maxZ - minZ };
      }

      // Helper function to find nozzle center from rear vertices
      function findRearNozzleCenter(meshVisual, scale, xTargetMeters, searchRadiusMeters = 0.8) {
        let sumX = 0, sumY = 0, sumZ = 0, count = 0;
        let minZ = Infinity;

        // First pass: find minZ around xTargetMeters
        meshVisual.traverse(child => {
          if (child.isMesh && child.geometry) {
            const posAttr = child.geometry.attributes.position;
            const tempV = new THREE.Vector3();
            for (let i = 0; i < posAttr.count; i++) {
              tempV.fromBufferAttribute(posAttr, i);
              child.localToWorld(tempV); // To world, then to inner space
              // But child is inside meshVisual, so applying child.matrixWorld gives world coordinates
              // Let's sample in meshVisual space
            }
          }
        });
      }

      const results = {};

      for (const id of targetAircraft) {
        const template = await loader.loadModel(id);
        if (!template) {
          results[id] = { error: 'Failed to load template' };
          continue;
        }

        const instance = loader.createInstance(id, 'player');
        const config = instance.userData.config || {};
        const scale = config.scale || 1.0;
        const innerTransform = instance.getObjectByName('innerModelTransform');
        const meshVisual = instance.getObjectByName('meshVisual');

        // Collect all meshes
        const meshes = [];
        meshVisual.traverse(c => {
          if (c.isMesh) meshes.push(c);
        });

        // Compute model overall bounding box in scaled model space (in meters)
        const meshBox = new THREE.Box3();
        meshVisual.traverse(child => {
          if (child.isMesh && child.geometry) {
            child.geometry.computeBoundingBox();
            const childBox = child.geometry.boundingBox.clone();
            child.updateWorldMatrix(true, false);
            const m = new THREE.Matrix4().copy(innerTransform.matrixWorld).invert().multiply(child.matrixWorld);
            childBox.applyMatrix4(m);
            meshBox.union(childBox);
          }
        });

        const spanMeters = (meshBox.max.x - meshBox.min.x) * scale;
        const lengthMeters = (meshBox.max.z - meshBox.min.z) * scale;
        const heightMeters = (meshBox.max.y - meshBox.min.y) * scale;
        const semiSpan = spanMeters * 0.5;
        const rearZ = meshBox.min.z * scale;
        const noseZ = meshBox.max.z * scale;
        const bellyY = meshBox.min.y * scale;
        const topY = meshBox.max.y * scale;

        const raycaster = new THREE.Raycaster();

        // Target hardpoints array
        const newHardpoints = [];

        // Distinguish Fighter vs Bomber
        const isBomber = id === 'b-52' || id === 'b2' || id === 'tu-95' || id === 'tu-160' || id === 'tu-22';
        const isStealth = id === 'b2' || id === 'su-57';

        if (isBomber) {
          // Internal bomb bays along centerline
          const fwdZ = noseZ - lengthMeters * 0.35;
          const midZ = (noseZ + rearZ) * 0.5;
          const aftZ = rearZ + lengthMeters * 0.35;

          const fwdY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, 0, fwdZ, bellyY);
          const midY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, 0, midZ, bellyY);
          const aftY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, 0, aftZ, bellyY);

          newHardpoints.push(
            {
              id: 'hp_bay_fwd',
              name: 'Forward Internal Bomb Bay',
              type: 'bay',
              mountType: 'internal_bay',
              pylonHeight: 0,
              side: 'center',
              spanFraction: 0,
              chordFraction: 0.35,
              localPosition: { x: 0, y: fwdY, z: Number(fwdZ.toFixed(2)) },
              localOrientation: [0, 0, 0],
              allowedCategories: ['bomb_heavy', 'bomb_medium', 'cruise_missile'],
              maxWeight: 5000
            },
            {
              id: 'hp_bay_mid',
              name: 'Main Internal Bomb Bay',
              type: 'bay',
              mountType: 'internal_bay',
              pylonHeight: 0,
              side: 'center',
              spanFraction: 0,
              chordFraction: 0.50,
              localPosition: { x: 0, y: midY, z: Number(midZ.toFixed(2)) },
              localOrientation: [0, 0, 0],
              allowedCategories: ['bomb_heavy', 'bomb_medium', 'cruise_missile'],
              maxWeight: 8000
            },
            {
              id: 'hp_bay_aft',
              name: 'Aft Internal Bomb Bay',
              type: 'bay',
              mountType: 'internal_bay',
              pylonHeight: 0,
              side: 'center',
              spanFraction: 0,
              chordFraction: 0.65,
              localPosition: { x: 0, y: aftY, z: Number(aftZ.toFixed(2)) },
              localOrientation: [0, 0, 0],
              allowedCategories: ['bomb_heavy', 'bomb_medium', 'cruise_missile'],
              maxWeight: 5000
            }
          );

          // For B-52: Add underwing heavy pylons (between fuselage and inner engines)
          if (id === 'b-52') {
            const pylonSpanFrac = 0.22; // Inboard heavy pylon at 22% span
            const pylonX = Number((semiSpan * pylonSpanFrac).toFixed(2));
            const wingChord = findWingChordBounds(meshes, innerTransform, scale, -pylonX);
            const pylonZ = wingChord ? Number((wingChord.minZ + wingChord.chord * 0.45).toFixed(2)) : Number((midZ + 1.0).toFixed(2));
            const pylonY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, -pylonX, pylonZ, bellyY + 1.2);

            newHardpoints.push(
              {
                id: 'hp_wing_l_in',
                name: 'Left Inboard Heavy Pylon (HSAB)',
                type: 'pylon',
                mountType: 'external_pylon',
                pylonHeight: 0.22,
                side: 'left',
                spanFraction: pylonSpanFrac,
                chordFraction: 0.45,
                localPosition: { x: -pylonX, y: pylonY, z: pylonZ },
                localOrientation: [0, 0, 0],
                allowedCategories: ['bomb_heavy', 'bomb_medium', 'cruise_missile'],
                maxWeight: 6000
              },
              {
                id: 'hp_wing_r_in',
                name: 'Right Inboard Heavy Pylon (HSAB)',
                type: 'pylon',
                mountType: 'external_pylon',
                pylonHeight: 0.22,
                side: 'right',
                spanFraction: pylonSpanFrac,
                chordFraction: 0.45,
                localPosition: { x: pylonX, y: pylonY, z: pylonZ },
                localOrientation: [0, 0, 0],
                allowedCategories: ['bomb_heavy', 'bomb_medium', 'cruise_missile'],
                maxWeight: 6000
              }
            );
          }
        } else {
          // Fighter Hardpoint Layout (following Reference F-15 / F-18 / F-35 stations)
          // 1. Internal Cannon
          const gunZ = Number((noseZ - lengthMeters * 0.25).toFixed(2));
          const gunX = Number((id.includes('su-') || id.includes('mig-') || id === 'f-15' || id === 'f-4' ? 0.95 : -0.85).toFixed(2));
          const gunY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, gunX, gunZ, bellyY + heightMeters * 0.6);

          newHardpoints.push({
            id: 'hp_internal_gun',
            name: 'Internal Cannon',
            type: 'gun',
            mountType: 'turret',
            side: gunX > 0 ? 'right' : 'left',
            spanFraction: Number((Math.abs(gunX) / semiSpan).toFixed(3)),
            chordFraction: 0.25,
            localPosition: { x: gunX, y: gunY, z: gunZ },
            localOrientation: [0, 0, 0],
            allowedCategories: ['cannon'],
            maxWeight: 250
          });

          // 2. Outboard Wingtip Rails (at 92% - 95% semi-span)
          const tipFrac = (id === 'mig-21' || id === 'mig-23') ? 0.88 : 0.93;
          let tipX = Number((semiSpan * tipFrac).toFixed(2));
          let tipChord = findWingChordBounds(meshes, innerTransform, scale, -tipX);
          if (!tipChord) {
            // Step inward until wing mesh hit
            for (let f = tipFrac - 0.04; f >= 0.70; f -= 0.04) {
              tipX = Number((semiSpan * f).toFixed(2));
              tipChord = findWingChordBounds(meshes, innerTransform, scale, -tipX);
              if (tipChord) break;
            }
          }
          const tipZ = tipChord ? Number((tipChord.minZ + tipChord.chord * 0.40).toFixed(2)) : Number((rearZ + lengthMeters * 0.40).toFixed(2));
          const tipY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, -tipX, tipZ, bellyY + heightMeters * 0.45);

          newHardpoints.push(
            {
              id: 'hp_wing_l_out',
              name: 'Station 1: Left Wing Outboard',
              type: 'pylon',
              mountType: 'external_pylon',
              pylonHeight: 0.06,
              side: 'left',
              spanFraction: Number((tipX / semiSpan).toFixed(3)),
              chordFraction: 0.40,
              localPosition: { x: -tipX, y: tipY, z: tipZ },
              localOrientation: [0, 0, 0],
              allowedCategories: ['aam_short'],
              maxWeight: 200
            },
            {
              id: 'hp_wing_r_out',
              name: 'Station End: Right Wing Outboard',
              type: 'pylon',
              mountType: 'external_pylon',
              pylonHeight: 0.06,
              side: 'right',
              spanFraction: Number((tipX / semiSpan).toFixed(3)),
              chordFraction: 0.40,
              localPosition: { x: tipX, y: tipY, z: tipZ },
              localOrientation: [0, 0, 0],
              allowedCategories: ['aam_short'],
              maxWeight: 200
            }
          );

          // 3. Inboard Wing Pylons (at 42% - 48% semi-span)
          const inFrac = 0.45;
          const inX = Number((semiSpan * inFrac).toFixed(2));
          const inChord = findWingChordBounds(meshes, innerTransform, scale, -inX);
          const inZ = inChord ? Number((inChord.minZ + inChord.chord * 0.48).toFixed(2)) : Number((rearZ + lengthMeters * 0.48).toFixed(2));
          const inY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, -inX, inZ, bellyY + heightMeters * 0.42);

          newHardpoints.push(
            {
              id: 'hp_wing_l_in',
              name: 'Station Inboard: Left Wing',
              type: 'pylon',
              mountType: 'external_pylon',
              pylonHeight: 0.12,
              side: 'left',
              spanFraction: inFrac,
              chordFraction: 0.48,
              localPosition: { x: -inX, y: inY, z: inZ },
              localOrientation: [0, 0, 0],
              allowedCategories: ['aam_medium', 'bomb_medium', 'rocket_pod'],
              maxWeight: 1000
            },
            {
              id: 'hp_wing_r_in',
              name: 'Station Inboard: Right Wing',
              type: 'pylon',
              mountType: 'external_pylon',
              pylonHeight: 0.12,
              side: 'right',
              spanFraction: inFrac,
              chordFraction: 0.48,
              localPosition: { x: inX, y: inY, z: inZ },
              localOrientation: [0, 0, 0],
              allowedCategories: ['aam_medium', 'bomb_medium', 'rocket_pod'],
              maxWeight: 1000
            }
          );

          // 4. Centerline Fuselage Station
          const cZ = Number(((noseZ + rearZ) * 0.5 + 0.3).toFixed(2));
          const cY = raycastSurfaceY(raycaster, meshes, innerTransform, scale, 0, cZ, bellyY);

          newHardpoints.push({
            id: 'hp_fuselage_c',
            name: isStealth ? 'Internal Center Weapons Bay' : 'Station Centerline Pylon',
            type: isStealth ? 'bay' : 'pylon',
            mountType: isStealth ? 'internal_bay' : 'external_pylon',
            pylonHeight: isStealth ? 0 : 0.18,
            side: 'center',
            spanFraction: 0,
            chordFraction: 0.50,
            localPosition: { x: 0, y: cY, z: cZ },
            localOrientation: [0, 0, 0],
            allowedCategories: ['bomb_heavy', 'bomb_medium', 'aam_medium'],
            maxWeight: 1500
          });
        }

        // =====================================================================
        // ENGINE NOZZLE CALIBRATION
        // =====================================================================
        let nozzleCount = 1;
        let hasAfterburner = true;
        let shape = 'circular';

        if (id === 'f-16' || id === 'mig-23' || id === 'mig-21') {
          nozzleCount = 1;
          hasAfterburner = true;
        } else if (id === 'f-5' || id === 'f-4' || id === 'su-27' || id === 'su-35' || id === 'su-57' || id === 'mig-29') {
          nozzleCount = 2;
          hasAfterburner = true;
        } else if (id === 'a-10') {
          nozzleCount = 2;
          hasAfterburner = false;
        } else if (id === 'b-52') {
          nozzleCount = 8;
          hasAfterburner = false;
        } else if (id === 'b2') {
          nozzleCount = 4;
          hasAfterburner = false;
          shape = 'slot';
        } else if (id === 'tu-95') {
          nozzleCount = 4;
          hasAfterburner = false;
        } else if (id === 'tu-160') {
          nozzleCount = 4;
          hasAfterburner = true;
        } else if (id === 'tu-22') {
          nozzleCount = 2;
          hasAfterburner = true;
        }

        // Compute exact exit plane Z and Y
        // Exit plane is at rearZ (the very back of the aircraft)
        const exitZ = Number(rearZ.toFixed(2));
        const newNozzles = [];

        if (nozzleCount === 1) {
          // Sample Y at centerline near rear
          const exitY = Number((bellyY + heightMeters * 0.48).toFixed(2));
          newNozzles.push({
            id: 'nozzle_c',
            name: 'Central Exhaust Nozzle',
            position: { x: 0, y: exitY, z: exitZ },
            radius: Number((heightMeters * 0.18).toFixed(2)),
            direction: [0, 0, -1],
            shape: 'circular'
          });
        } else if (nozzleCount === 2) {
          if (id === 'a-10') {
            // A-10 has twin high-mounted nacelles above the rear fuselage
            const nacelleX = 1.85;
            const nacelleY = 1.15;
            const nacelleZ = -3.40;
            newNozzles.push(
              { id: 'nozzle_nacelle_l', name: 'Left TF34 Nacelle Exhaust', position: { x: -nacelleX, y: nacelleY, z: nacelleZ }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_nacelle_r', name: 'Right TF34 Nacelle Exhaust', position: { x: nacelleX, y: nacelleY, z: nacelleZ }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' }
            );
          } else {
            // Twin engine fighter
            const sepFrac = (id.includes('su-') || id.includes('mig-')) ? 0.09 : 0.065;
            const sepX = Number((spanMeters * sepFrac).toFixed(2));
            const exitY = Number((bellyY + heightMeters * 0.45).toFixed(2));
            const r = Number((heightMeters * 0.15).toFixed(2));
            newNozzles.push(
              { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: -sepX, y: exitY, z: exitZ }, radius: r, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: sepX, y: exitY, z: exitZ }, radius: r, direction: [0, 0, -1], shape: 'circular' }
            );
          }
        } else if (nozzleCount === 4) {
          if (id === 'b2') {
            // B-2 has 4 buried slot exhausts on upper surface of flying wing
            const slotZ = Number((rearZ + 1.5).toFixed(2));
            const slotY = Number((bellyY + heightMeters * 0.72).toFixed(2));
            newNozzles.push(
              { id: 'slot_exhaust_l2', name: 'Outer Left Slot Exhaust', position: { x: -4.35, y: slotY, z: slotZ }, radius: 0.35, width: 1.2, height: 0.25, direction: [0, 0, -1], shape: 'slot' },
              { id: 'slot_exhaust_l1', name: 'Inner Left Slot Exhaust', position: { x: -2.95, y: slotY, z: slotZ }, radius: 0.35, width: 1.2, height: 0.25, direction: [0, 0, -1], shape: 'slot' },
              { id: 'slot_exhaust_r1', name: 'Inner Right Slot Exhaust', position: { x: 2.95, y: slotY, z: slotZ }, radius: 0.35, width: 1.2, height: 0.25, direction: [0, 0, -1], shape: 'slot' },
              { id: 'slot_exhaust_r2', name: 'Outer Right Slot Exhaust', position: { x: 4.35, y: slotY, z: slotZ }, radius: 0.35, width: 1.2, height: 0.25, direction: [0, 0, -1], shape: 'slot' }
            );
          } else if (id === 'tu-95') {
            // Tu-95: 4 underwing nacelles for Kuznetsov NK-12 turboprops
            const innerX = 7.2;
            const outerX = 13.8;
            const nacelleY = -0.82;
            newNozzles.push(
              { id: 'nozzle_nacelle_l2', name: 'Outer Left Nacelle', position: { x: -outerX, y: nacelleY, z: -6.4 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_nacelle_l1', name: 'Inner Left Nacelle', position: { x: -innerX, y: nacelleY, z: -3.1 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_nacelle_r1', name: 'Inner Right Nacelle', position: { x: innerX, y: nacelleY, z: -3.1 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_nacelle_r2', name: 'Outer Right Nacelle', position: { x: outerX, y: nacelleY, z: -6.4 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' }
            );
          } else if (id === 'tu-160') {
            // Tu-160: 4 NK-32 afterburning engines in paired pods under fixed wing glove
            const pod1X = 2.45;
            const pod2X = 3.55;
            const podY = Number((bellyY + heightMeters * 0.42).toFixed(2));
            newNozzles.push(
              { id: 'nozzle_l2', name: 'Outer Left NK-32 Nozzle', position: { x: -pod2X, y: podY, z: exitZ }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_l1', name: 'Inner Left NK-32 Nozzle', position: { x: -pod1X, y: podY, z: exitZ }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_r1', name: 'Inner Right NK-32 Nozzle', position: { x: pod1X, y: podY, z: exitZ }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
              { id: 'nozzle_r2', name: 'Outer Right NK-32 Nozzle', position: { x: pod2X, y: podY, z: exitZ }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' }
            );
          }
        } else if (nozzleCount === 8) {
          // B-52: 8 TF33 turbofans in 4 dual pods under the wings
          const p1_in = 10.15;
          const p1_out = 10.95;
          const p2_in = 17.85;
          const p2_out = 18.65;
          const podY = -1.47;
          newNozzles.push(
            { id: 'nozzle_pod2_l4', name: 'Outer Left Pod - Outboard Nozzle', position: { x: -p2_out, y: podY, z: -6.8 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod2_l3', name: 'Outer Left Pod - Inboard Nozzle', position: { x: -p2_in, y: podY, z: -6.8 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod1_l2', name: 'Inner Left Pod - Outboard Nozzle', position: { x: -p1_out, y: podY, z: -4.2 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod1_l1', name: 'Inner Left Pod - Inboard Nozzle', position: { x: -p1_in, y: podY, z: -4.2 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod1_r1', name: 'Inner Right Pod - Inboard Nozzle', position: { x: p1_in, y: podY, z: -4.2 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod1_r2', name: 'Inner Right Pod - Outboard Nozzle', position: { x: p1_out, y: podY, z: -4.2 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod2_r3', name: 'Outer Right Pod - Inboard Nozzle', position: { x: p2_in, y: podY, z: -6.8 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
            { id: 'nozzle_pod2_r4', name: 'Outer Right Pod - Outboard Nozzle', position: { x: p2_out, y: podY, z: -6.8 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' }
          );
        }

        results[id] = {
          bounds: { span: spanMeters, length: lengthMeters, height: heightMeters, rearZ, noseZ, bellyY },
          hardpoints: newHardpoints,
          engineConfig: {
            nozzleCount,
            hasAfterburner,
            nozzles: newNozzles
          }
        };
      }

      return results;
    })()
  `, true);

  fs.writeFileSync('D:/IronHorizon/scripts/calibrated_aircraft_data.json', JSON.stringify(calibration, null, 2));
  console.log('Saved calibrated data to scripts/calibrated_aircraft_data.json');

  client.close();
  chromeProcess.kill();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
