import fs from 'fs';

const proceduralCode = `function createPlaceholderVisual(unit) {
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
}`;

const content = fs.readFileSync('src/render/unitMesh.js', 'utf8');
const lines = content.split('\n');
let start = -1, end = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('function createPlaceholderVisual')) {
    start = i;
  }
  if (start !== -1 && i > start && lines[i].startsWith('export function createUnitMesh')) {
    end = i - 1;
    break;
  }
}

const newContent = lines.slice(0, start).join('\n') + '\n' + proceduralCode + '\n\n' + lines.slice(end + 1).join('\n');
fs.writeFileSync('src/render/unitMesh.js', newContent, 'utf8');
console.log('Successfully updated unitMesh.js with complete procedural visuals!');
