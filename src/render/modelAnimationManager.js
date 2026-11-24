import * as THREE from 'three';
import { metersToLocal } from './modelConfig.js';

/**
 * ModelAnimationManager
 * Handles real-time articulation of 3D models across all vehicle domains:
 * 1. Landing Gear: G key toggle, auto-retract on takeoff, smooth strut/door folding, procedural fallback.
 * 2. Bomb Bay Doors: Open on ordnance release, close after deployment.
 * 3. Turret Yaw & Gun Pitch: Smooth horizontal traverse, vertical elevation, and barrel recoil.
 * 4. Radar Antennas: Continuous 30 RPM radar PPI sweep rotation.
 * 5. Missile Canisters: Elevation/erector actuation for SAM batteries and deck launchers.
 * 6. Level of Detail (LOD): Distance-based optimization skipping far sub-node transforms.
 */
export class ModelAnimationManager {
  /**
   * Initializes animation state and cached node references on a newly cloned unit model.
   * @param {THREE.Group} modelGroup
   * @param {Object} modelConfig
   */
  static initAnimations(modelGroup, modelConfig = {}) {
    const nodeMap = modelConfig.nodeMap || {};
    const innerModel = modelGroup.getObjectByName('innerModelTransform') || modelGroup;

    // 1. Landing Gear Nodes & Doors
    const gearNodes = [];
    (nodeMap.landingGear || []).forEach(name => {
      const n = innerModel.getObjectByName(name);
      if (n) {
        n._initialPos = n.position.clone();
        n._initialScale = n.scale.clone();
        gearNodes.push(n);
      }
    });

    const stowedDoorNodes = [];
    (nodeMap.gearDoorsStowed || []).forEach(name => {
      const n = innerModel.getObjectByName(name);
      if (n) stowedDoorNodes.push(n);
    });

    const bayDoorNodes = [];
    (nodeMap.bayDoors || []).forEach(name => {
      const n = innerModel.getObjectByName(name);
      if (n) bayDoorNodes.push(n);
    });

    // Only real separable gear nodes from the original 3D model are animated.
    // If the original model has no separable gear nodes, no fake procedural wheels are created.
    let proceduralGear = null;
    const isAirCategory = (modelConfig.category === 'fighter' || modelConfig.category === 'bomber' || modelConfig.force === 'air');

    // Procedural bomb bay doors fallback for bombers and internal bays lacking separate door nodes
    let proceduralBay = null;
    if (isAirCategory && bayDoorNodes.length === 0) {
      const bayGroup = new THREE.Group();
      bayGroup.name = 'proceduralBayDoors';
      const scaleRef = (modelConfig.category === 'bomber' ? 2.8 : 1.0);

      // Locate bay hardpoint position
      const bayHp = (modelConfig.hardpoints || []).find(h =>
        h.type === 'bay' || h.mountType === 'internal_bay' || (h.id && (h.id.includes('bay') || h.id.includes('fuselage')))
      );
      if (bayHp) {
        const ox = (bayHp.localPosition ? bayHp.localPosition.x : (bayHp.offset ? bayHp.offset.x : 0));
        const oy = (bayHp.localPosition ? bayHp.localPosition.y : (bayHp.offset ? bayHp.offset.y : 0));
        const oz = (bayHp.localPosition ? bayHp.localPosition.z : (bayHp.offset ? bayHp.offset.z : 0));
        bayGroup.position.set(
          metersToLocal(ox, modelConfig.scale),
          metersToLocal(oy, modelConfig.scale),
          metersToLocal(oz, modelConfig.scale)
        );
      }

      const doorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide });
      const cavityMat = new THREE.MeshBasicMaterial({ color: 0x070b10, side: THREE.DoubleSide });

      // Dark interior cavity indicator
      const cavity = new THREE.Mesh(new THREE.PlaneGeometry(0.7 * scaleRef, 2.0 * scaleRef), cavityMat);
      cavity.rotateX(-Math.PI * 0.5);
      cavity.position.set(0, -0.05 * scaleRef, 0);
      bayGroup.add(cavity);

