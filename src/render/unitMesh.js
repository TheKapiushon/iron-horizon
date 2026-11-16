import * as THREE from 'three';
import { modelLoader } from './modelLoader.js';
import { MODEL_CONFIG } from './modelConfig.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };

/**
 * Creates the procedural fallback mesh representation for a unit.
 * Used when 3D models are loading or fail to load.
 */
export function createPlaceholderVisual(unit) {
  const container = new THREE.Group();
  container.name = 'placeholderVisual';

  const isPlayer = unit.team === 'player';
  const mainColor = isPlayer ? 0x1976d2 : 0xd32f2f; // Blue vs Red
  const darkColor = isPlayer ? 0x0d47a1 : 0xb71c1c;
  const accentColor = isPlayer ? 0x64b5f6 : 0xff7961;
  const tireColor = 0x212121;
  const glassColor = 0x90caf9;

  const mainMat = new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.35, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.5, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3, metalness: 0.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: tireColor, roughness: 0.85, metalness: 0.1 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x4a5568, roughness: 0.3, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: glassColor, roughness: 0.1, metalness: 0.8, transparent: true, opacity: 0.85 });

  const modelKey = unit.modelId || unit.variant || unit.type || '';
  const baseClass = unit.baseClass || (unit.domain === 'air' ? (unit.type === 'bomber' ? 'bomber' : 'fighter') : (unit.domain === 'sea' ? 'ship' : 'tank'));

  // 1. A-10C Warthog Dedicated CAS Jet
  if (modelKey === 'a-10') {
    const bodyGeo = new THREE.BoxGeometry(0.9, 0.65, 3.4);
    const body = new THREE.Mesh(bodyGeo, darkMat);
    body.position.set(0, 0, -0.2);
    body.castShadow = true;
    container.add(body);

    const noseGeo = new THREE.ConeGeometry(0.55, 1.8, 8);
    noseGeo.rotateX(Math.PI * 0.5);
    const nose = new THREE.Mesh(noseGeo, mainMat);
    nose.position.set(0, -0.05, 1.9);
    nose.castShadow = true;
    container.add(nose);

    // Protruding 30mm GAU-8 Avenger Gatling Nose Cannon
    const gunGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.2, 8);
    gunGeo.rotateX(Math.PI * 0.5);
    const gun = new THREE.Mesh(gunGeo, metalMat);
    gun.position.set(0, -0.22, 2.4);
    gun.castShadow = true;
    container.add(gun);

    // Wide Straight Wings
    const wingGeo = new THREE.BoxGeometry(5.4, 0.09, 1.4);
    const wings = new THREE.Mesh(wingGeo, mainMat);
    wings.position.set(0, 0.02, 0.1);
    wings.castShadow = true;
    container.add(wings);

    // Twin High-Mounted Turbofans on rear fuselage
    [-0.65, 0.65].forEach(x => {
      const engGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.4, 12);
      engGeo.rotateX(Math.PI * 0.5);
      const eng = new THREE.Mesh(engGeo, darkMat);
      eng.position.set(x, 0.45, -1.1);
      eng.castShadow = true;
      container.add(eng);

      const pylonGeo = new THREE.BoxGeometry(0.08, 0.25, 0.8);
      const pylon = new THREE.Mesh(pylonGeo, accentMat);
      pylon.position.set(x * 0.7, 0.25, -1.1);
      container.add(pylon);
    });

    // Horizontal Tailplane & Twin Vertical Fins
    const tailplane = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.9), mainMat);
    tailplane.position.set(0, 0.2, -1.9);
    container.add(tailplane);

    [-1.15, 1.15].forEach(x => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.6), accentMat);
      fin.position.set(x, 0.5, -1.9);
      container.add(fin);
    });

    // Armored Cockpit Canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.9), glassMat);
    canopy.position.set(0, 0.38, 0.8);
    container.add(canopy);

  // 2. M1128 Stryker MGS 8-Wheeled Assault Gun
  } else if (modelKey === 'm1128_stryker') {
    // 8 Large All-Terrain Wheels touching ground (Y=0)
    [-0.95, 0.95].forEach(x => {
      [-1.2, -0.4, 0.4, 1.2].forEach(z => {
        const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.22, 12);
        wheelGeo.rotateZ(Math.PI * 0.5);
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(x, 0.35, z);
        wheel.castShadow = true;
        container.add(wheel);
      });
    });

    // Sleek Armored Hull
    const hullGeo = new THREE.BoxGeometry(1.5, 0.55, 3.4);
    const hull = new THREE.Mesh(hullGeo, darkMat);
    hull.position.set(0, 0.58, 0);
    hull.castShadow = true;
    container.add(hull);

    // Sloped Front Glacis
    const glacisGeo = new THREE.ConeGeometry(0.9, 0.8, 4);
    glacisGeo.rotateX(Math.PI * 0.5);
    glacisGeo.rotateY(Math.PI * 0.25);
    const glacis = new THREE.Mesh(glacisGeo, mainMat);
    glacis.scale.set(1.5, 0.5, 1.0);
    glacis.position.set(0, 0.55, 1.9);
    container.add(glacis);

    // Remote Low-Profile Overhead Weapon Station (105mm Gun)
    const turretGroup = new THREE.Group();
    turretGroup.name = 'turretGroup';
    turretGroup.position.set(0, 0.85, -0.2);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 1.1), mainMat);
    pod.position.set(0, 0.2, 0);
    pod.castShadow = true;
    turretGroup.add(pod);

    const gunGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8);
    gunGeo.rotateX(Math.PI * 0.5);
    const gun = new THREE.Mesh(gunGeo, accentMat);
    gun.position.set(0, 0.2, 1.4);
    gun.castShadow = true;
    turretGroup.add(gun);

    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.3), metalMat);
    brake.position.set(0, 0.2, 2.5);
    turretGroup.add(brake);

    container.add(turretGroup);

  // 3. AN/TWQ-1 Avenger SHORAD Air Defense System
  } else if (modelKey === 'avenger_shorad') {
    // 4 Off-road Tires touching ground Y=0
    [-0.85, 0.85].forEach(x => {
      [-1.0, 1.0].forEach(z => {
        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.24, 12);
        wheelGeo.rotateZ(Math.PI * 0.5);
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(x, 0.4, z);
        wheel.castShadow = true;
        container.add(wheel);
      });
    });

    // Humvee-style Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.8), darkMat);
    chassis.position.set(0, 0.55, 0);
    chassis.castShadow = true;
    container.add(chassis);

    // Cab & Windshield
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 1.0), mainMat);
    cab.position.set(0, 0.95, 0.4);
    container.add(cab);

    // Central Rotating Stinger SAM Turret
    const turretGroup = new THREE.Group();
    turretGroup.name = 'turretGroup';
    turretGroup.position.set(0, 0.8, -0.4);

    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.4, 10), mainMat);
    baseMesh.position.set(0, 0.2, 0);
    turretGroup.add(baseMesh);

    // Left 4-Tube Stinger Pod
    const podL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.95), accentMat);
    podL.position.set(-0.65, 0.5, 0.1);
    podL.castShadow = true;
    turretGroup.add(podL);

    // Right 4-Tube Stinger Pod + .50cal Gun
    const podR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.95), accentMat);
    podR.position.set(0.65, 0.5, 0.1);
    podR.castShadow = true;
    turretGroup.add(podR);

    const m2Geo = new THREE.CylinderGeometry(0.035, 0.035, 0.9, 6);
    m2Geo.rotateX(Math.PI * 0.5);
    const m2 = new THREE.Mesh(m2Geo, metalMat);
    m2.position.set(0.65, 0.22, 0.6);
    turretGroup.add(m2);

    container.add(turretGroup);

  // 4. Pantsir-S1 SPAAG/SAM Air Defense System
  } else if (modelKey === 'pantsir_s1') {
    // 8 Heavy Wheels on KamAZ chassis touching ground Y=0
    [-1.05, 1.05].forEach(x => {
      [-1.8, -0.8, 0.4, 1.4].forEach(z => {
        const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.28, 12);
        wheelGeo.rotateZ(Math.PI * 0.5);
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(x, 0.45, z);
        wheel.castShadow = true;
        container.add(wheel);
      });
    });

    // Long Armored Truck Frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 4.4), darkMat);
    frame.position.set(0, 0.65, 0);
    frame.castShadow = true;
    container.add(frame);

    // Front Driver Cabin
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.95, 1.3), mainMat);
    cab.position.set(0, 1.15, 1.5);
    cab.castShadow = true;
    container.add(cab);

    // Central Combat Module (Turret)
    const turretGroup = new THREE.Group();
    turretGroup.name = 'turretGroup';
    turretGroup.position.set(0, 0.95, -0.5);

    const combatCore = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 1.4), mainMat);
    combatCore.position.set(0, 0.45, 0);
    combatCore.castShadow = true;
    turretGroup.add(combatCore);

    // Dual Twin 30mm Autocannons (2 barrels per side)
    [-0.8, 0.8].forEach(x => {
      [-0.08, 0.08].forEach(yOff => {
        const gunGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.0, 6);
        gunGeo.rotateX(Math.PI * 0.5);
        const gun = new THREE.Mesh(gunGeo, metalMat);
        gun.position.set(x, 0.45 + yOff, 1.0);
        gun.castShadow = true;
        turretGroup.add(gun);
      });
    });

    // 12-Missile Tube Pods (2 banks of 6 tubes)
    [-1.0, 1.0].forEach(x => {
      const podBox = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 1.2), accentMat);
      podBox.position.set(x, 0.55, 0);
      podBox.castShadow = true;
      turretGroup.add(podBox);
    });

    // Rotating Search Radar Antenna Mast
    const radarGroup = new THREE.Group();
    radarGroup.name = 'radarGroup';
    radarGroup.position.set(0, 1.0, -0.4);
    const radarDish = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 0.08), accentMat);
    radarDish.position.set(0, 0.2, 0);
    radarGroup.add(radarDish);
    turretGroup.add(radarGroup);

    container.add(turretGroup);

  // 5. Arleigh Burke Destroyer / Gorshkov Frigate / Slava Cruiser
  } else if (modelKey === 'arleigh_burke_destroyer' || modelKey === 'admiral_gorshkov_frigate' || modelKey === 'slava_class_cruiser' || baseClass === 'ship') {
    const isCruiser = (modelKey === 'slava_class_cruiser');
    const isDestroyer = (modelKey === 'arleigh_burke_destroyer');
    const hullLength = isCruiser ? 7.6 : (isDestroyer ? 6.4 : 5.4);
    const hullWidth = isCruiser ? 2.2 : 2.0;

    // Hydrodynamic Hull: bottom at Y=-0.45, deck at Y=0.45, waterline at Y=0
    const hullGeo = new THREE.BoxGeometry(hullWidth, 0.9, hullLength);
    const hullMesh = new THREE.Mesh(hullGeo, darkMat);
    hullMesh.position.set(0, 0.1, 0);
    hullMesh.castShadow = true;
    container.add(hullMesh);

    // Tapered Wedge Prow at +Z
    const bowGeo = new THREE.ConeGeometry(hullWidth * 0.6, 2.4, 4);
    bowGeo.rotateX(Math.PI * 0.5);
    bowGeo.rotateY(Math.PI * 0.25);
    const bowMesh = new THREE.Mesh(bowGeo, darkMat);
    bowMesh.scale.set(1.2, 0.45, 1.0);
    bowMesh.position.set(0, 0.1, hullLength * 0.5 + 1.1);
    bowMesh.castShadow = true;
    container.add(bowMesh);

    // Forward Superstructure & Stealth Bridge
    const bridgeHeight = isCruiser ? 1.4 : 1.2;
    const bridgeGeo = new THREE.BoxGeometry(hullWidth * 0.75, bridgeHeight, isCruiser ? 2.8 : 2.2);
    const bridgeMesh = new THREE.Mesh(bridgeGeo, mainMat);
    bridgeMesh.position.set(0, 0.55 + bridgeHeight * 0.5, -0.2);
    bridgeMesh.castShadow = true;
    container.add(bridgeMesh);

    // Stealth Radar Mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 6), metalMat);
    mast.name = 'mast';
    mast.position.set(0, 0.55 + bridgeHeight + 0.9, -0.2);
    container.add(mast);

    // Forward Main Naval Gun Turret (turret_fwd)
    const fwdTurret = new THREE.Group();
    fwdTurret.name = 'turret_fwd';
    fwdTurret.position.set(0, 0.55, hullLength * 0.32);

    const fwdTurretBox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.4, 0.95), mainMat);
    fwdTurretBox.position.set(0, 0.2, 0);
    fwdTurretBox.castShadow = true;
    fwdTurret.add(fwdTurretBox);

    const fwdBarrelGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.6, 8);
    fwdBarrelGeo.rotateX(Math.PI * 0.5);
    const fwdBarrel = new THREE.Mesh(fwdBarrelGeo, accentMat);
    fwdBarrel.position.set(0, 0.2, 1.0);
    fwdBarrel.castShadow = true;
    fwdTurret.add(fwdBarrel);

    container.add(fwdTurret);

    // Slava-class: Distinctive Slanted Deck Anti-Ship Missile Tubes (8 pairs along flanks)
    if (isCruiser) {
      [-1.15, 1.15].forEach(x => {
        [-0.8, -0.2, 0.4, 1.0].forEach((z, idx) => {
          const tubeGeo = new THREE.CylinderGeometry(0.12, 0.12, 1.4, 8);
          tubeGeo.rotateX(Math.PI * 0.42); // 16-degree angle
          const tube = new THREE.Mesh(tubeGeo, accentMat);
          tube.position.set(x, 0.75, z);
          tube.castShadow = true;
          container.add(tube);
        });
      });
    }

    // VLS Missile Deck Plate Indicators
    const vlsPlate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 1.2), metalMat);
    vlsPlate.position.set(0, 0.56, hullLength * 0.15);
    container.add(vlsPlate);

    // Aft Turret or CIWS Mount
    const aftTurret = new THREE.Group();
    aftTurret.name = 'turret_aft';
    aftTurret.position.set(0, 0.55, -hullLength * 0.35);
    const aftBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.8), mainMat);
    aftBox.position.set(0, 0.18, 0);
    aftBox.castShadow = true;
    aftTurret.add(aftBox);
    container.add(aftTurret);

  // 6. Main Battle Tanks (M1A2 Abrams, T-90M, T-14 Armata, Leopard 2A7V, or Generic Tank)
  } else if (baseClass === 'tank' || unit.type === 'tank') {
    // Left and Right Tracks touching ground (bottom exactly at Y=0)
    const treadMat = new THREE.MeshStandardMaterial({ color: 0x1f2421, roughness: 0.9, metalness: 0.1 });
    [-1.0, 1.0].forEach(x => {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 3.4), treadMat);
      tread.position.set(x, 0.275, 0);
      tread.castShadow = true;
      container.add(tread);
    });

    // Hull Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.5, 3.2), darkMat);
    chassis.position.set(0, 0.48, 0);
    chassis.castShadow = true;
    container.add(chassis);

    // Front Sloped Armor Plate
    const frontArmor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 0.8), mainMat);
    frontArmor.position.set(0, 0.52, 1.6);
    frontArmor.rotation.x = -Math.PI * 0.15;
    container.add(frontArmor);

    // Rotatable Turret Group
    const turretGroup = new THREE.Group();
    turretGroup.name = 'turretGroup';
    turretGroup.position.set(0, 0.72, -0.15);

    let turretMesh;
    if (modelKey === 't-14_armata') {
      // Long low-profile unmanned capsule
      turretMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 2.0), mainMat);
    } else if (modelKey === 't-90m') {
      // Low-profile angular dome with Relikt ERA blocks
      turretMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.44, 1.6), mainMat);
    } else {
      // M1A2 Abrams / Leopard 2A7V: Angular composite turret with wedge cheeks
      turretMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.48, 1.8), mainMat);
    }
    turretMesh.position.set(0, 0.22, 0);
    turretMesh.castShadow = true;
    turretGroup.add(turretMesh);

    // Main Gun Barrel (120mm / 125mm)
    const barrelGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8);
    barrelGeo.rotateX(Math.PI * 0.5);
    const barrel = new THREE.Mesh(barrelGeo, accentMat);
    barrel.position.set(0, 0.22, 1.6);
    barrel.castShadow = true;
    turretGroup.add(barrel);

    // Bore Evacuator on barrel
    const evac = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), metalMat);
    evac.geometry.rotateX(Math.PI * 0.5);
    evac.position.set(0, 0.22, 1.4);
    turretGroup.add(evac);

    // Coaxial MG Port
    const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), metalMat);
    coax.geometry.rotateX(Math.PI * 0.5);
    coax.position.set(0.2, 0.22, 1.0);
    turretGroup.add(coax);

    container.add(turretGroup);

  // 7. SAM TEL Batteries (Patriot / S-400)
  } else if (baseClass === 'sam_long' || baseClass === 'sam_medium' || unit.type?.includes('sam')) {
    // 8 Heavy Wheels on TEL chassis touching ground Y=0
    [-1.0, 1.0].forEach(x => {
      [-1.6, -0.6, 0.6, 1.6].forEach(z => {
        const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.28, 12);
        wheelGeo.rotateZ(Math.PI * 0.5);
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(x, 0.45, z);
        wheel.castShadow = true;
        container.add(wheel);
      });
    });

    // Main TEL Frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 4.4), darkMat);
    frame.position.set(0, 0.65, 0);
    frame.castShadow = true;
    container.add(frame);

    // Forward Armored Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 1.4), mainMat);
    cab.position.set(0, 1.1, 1.4);
    cab.castShadow = true;
    container.add(cab);

    // Elevated Missile Canister Assembly
    const turretGroup = new THREE.Group();
    turretGroup.name = 'turretGroup';
    turretGroup.position.set(0, 0.95, -0.6);

    const isS400 = (modelKey === 's-400' || baseClass === 'sam_long');
    if (isS400) {
      // S-400 4 Large Round VLS Tubes
      [-0.45, 0.45].forEach(x => {
        [0.2, 0.8].forEach(y => {
          const tubeGeo = new THREE.CylinderGeometry(0.24, 0.24, 3.2, 10);
          tubeGeo.rotateX(Math.PI * 0.42); // Elevated at 75 deg
          const tube = new THREE.Mesh(tubeGeo, accentMat);
          tube.position.set(x, y, 0.2);
          tube.castShadow = true;
          turretGroup.add(tube);
        });
      });
    } else {
      // Patriot Quad Box Canister
      const boxPod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 3.0), accentMat);
      boxPod.position.set(0, 0.8, 0.2);
      boxPod.rotation.x = -Math.PI * 0.18; // Elevated 35 deg
      boxPod.castShadow = true;
      turretGroup.add(boxPod);
    }

    container.add(turretGroup);

  // 8. Strategic Heavy Bomber (B-52, B-2, Tu-95, Tu-160)
  } else if (baseClass === 'bomber' || unit.type === 'bomber') {
    const noseGeo = new THREE.ConeGeometry(0.85, 3.2, 10);
    noseGeo.rotateX(Math.PI * 0.5);
    const noseMesh = new THREE.Mesh(noseGeo, mainMat);
    noseMesh.position.set(0, 0, 4.4);
    noseMesh.castShadow = true;
    container.add(noseMesh);

    const bodyGeo = new THREE.BoxGeometry(1.6, 1.4, 8.8);
    const bodyMesh = new THREE.Mesh(bodyGeo, darkMat);
    bodyMesh.position.set(0, 0, -0.6);
    bodyMesh.castShadow = true;
    container.add(bodyMesh);

    const wingGeo = new THREE.BoxGeometry(16.0, 0.22, 3.4);
    const wingMesh = new THREE.Mesh(wingGeo, mainMat);
    wingMesh.position.set(0, 0.15, -0.5);
    wingMesh.castShadow = true;
    container.add(wingMesh);

    const tailPlaneGeo = new THREE.BoxGeometry(5.8, 0.16, 1.8);
    const tailPlaneMesh = new THREE.Mesh(tailPlaneGeo, mainMat);
    tailPlaneMesh.position.set(0, 0.45, -4.6);
    tailPlaneMesh.castShadow = true;
    container.add(tailPlaneMesh);

    const finGeo = new THREE.BoxGeometry(0.18, 2.6, 2.2);
    const finMesh = new THREE.Mesh(finGeo, accentMat);
    finMesh.position.set(0, 1.6, -4.4);
    finMesh.castShadow = true;
    container.add(finMesh);

    const nacelleGeo = new THREE.CylinderGeometry(0.35, 0.35, 2.2, 8);
    nacelleGeo.rotateX(Math.PI * 0.5);
    [-4.5, -2.6, 2.6, 4.5].forEach(xOff => {
      const nacelle = new THREE.Mesh(nacelleGeo, darkMat);
      nacelle.position.set(xOff, -0.25, -0.4);
      nacelle.castShadow = true;
      container.add(nacelle);
    });

    const cockpitGeo = new THREE.BoxGeometry(0.85, 0.5, 1.6);
    const cockpitMesh = new THREE.Mesh(cockpitGeo, glassMat);
    cockpitMesh.position.set(0, 0.85, 2.6);
    container.add(cockpitMesh);

    const bayGeo = new THREE.BoxGeometry(1.1, 0.1, 4.2);
    const bayMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.8 });
    const bayMesh = new THREE.Mesh(bayGeo, bayMat);
    bayMesh.name = 'proceduralBayBelly';
    bayMesh.position.set(0, -0.72, -0.4);
    container.add(bayMesh);

  // 9. Standard Jet Fighter (F-22, F-35, Su-35, Su-57, etc.)
  } else {
    const noseGeo = new THREE.ConeGeometry(0.55, 2.2, 8);
    noseGeo.rotateX(Math.PI * 0.5);
    const noseMesh = new THREE.Mesh(noseGeo, mainMat);
    noseMesh.position.set(0, 0, 0.7);
    noseMesh.castShadow = true;
    container.add(noseMesh);

    const bodyGeo = new THREE.BoxGeometry(0.85, 0.45, 2.0);
    const bodyMesh = new THREE.Mesh(bodyGeo, darkMat);
    bodyMesh.position.set(0, 0, -0.6);
    bodyMesh.castShadow = true;
    container.add(bodyMesh);

    const wingGeo = new THREE.BoxGeometry(3.6, 0.08, 1.4);
    const wingMesh = new THREE.Mesh(wingGeo, mainMat);
    wingMesh.position.set(0, 0.05, -0.4);
    wingMesh.castShadow = true;
    container.add(wingMesh);

    const finGeo = new THREE.BoxGeometry(0.08, 0.7, 0.6);
    const finLeft = new THREE.Mesh(finGeo, accentMat);
    finLeft.position.set(-0.35, 0.4, -1.3);
    finLeft.rotation.z = -0.2;
    finLeft.castShadow = true;
    container.add(finLeft);

    const finRight = new THREE.Mesh(finGeo, accentMat);
    finRight.position.set(0.35, 0.4, -1.3);
    finRight.rotation.z = 0.2;
    finRight.castShadow = true;
    container.add(finRight);

    const cockpitGeo = new THREE.BoxGeometry(0.35, 0.25, 0.8);
    const cockpitMesh = new THREE.Mesh(cockpitGeo, glassMat);
    cockpitMesh.position.set(0, 0.28, 0.3);
    container.add(cockpitMesh);
  }

  return container;
}