      // Left door (hinged along -X edge)
      const doorGeoL = new THREE.PlaneGeometry(0.35 * scaleRef, 2.0 * scaleRef);
      doorGeoL.rotateX(-Math.PI * 0.5);
      doorGeoL.translate(-0.175 * scaleRef, 0, 0);
      const doorL = new THREE.Mesh(doorGeoL, doorMat);
      doorL.position.set(-0.175 * scaleRef, -0.06 * scaleRef, 0);
      bayGroup.add(doorL);

      // Right door (hinged along +X edge)
      const doorGeoR = new THREE.PlaneGeometry(0.35 * scaleRef, 2.0 * scaleRef);
      doorGeoR.rotateX(-Math.PI * 0.5);
      doorGeoR.translate(0.175 * scaleRef, 0, 0);
      const doorR = new THREE.Mesh(doorGeoR, doorMat);
      doorR.position.set(0.175 * scaleRef, -0.06 * scaleRef, 0);
      bayGroup.add(doorR);

      bayGroup.visible = false;
      proceduralBay = { group: bayGroup, doorL, doorR };
      innerModel.add(bayGroup);
    }

    // 2. Turret and Barrel Nodes
    let turretNode = null;
    if (nodeMap.turret) {
      turretNode = innerModel.getObjectByName(nodeMap.turret);
    }
    if (!turretNode) {
      // Do not assign Object_2 on Patriot as turret (Object_2 is trailer chassis)
      const isPatriot = (modelConfig.id === 'patriot' || modelConfig.name?.includes('Patriot'));
      if (isPatriot) {
        turretNode = innerModel.getObjectByName('Object_4');
      } else {
        turretNode = innerModel.getObjectByName('turretGroup') ||
                     innerModel.getObjectByName('Turret_995');
      }
    }

    let barrelNode = null;
    if (nodeMap.gunBarrel) {
      barrelNode = innerModel.getObjectByName(nodeMap.gunBarrel);
    }
    if (!barrelNode) {
      barrelNode = innerModel.getObjectByName('barrelMesh') ||
                   innerModel.getObjectByName('Cannon_128') ||
                   innerModel.getObjectByName('Object_5');
    }

    // 3. Radar Node
    let radarNode = null;
    if (nodeMap.radar) {
      radarNode = innerModel.getObjectByName(nodeMap.radar);
    }
    if (!radarNode) {
      // Search for radar/antenna named node
      innerModel.traverse(child => {
        if (!radarNode && child.name && /(radar|antenna|dish|ant_)/i.test(child.name)) {
          radarNode = child;
        }
      });
    }

    // 4. Missile Canister Nodes
    const missileNodes = [];
    (nodeMap.missiles || []).forEach(name => {
      const n = innerModel.getObjectByName(name);
      if (n) missileNodes.push(n);
    });
    if (missileNodes.length === 0) {
      const s400Tubes = innerModel.getObjectByName('SM_S400_VarA_01_01_Rockets_4_1');
      if (s400Tubes) missileNodes.push(s400Tubes);
      ['Object_5', 'Object_6', 'Object_7'].forEach(name => {
        const n = innerModel.getObjectByName(name);
        if (n) missileNodes.push(n);
      });
    }

    // 5. Wheel and Steering Nodes (Wheeled Chassis)
    const wheelNodes = [];
    const frontWheelNodes = [];
    innerModel.traverse(child => {
      if (child.isMesh && (/(wheel|tire)/i.test(child.name) || (child.parent && /(wheel|tire)/i.test(child.parent.name)))) {
        wheelNodes.push(child);
        const zPos = child.position.z !== 0 ? child.position.z : (child.parent ? child.parent.position.z : 0);
        if (zPos > 0.1) frontWheelNodes.push(child);
      }
    });

    // 6. Rotor / Propeller Nodes
    const rotorNodes = [];
    (nodeMap.rotors || []).forEach(name => {
      const n = innerModel.getObjectByName(name);
      if (n) rotorNodes.push(n);
    });

    modelGroup.userData.animState = {
      // Landing Gear state machine
      gear: {
        state: 'DOWN', // 'DOWN' | 'RETRACTING' | 'UP' | 'EXTENDING'
        progress: 0.0, // 0.0 = fully extended, 1.0 = fully stowed
        nodes: gearNodes,
        doors: bayDoorNodes,
        stowedDoors: stowedDoorNodes,
        hasNodes: gearNodes.length > 0,
        proceduralGear,
        doorInitialRot: bayDoorNodes.map(d => ({ x: d.rotation.x, y: d.rotation.y, z: d.rotation.z }))
      },
      // Bomb Bay state
      bombBay: {
        isOpen: false,
        openFactor: 0.0, // 0.0 = closed, 1.0 = open
        timer: 0.0,
        doors: bayDoorNodes,
        hasNodes: bayDoorNodes.length > 0,
        proceduralBay
      },
      // Turret and Barrel
      artillery: {
        turretNode,
        barrelNode,
        hasTurret: Boolean(turretNode),
        hasBarrel: Boolean(barrelNode),
        initialBarrelZ: barrelNode ? barrelNode.position.z : 0
      },
      // Radar antenna
      radar: {
        node: radarNode,
        hasNode: Boolean(radarNode),
        angle: 0.0,
        speed: Math.PI // 30 RPM
      },
      // Missile Canister
      missiles: {
        nodes: missileNodes,
        hasNodes: missileNodes.length > 0,
        currentElevation: 0.0
      },
      // Wheeled Chassis & Steering
      wheels: {
        nodes: wheelNodes,
        frontWheels: frontWheelNodes,
        hasNodes: wheelNodes.length > 0,
        radius: 0.45
      },
      // Rotors
      rotors: {
        nodes: rotorNodes,
        hasNodes: rotorNodes.length > 0,
        angle: 0.0
      },
      // LOD / Distance tracking
      lod: {
        distanceToCamera: 0.0,
        isFar: false,
        isExtreme: false
      }
    };
  }

  /**
   * Updates all vehicle animation nodes on each frame.
   * @param {THREE.Group} modelGroup
   * @param {Object} unit
   * @param {number} dt
   * @param {Object} [command] - active player input command (e.g. toggleGear)
   * @param {THREE.Camera} [camera] - main scene camera for LOD evaluation
   */
  static update(modelGroup, unit, dt = 0.016, command = null, camera = null) {
    if (!modelGroup || !modelGroup.userData || !modelGroup.userData.animState) return;
    const anim = modelGroup.userData.animState;

    // 1. LOD Distance Check
    if (camera && unit.position) {
      const dx = unit.position.x - camera.position.x;
      const dy = unit.position.y - camera.position.y;
      const dz = unit.position.z - camera.position.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      anim.lod.isFar = distSq > (140 * 140); // > 140m: skip fine mechanical updates
      anim.lod.isExtreme = distSq > (350 * 350); // > 350m: ultra simplified

      // Shadow optimization for far distances
      const innerGroup = modelGroup.getObjectByName('innerModelTransform');
      if (innerGroup) {
        const shouldCast = !anim.lod.isFar;
        if (innerGroup.userData.currentCastShadow !== shouldCast) {
          innerGroup.userData.currentCastShadow = shouldCast;
          innerGroup.traverse(child => {
            // Respect objects with explicitly disabled shadows (e.g. carrier merged hull/details with 238k tris)
            if (child.isMesh && !child.userData.noShadow && child.name !== 'carrier_merged_hull' && child.name !== 'carrier_merged_details' && child.name !== 'carrier_merged_deck') {
              child.castShadow = shouldCast;
            }
          });
        }
      }

      if (anim.lod.isFar) {
        // Far away: perform only minimal cheap updates (e.g. coarse heading) and exit
        return;
      }
    }

    const isAir = (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber');
    const isLand = (unit.domain === 'land' || unit.type === 'tank' || unit.type === 'sam_long' || unit.type === 'sam_medium');
    const isSea = (unit.domain === 'sea' || unit.type === 'ship');

    // -------------------------------------------------------------------------
    // 2. Landing Gear Animation & State Machine (Air Vehicles)
    // -------------------------------------------------------------------------
    if (isAir) {
      const gear = anim.gear;
      const spd = unit.speed || 0;
      const alt = unit.altitude || (unit.position ? unit.position.y : 0);

      // Synchronize with Unit simulation state machine (Unit is source of truth)
      if (unit.gearState) {
        gear.state = unit.gearState;
        if (unit.gearProgress !== undefined) {
          gear.progress = unit.gearProgress;
        }
      } else {
        // Fallback for units without simulation state
        if (gear.state === 'RETRACTING') {
          gear.progress = Math.min(1.0, gear.progress + dt * 1.6);
          if (gear.progress >= 1.0) gear.state = 'UP';
        } else if (gear.state === 'EXTENDING') {
          gear.progress = Math.max(0.0, gear.progress - dt * 1.6);
          if (gear.progress <= 0.0) gear.state = 'DOWN';
        }
        unit.gearState = gear.state;
        unit.gearProgress = gear.progress;
      }

      // Flag whether model has physical separable nodes from original GLB
      unit.hasGearModel = gear.hasNodes;
      unit.hasProceduralGearFallback = false;
      unit.gearNodesCount = gear.nodes ? gear.nodes.length : 0;

      // Apply to physical 3D scene-graph nodes if present
      if (gear.hasNodes) {
        const isUp = (gear.progress >= 0.98);
        const scaleVal = Math.max(0.001, 1.0 - gear.progress * 0.999);
        const yOffset = -gear.progress * 0.85;

        gear.nodes.forEach(node => {
          if (!node._initialPos) node._initialPos = node.position.clone();
          if (!node._initialScale) node._initialScale = node.scale.clone();
          node.scale.copy(node._initialScale).multiplyScalar(scaleVal);
          node.position.y = node._initialPos.y + yOffset;
          node.visible = !isUp;
        });

        if (gear.stowedDoors && gear.stowedDoors.length > 0) {
          gear.stowedDoors.forEach(door => {
            door.visible = isUp;
          });
        }

        // Gear doors: open midway during extension/retraction, flush when UP or DOWN
        const doorOpenAmount = Math.sin(gear.progress * Math.PI);
        gear.doors.forEach((door, idx) => {
          const init = gear.doorInitialRot[idx] || { x: 0, y: 0, z: 0 };
          door.rotation.z = init.z + doorOpenAmount * 0.85;
        });
      }
    }

    // -------------------------------------------------------------------------
    // 3. Bomb Bay Doors Animation (Bombers & Fighters with internal bays)
    // -------------------------------------------------------------------------
    if (isAir) {
      const bay = anim.bombBay;

      // Trigger bay opening on dropping air-to-ground ordnance or explicit door command/state
      if ((command && (command.dropAirToGround || command.toggleBayDoors)) || (unit && (unit.bayDoorOpen || unit.isBayDoorsOpen || unit.bayDoorsManualOpen || (unit.bayDoorTimer && unit.bayDoorTimer > 0)))) {
        bay.timer = 1.4; // Keep open for 1.4 seconds
      }

      if (unit && unit.bayDoorOpen === true) {
        bay.openFactor = 1.0;
        bay.isOpen = true;
      } else if (bay.timer > 0) {
        bay.timer -= dt;
        bay.openFactor = Math.min(1.0, bay.openFactor + dt * 3.5); // Fast open
        bay.isOpen = true;
      } else {
        bay.openFactor = Math.max(0.0, bay.openFactor - dt * 2.0); // Smooth close
        bay.isOpen = (bay.openFactor > 0.01);
      }

      unit.bayDoorOpen = bay.isOpen;
      unit.bayDoorFactor = bay.openFactor;

      if (bay.hasNodes) {
        bay.doors.forEach(door => {
          door.rotation.x = bay.openFactor * 1.2; // Swing door open
        });
      } else if (bay.proceduralBay) {
        // Procedural bay: swing left and right doors open downwards along hinges
        const openFactor = (unit.bayDoorFactor !== undefined) ? unit.bayDoorFactor : bay.openFactor;
        bay.proceduralBay.group.visible = (openFactor > 0.01);
        if (bay.proceduralBay.doorL) {
          bay.proceduralBay.doorL.rotation.z = openFactor * 1.35;
        }
        if (bay.proceduralBay.doorR) {
          bay.proceduralBay.doorR.rotation.z = -openFactor * 1.35;
        }
      }

      // Sync internal bay weapon visibility: weapons concealed inside fuselage until doors open
      const isDoorOpen = Boolean(unit.bayDoorOpen || (unit.bayDoorFactor && unit.bayDoorFactor > 0.05));
      if (modelGroup && typeof modelGroup.traverse === 'function') {
        modelGroup.traverse((node) => {
          if (node.userData && node.userData.isInternalBay) {
            node.visible = isDoorOpen;
          }
        });
      }
    }

    // -------------------------------------------------------------------------
    // 4. Turret Yaw, Gun Elevation & Recoil (Tanks, Ships, SAMs)
    // -------------------------------------------------------------------------
    if (isLand || isSea) {
      const art = anim.artillery;

      if (art.hasTurret && art.turretNode) {
        // Calculate relative traverse angle
        const relYaw = (unit.turretYaw !== undefined ? unit.turretYaw : unit.heading) - unit.heading;
        art.turretNode.rotation.y = relYaw;
      }

      if (art.hasBarrel && art.barrelNode) {
        // Elevation pitch
        const pitch = unit.turretPitch || 0;
        art.barrelNode.rotation.x = pitch;

        // Physical barrel recoil
        const recoil = unit.barrelRecoil || 0;
        art.barrelNode.position.z = art.initialBarrelZ - recoil * 0.45;
      }
    }

    // -------------------------------------------------------------------------
    // 5. Radar PPI Continuous Rotation (Naval Ships & SAMs)
    // -------------------------------------------------------------------------
    const radar = anim.radar;
    radar.angle = (radar.angle + dt * radar.speed) % (Math.PI * 2);
    unit.radarAngle = radar.angle;
    if (radar.hasNode && radar.node) {
      radar.node.rotation.y = radar.angle;
    }

    // -------------------------------------------------------------------------
    // 6. Missile Canister Actuation (SAM Batteries)
    // -------------------------------------------------------------------------
    const isSamVehicle = Boolean(unit.isSam || unit.type === 'sam_long' || unit.type === 'sam_medium' || unit.type === 's-400' || unit.type === 'patriot' || unit.baseClass === 'sam_long' || unit.baseClass === 'sam_medium');
    if (isSamVehicle) {
      const mis = anim.missiles;
      if (mis.hasNodes) {
        const isS400 = (unit.type === 'sam_long' || unit.type === 's-400' || unit.baseClass === 'sam_long');
        const maxElev = isS400 ? (Math.PI * 0.5) : 0.65;
        // Elevate when tracking, locked, firing or when unit.launcherElevation is set
        const elevFactor = (unit.launcherElevation !== undefined) ? unit.launcherElevation : ((unit.lockState === 'locked' || unit.lockState === 'tracking' || unit.lockState === 'locking') ? 1.0 : 0.0);
        const targetElev = elevFactor * maxElev;
        mis.currentElevation = THREE.MathUtils.lerp(mis.currentElevation, targetElev, dt * 2.8);

        mis.nodes.forEach(node => {
          node.rotation.x = mis.currentElevation;
        });
      }
    }

    // -------------------------------------------------------------------------
    // 7. Wheeled Chassis Steering & Wheel Rotation (SAMs & Trucks)
    // -------------------------------------------------------------------------
    const whl = anim.wheels;
    if (whl && whl.hasNodes) {
      const spd = unit.speed || 0;
      const dRoll = (spd * dt) / (whl.radius || 0.45);
      whl.nodes.forEach(w => {
        w.rotation.x += dRoll;
      });
      const steerAngle = (unit.wheelSteerAngle !== undefined)
        ? unit.wheelSteerAngle
        : ((unit.directCommand && unit.directCommand.steer !== undefined) ? unit.directCommand.steer * 0.524 : 0);
      whl.frontWheels.forEach(w => {
        w.rotation.y = steerAngle;
      });
    }

    // -------------------------------------------------------------------------
    // 8. Turboprop / Turbofan Rotors (Tu-95, B-52, Ship Propellers)
    // -------------------------------------------------------------------------
    const rotors = anim.rotors;
    if (rotors.hasNodes) {
      const propSpeed = (unit.speed || 15) * 2.5 + 10.0;
      rotors.angle = (rotors.angle + dt * propSpeed) % (Math.PI * 2);
      rotors.nodes.forEach(node => {
        node.rotation.z = rotors.angle;
      });
    }
  }
}