export function createUnitMesh(unit) {
  const group = new THREE.Group();
  group.name = unit.id;
  group.userData = { unitId: unit.id, unitType: unit.type, team: unit.team, isDisposed: false };

  const modelKey = unit.modelId || unit.type;
  const config = MODEL_CONFIG[modelKey] || MODEL_CONFIG[unit.type] || {};

  // 1. Initial placeholder visual (guarantees instantaneous rendering and fallback safety)
  const placeholder = createPlaceholderVisual(unit);
  group.add(placeholder);

  // 2. Health bar billboard above unit
  const barWidth = 2.4;
  const barHeight = 0.26;
  const healthBarGroup = new THREE.Group();
  healthBarGroup.name = 'healthBarGroup';
  const barY = config.healthBarY || (unit.type === 'fighter' ? 1.8 : (unit.type === 'ship' ? 3.8 : 2.6));
  healthBarGroup.position.set(0, barY, 0);

  // Dark frame background
  const bgGeo = new THREE.PlaneGeometry(barWidth + 0.1, barHeight + 0.08);
  const bgMat = new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  healthBarGroup.add(bgMesh);

  // Red damage background
  const redGeo = new THREE.PlaneGeometry(barWidth, barHeight);
  const redMat = new THREE.MeshBasicMaterial({ color: 0xd32f2f, side: THREE.DoubleSide });
  const redMesh = new THREE.Mesh(redGeo, redMat);
  redMesh.position.z = 0.01;
  healthBarGroup.add(redMesh);

  // Green / HP fill bar (origin at left edge)
  const fillGeo = new THREE.PlaneGeometry(barWidth, barHeight);
  fillGeo.translate(barWidth * 0.5, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x00e676, side: THREE.DoubleSide });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.name = 'healthBarFill';
  fillMesh.position.set(-barWidth * 0.5, 0, 0.02);
  healthBarGroup.add(fillMesh);

  group.add(healthBarGroup);

  // 4. Visible Weapons and Mounts for Fighter and Ship
  if (unit.type === 'fighter') {
    const hardpointsVisual = createFighterHardpointsVisual(unit.spec || unit);
    group.add(hardpointsVisual);
  } else if (unit.type === 'ship') {
    // Hull/deck integrated missile launch points (zero extra floating meshes)
    const launchPointsGroup = new THREE.Group();
    launchPointsGroup.name = 'shipLaunchPoints';
    const lps = (unit.spec && unit.spec.launchPoints) || unitsConfig.units?.ship?.launchPoints || [];
    lps.forEach((lp) => {
      const pt = new THREE.Object3D();
      pt.name = lp.id;
      pt.position.set(lp.offset.x || 0, lp.offset.y || 0, lp.offset.z || 0);
      pt.userData.launchPoint = lp;
      launchPointsGroup.add(pt);
    });
    group.add(launchPointsGroup);
  }

  // 5. Asynchronously load the 3D model with fallback guarantee
  modelLoader.loadModel(modelKey).then((modelTemplate) => {
    // If unit was removed while loading, do nothing
    if (group.userData.isDisposed) return;

    if (modelTemplate) {
      const modelInstance = modelLoader.createInstance(modelKey, unit.team);
      if (modelInstance) {
        // Smoothly replace placeholder
        placeholder.visible = false;
        group.remove(placeholder);
        group.add(modelInstance);
        return;
      }
    }
    // If modelTemplate is null or failed, placeholder stays visible AND show red failure label
    attachFailedModelLabel(group, modelKey);
  }).catch((err) => {
    console.warn(`[unitMesh] Fallback activated for ${modelKey}:`, err);
    attachFailedModelLabel(group, modelKey);
  });

  return group;
}

/**
 * Creates a high-visibility 3D red billboard label for models that failed to load.
 * Displays "MODEL FAILED: <id>" floating above the unit.
 *
 * @param {string} modelKey
 * @returns {THREE.Sprite}
 */
export function createFailedModelLabel(modelKey) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Background rounded box with vibrant red alert style
  ctx.fillStyle = 'rgba(180, 10, 10, 0.90)';
  if (ctx.roundRect) {
    ctx.roundRect(12, 12, 488, 104, 18);
  } else {
    ctx.rect(12, 12, 488, 104);
  }
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ff3333';
  ctx.stroke();

  // Alert icon and text
  ctx.font = 'bold 36px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#000000';
  ctx.shadowBlur = 8;
  ctx.fillText(`MODEL FAILED: ${modelKey}`, 256, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const spriteMat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = 'failedModelIndicator';
  sprite.scale.set(6.0, 1.5, 1.0);
  sprite.position.set(0, 3.8, 0); // Floats above unit
  return sprite;
}

/**
 * Attaches the red failure billboard label to a unit group if not already present.
 */
export function attachFailedModelLabel(group, modelKey) {
  if (!group || group.getObjectByName('failedModelIndicator')) return;
  const sprite = createFailedModelLabel(modelKey);
  group.add(sprite);
}

/**
 * Creates visual pylons and mounted weapons for the fighter jet.
 * Dynamically reads hardpoint definitions from units.json / unit.spec.
 * Mounting pylons bridge directly to the wing / fuselage surface,
 * and individual weapons detach and disappear when expended.
 *
 * @param {Object} [unitSpec]
 * @returns {THREE.Group}
 */
export function createFighterHardpointsVisual(unitSpec = null) {
  const hpGroup = new THREE.Group();
  hpGroup.name = 'fighterHardpoints';

  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x2e3846,
    roughness: 0.65,
    metalness: 0.35
  });
  const missileMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.35,
    metalness: 0.25
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.5,
    metalness: 0.4
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4
  });
  const bombMat = new THREE.MeshStandardMaterial({
    color: 0x3d4a2d,
    roughness: 0.65,
    metalness: 0.2
  });
  const podMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.5
  });
  const tubeMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a
  });

  // 1. AIM-9 Sidewinder (Heat-Seeking Short-Range AAM)
  function createAim9Mesh() {
    const m = new THREE.Group();
    const radius = 0.042;
    const length = 1.25;

    // Body
    const bodyGeo = new THREE.CylinderGeometry(radius, radius, length, 12);
    bodyGeo.rotateX(Math.PI * 0.5);
    const body = new THREE.Mesh(bodyGeo, missileMat);
    m.add(body);

    // Seeker dome (dark infrared sensor window)
    const noseGeo = new THREE.SphereGeometry(radius * 0.95, 10, 8);
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.8 });
    const nose = new THREE.Mesh(noseGeo, noseMat);
    nose.position.set(0, 0, length * 0.5 + 0.02);
    m.add(nose);

    // Yellow explosive warhead identifier band
    const bandGeo = new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.06, 12);
    bandGeo.rotateX(Math.PI * 0.5);
    const band = new THREE.Mesh(bandGeo, yellowMat);
    band.position.set(0, 0, length * 0.32);
    m.add(band);

    // Forward steering canards (4 crucifix fins)
    const canardW = 0.18;
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(canardW, 0.008, 0.09), finMat);
    c1.position.set(0, 0, length * 0.36);
    m.add(c1);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.008, canardW, 0.09), finMat);
    c2.position.set(0, 0, length * 0.36);
    m.add(c2);

    // Rear stabilizer fins with rollerons (4 crucifix fins)
    const finW = 0.28;
    const f1 = new THREE.Mesh(new THREE.BoxGeometry(finW, 0.01, 0.16), finMat);
    f1.position.set(0, 0, -length * 0.36);
    m.add(f1);
    const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, finW, 0.16), finMat);
    f2.position.set(0, 0, -length * 0.36);
    m.add(f2);

    return m;
  }

  // 2. AIM-120 AMRAAM (Active Radar Medium-Range AAM)
  function createAim120Mesh() {
    const m = new THREE.Group();
    const radius = 0.058;
    const length = 1.55;

    // Body
    const bodyGeo = new THREE.CylinderGeometry(radius, radius, length, 12);
    bodyGeo.rotateX(Math.PI * 0.5);
    const body = new THREE.Mesh(bodyGeo, missileMat);
    m.add(body);

    // Pointed ceramic radar radome nose
    const noseGeo = new THREE.ConeGeometry(radius, 0.28, 12);
    noseGeo.rotateX(Math.PI * 0.5);
    const nose = new THREE.Mesh(noseGeo, missileMat);
    nose.position.set(0, 0, length * 0.5 + 0.14);
    m.add(nose);

    // Yellow warhead & brown rocket motor bands
    const bandGeo = new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.05, 12);
    bandGeo.rotateX(Math.PI * 0.5);
    const band = new THREE.Mesh(bandGeo, yellowMat);
    band.position.set(0, 0, length * 0.22);
    m.add(band);

    // Mid-body cropped delta wings
    const midFinW = 0.32;
    const mf1 = new THREE.Mesh(new THREE.BoxGeometry(midFinW, 0.01, 0.24), finMat);
    mf1.position.set(0, 0, 0.02);
    m.add(mf1);
    const mf2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, midFinW, 0.24), finMat);
    mf2.position.set(0, 0, 0.02);
    m.add(mf2);

    // Tail steerable guidance fins
    const tailFinW = 0.28;
    const tf1 = new THREE.Mesh(new THREE.BoxGeometry(tailFinW, 0.01, 0.16), finMat);
    tf1.position.set(0, 0, -length * 0.38);
    m.add(tf1);
    const tf2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, tailFinW, 0.16), finMat);
    tf2.position.set(0, 0, -length * 0.38);
    m.add(tf2);

    return m;
  }

  // 3. Mk 84 2000lb Heavy Bomb
  function createBomb2000Mesh() {
    const b = new THREE.Group();
    b.name = 'mesh_bomb_2000lb';
    const radius = 0.21;
    const length = 1.75;

    const bodyGeo = new THREE.SphereGeometry(radius, 12, 12);
    bodyGeo.scale(1.0, 1.0, 2.5);
    const body = new THREE.Mesh(bodyGeo, bombMat);
    b.add(body);

    // Conical nose fuse
    const fuseGeo = new THREE.ConeGeometry(0.05, 0.12, 8);
    fuseGeo.rotateX(Math.PI * 0.5);
    const fuse = new THREE.Mesh(fuseGeo, finMat);
    fuse.position.set(0, 0, length * 0.45);
    b.add(fuse);

    // Yellow explosive identifier band
    const bandGeo = new THREE.TorusGeometry(radius * 0.96, 0.02, 6, 16);
    const band = new THREE.Mesh(bandGeo, yellowMat);
    band.position.set(0, 0, length * 0.3);
    b.add(band);

    // Cruciform box tail fins
    const finBoxW = 0.44;
    const f1 = new THREE.Mesh(new THREE.BoxGeometry(finBoxW, 0.015, 0.35), finMat);
    f1.position.set(0, 0, -length * 0.38);
    b.add(f1);
    const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, finBoxW, 0.35), finMat);
    f2.position.set(0, 0, -length * 0.38);
    b.add(f2);

    return b;
  }

  // 4. Mk 82 500lb Light Bomb
  function createBomb500Mesh() {
    const b = new THREE.Group();
    b.name = 'mesh_bomb_500lb';
    const radius = 0.13;
    const length = 1.15;

    const bodyGeo = new THREE.SphereGeometry(radius, 10, 10);
    bodyGeo.scale(1.0, 1.0, 2.2);
    const body = new THREE.Mesh(bodyGeo, bombMat);
    b.add(body);

    const fuseGeo = new THREE.ConeGeometry(0.035, 0.09, 8);
    fuseGeo.rotateX(Math.PI * 0.5);
    const fuse = new THREE.Mesh(fuseGeo, finMat);
    fuse.position.set(0, 0, length * 0.44);
    b.add(fuse);

    const bandGeo = new THREE.TorusGeometry(radius * 0.96, 0.015, 6, 14);
    const band = new THREE.Mesh(bandGeo, yellowMat);
    band.position.set(0, 0, length * 0.28);
    b.add(band);

    const finBoxW = 0.30;
    const f1 = new THREE.Mesh(new THREE.BoxGeometry(finBoxW, 0.012, 0.24), finMat);
    f1.position.set(0, 0, -length * 0.36);
    b.add(f1);
    const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.012, finBoxW, 0.24), finMat);
    f2.position.set(0, 0, -length * 0.36);
    b.add(f2);

    return b;
  }

  // 5. Hydra 70 19-Tube Rocket Pod
  function createRocketPodMesh() {
    const pod = new THREE.Group();
    pod.name = 'mesh_rocket_pod';
    const radius = 0.16;
    const length = 1.15;

    // Cylindrical pod barrel
    const bodyGeo = new THREE.CylinderGeometry(radius, radius, length, 14);
    bodyGeo.rotateX(Math.PI * 0.5);
    const body = new THREE.Mesh(bodyGeo, podMat);
    pod.add(body);

    // Front tube faceplate with honeycomb tube openings
    const faceGeo = new THREE.CircleGeometry(radius * 0.98, 14);
    faceGeo.rotateY(Math.PI);
    const faceMesh = new THREE.Mesh(faceGeo, tubeMat);
    faceMesh.position.set(0, 0, length * 0.5 + 0.005);
    pod.add(faceMesh);

    // Front cone fairing ring
    const ringGeo = new THREE.TorusGeometry(radius * 0.95, 0.02, 6, 14);
    const ring = new THREE.Mesh(ringGeo, finMat);
    ring.position.set(0, 0, length * 0.5);
    pod.add(ring);

    // Rear aerodynamic tapered tail cone
    const tailGeo = new THREE.ConeGeometry(radius, 0.26, 14);
    tailGeo.rotateX(-Math.PI * 0.5);
    const tail = new THREE.Mesh(tailGeo, podMat);
    tail.position.set(0, 0, -length * 0.5 - 0.13);
    pod.add(tail);

    return pod;
  }

  // Load hardpoint definitions dynamically from units.json / unitSpec
  const hardpoints = (unitSpec && unitSpec.hardpoints) ||
                     unitsConfig.units?.fighter?.hardpoints || [];

  for (const hp of hardpoints) {
    if (hp.type === 'gun' || hp.id === 'hp_internal_gun') {
      // Internal cannon: add small flash/muzzle anchor marker
      const gunAnchor = new THREE.Group();
      gunAnchor.name = `weapon_${hp.id}`;
      gunAnchor.position.set(hp.offset.x, hp.offset.y, hp.offset.z);
      hpGroup.add(gunAnchor);
      continue;
    }

    const ox = hp.offset ? hp.offset.x : 0;
    const oy = hp.offset ? hp.offset.y : 0;
    const oz = hp.offset ? hp.offset.z : 0;
    const pylonH = hp.pylonHeight !== undefined ? hp.pylonHeight : (hp.id === 'hp_fuselage_c' ? 0.12 : (hp.id.includes('out') ? 0.04 : 0.08));

    // 1. Aerodynamic structural mounting pylon bracket flush under wing/belly
    const pylonW = hp.id === 'hp_fuselage_c' ? 0.08 : (hp.id.includes('out') ? 0.035 : 0.045);
    const pylonL = hp.id === 'hp_fuselage_c' ? 0.90 : 0.70;
    const pylonGeo = new THREE.BoxGeometry(pylonW, pylonH, pylonL);
    const pylonMesh = new THREE.Mesh(pylonGeo, pylonMat);
    pylonMesh.name = `pylon_${hp.id}`;
    // Position pylon directly touching the wing/belly underside
    pylonMesh.position.set(ox, oy - pylonH * 0.5, oz);
    if (hp.rotation) {
      pylonMesh.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
    }
    hpGroup.add(pylonMesh);

    // 2. Attach weapon visual directly underneath pylon rail
    if (hp.id === 'hp_wing_l_out' || hp.id === 'hp_wing_r_out') {
      // Outboard wingtip stations: AIM-9 Sidewinder
      const missile = createAim9Mesh();
      missile.name = `weapon_${hp.id}`;
      missile.position.set(ox, oy - pylonH - 0.042, oz);
      if (hp.rotation) {
        missile.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
      }
      hpGroup.add(missile);
    } else if (hp.id === 'hp_wing_l_in' || hp.id === 'hp_wing_r_in') {
      // Inboard wing stations: AIM-120 AMRAAM
      const missile = createAim120Mesh();
      missile.name = `weapon_${hp.id}`;
      missile.position.set(ox, oy - pylonH - 0.058, oz);
      if (hp.rotation) {
        missile.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
      }
      hpGroup.add(missile);
    } else if (hp.id === 'hp_fuselage_c') {
      // Centerline belly station: composite group for Bombs and Rockets
      const bellyGroup = new THREE.Group();
      bellyGroup.name = `weapon_${hp.id}`;
      bellyGroup.position.set(ox, oy - pylonH, oz);
      if (hp.rotation) {
        bellyGroup.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
      }

      const b2000 = createBomb2000Mesh();
      b2000.position.set(0, -0.21, 0); // Radius 0.21 touches pylon bottom
      const b500 = createBomb500Mesh();
      b500.position.set(0, -0.13, 0);  // Radius 0.13 touches pylon bottom
      const rpod = createRocketPodMesh();
      rpod.position.set(0, -0.16, 0);  // Radius 0.16 touches pylon bottom

      // Default: heavy bomb visible, others stand by
      b2000.visible = true;
      b500.visible = false;
      rpod.visible = false;

      bellyGroup.add(b2000);
      bellyGroup.add(b500);
      bellyGroup.add(rpod);

      hpGroup.add(bellyGroup);
    }
  }

  return hpGroup;
}

