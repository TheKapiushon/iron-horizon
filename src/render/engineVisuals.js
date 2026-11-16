/**
 * Iron Horizon - Engine Nozzle & Afterburner Visual System
 * 
 * ARCHITECTURE & PHYSICAL SCALING:
 * - Scaled strictly in physical meters via metersToLocal(1.0, modelScale).
 * - Multi-engine support: per-aircraft nozzle definitions from data/engines.json.
 * - Supported Nozzle Shapes:
 *     1. 'circular'    - Cylindrical exhaust, conical flame & ring Mach shock diamonds (F-35, Su-57, Su-35, F-15, F-16).
 *     2. 'rectangular' - 2D thrust-vectoring stealth nozzle, faceted wedge flame & rectangular shock wafers (F-22 Raptor).
 *     3. 'slot'        - Buried stealth trailing-edge slot exhaust, subtle thermal shimmer (B-2 Spirit).
 * - Non-Afterburning Aircraft (B-2, B-52, A-10):
 *     - Strictly zero flame cones, zero shock diamonds, zero afterburner light.
 *     - B-2: Buried engines, upper-surface subtle heat shimmer only.
 *     - B-52: 8 engines in 4 underwing pods, thin smoke trails & heat shimmer.
 *     - A-10: 2 high-bypass turbofans, thin smoke & shimmer.
 * - Afterburner Threshold:
 *     - Default 0.85 (85% throttle). Below threshold and not in WEP, flames are 100% OFF (visible = false, light = 0).
 *     - WEP (110%) gives maximum elongation, electric cyan core, and dynamic flicker.
 */

import * as THREE from 'three';
import { metersToLocal } from './modelConfig.js';

/**
 * Creates a faceted 4-sided wedge geometry for rectangular 2D vectoring nozzles (F-22).
 */
function createRectangularWedgeGeometry(width, height, length) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const geo = new THREE.BufferGeometry();

  // 5 vertices: 4 at base (z = 0), 1 at apex (z = -length)
  const vertices = new Float32Array([
    // Base 4 vertices
    -hw, -hh,  0.0,    // 0: bottom-left
     hw, -hh,  0.0,    // 1: bottom-right
     hw,  hh,  0.0,    // 2: top-right
    -hw,  hh,  0.0,    // 3: top-left
    // Apex vertex
    0.0, 0.0, -length  // 4: apex tip
  ]);

  // 4 triangular sides (connecting base edges to apex tip)
  const indices = [
    // Bottom side: 0, 1, 4
    0, 1, 4,
    // Right side: 1, 2, 4
    1, 2, 4,
    // Top side: 2, 3, 4
    2, 3, 4,
    // Left side: 3, 0, 4
    3, 0, 4
  ];

  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates an interactive/visual engine nozzle instance.
 * 
 * @param {Object} nozzleSpec - Specification from engines.json (id, position, radius, width, height, shape, direction)
 * @param {Object} engineConfig - Model-level engine configuration (hasAfterburner, flameLength, afterburnerThreshold, exhaustEffect)
 * @param {number} modelScale - Aircraft model scale factor
 */
export function createEngineNozzleVisual(nozzleSpec = {}, engineConfig = {}, modelScale = 1.0) {
  const nozzleGroup = new THREE.Group();
  const nozzleId = nozzleSpec.id || 'nozzle_c';
  nozzleGroup.name = `nozzleVisual_${nozzleId}`;

  // Physical positioning in model space
  const pos = nozzleSpec.position || { x: 0, y: 0, z: 0 };
  const px = Array.isArray(pos) ? pos[0] : (pos.x || 0);
  const py = Array.isArray(pos) ? pos[1] : (pos.y || 0);
  const pz = Array.isArray(pos) ? pos[2] : (pos.z || 0);

  nozzleGroup.position.set(
    metersToLocal(px, modelScale),
    metersToLocal(py, modelScale),
    metersToLocal(pz, modelScale)
  );

  // Scaled to real meters
  nozzleGroup.scale.setScalar(metersToLocal(1.0, modelScale));

  // Determine properties
  const shape = nozzleSpec.shape || engineConfig.nozzleShape || 'circular';
  const hasAfterburner = nozzleSpec.hasAfterburner !== undefined
    ? nozzleSpec.hasAfterburner
    : (engineConfig.hasAfterburner !== false);
  const exhaustEffect = nozzleSpec.exhaustEffect || engineConfig.exhaustEffect || (hasAfterburner ? 'afterburner' : 'smoke_shimmer');
  const flameLength = nozzleSpec.flameLength || engineConfig.flameLength || (hasAfterburner ? 4.5 : 0.0);
  const threshold = engineConfig.afterburnerThreshold !== undefined ? engineConfig.afterburnerThreshold : 0.85;

  const radius = nozzleSpec.radius || 0.45;
  const width = nozzleSpec.width || (radius * 2);
  const height = nozzleSpec.height || (radius * 1.2);

  const visualData = {
    group: nozzleGroup,
    nozzleId,
    shape,
    hasAfterburner,
    exhaustEffect,
    flameLength,
    afterburnerThreshold: threshold,
    radius,
    width,
    height,
    outerCone: null,
    innerCone: null,
    shockDisks: [],
    glowDisk: null,
    flameLight: null,
    particles: null,
    pPositions: null,
    pVelocities: null
  };

  // Idle / Hidden by default
  nozzleGroup.visible = false;

  if (hasAfterburner) {
    // -------------------------------------------------------------
    // AFTERBURNING POWERPLANTS (F-35, F-22, Su-57, Su-35, F-15, F-16, Tu-160, etc.)
    // -------------------------------------------------------------
    if (shape === 'rectangular') {
      // 1. RECTANGULAR 2D VECTORING AFTERBURNER (F-22 Raptor)
      // Outer 2D wedge flame
      const outerGeo = createRectangularWedgeGeometry(width, height, flameLength);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff6600,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const outerCone = new THREE.Mesh(outerGeo, outerMat);
      outerCone.name = 'outerWedge';
      nozzleGroup.add(outerCone);
      visualData.outerCone = outerCone;

      // Inner high-temperature cyan core wedge
      const innerLength = flameLength * 0.65;
      const innerGeo = createRectangularWedgeGeometry(width * 0.55, height * 0.55, innerLength);
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const innerCone = new THREE.Mesh(innerGeo, innerMat);
      innerCone.name = 'innerWedge';
      nozzleGroup.add(innerCone);
      visualData.innerCone = innerCone;

      // Rectangular shock wafers (Mach shock plates)
      const shockDisks = [];
      const waferGeo = new THREE.PlaneGeometry(width * 0.45, height * 0.45);
      const waferMat = new THREE.MeshBasicMaterial({
        color: 0xccffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      [-flameLength * 0.18, -flameLength * 0.38, -flameLength * 0.58, -flameLength * 0.78].forEach(zPos => {
        const wafer = new THREE.Mesh(waferGeo, waferMat);
        wafer.position.set(0, 0, zPos);
        nozzleGroup.add(wafer);
        shockDisks.push(wafer);
      });
      visualData.shockDisks = shockDisks;

      // Rectangular glow plate at nozzle throat
      const glowGeo = new THREE.PlaneGeometry(width, height);
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffaa00,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const glowDisk = new THREE.Mesh(glowGeo, glowMat);
      glowDisk.position.set(0, 0, -0.04);
      nozzleGroup.add(glowDisk);
      visualData.glowDisk = glowDisk;

    } else {
      // 2. CIRCULAR AFTERBURNER (F-35, Su-57, Su-35, F-15, F-16, etc.)
      const outerRadius = Math.max(0.18, radius);
      const outerGeo = new THREE.ConeGeometry(outerRadius, flameLength, 16, 1, true);
      outerGeo.rotateX(-Math.PI * 0.5); // Tip points along -Z
      outerGeo.translate(0, 0, -flameLength * 0.5);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff6600,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const outerCone = new THREE.Mesh(outerGeo, outerMat);
      outerCone.name = 'outerCone';
      nozzleGroup.add(outerCone);
      visualData.outerCone = outerCone;

      // Inner electric-blue core
      const innerLength = flameLength * 0.65;
      const innerRadius = outerRadius * 0.5;
      const innerGeo = new THREE.ConeGeometry(innerRadius, innerLength, 16, 1, true);
      innerGeo.rotateX(-Math.PI * 0.5);
      innerGeo.translate(0, 0, -innerLength * 0.5);

      const innerMat = new THREE.MeshBasicMaterial({
        color: 0x44ddff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const innerCone = new THREE.Mesh(innerGeo, innerMat);
      innerCone.name = 'innerCone';
      nozzleGroup.add(innerCone);
      visualData.innerCone = innerCone;

      // Circular shock diamond rings
      const shockDisks = [];
      const diskGeo = new THREE.RingGeometry(innerRadius * 0.2, innerRadius * 0.85, 12);
      diskGeo.rotateX(Math.PI * 0.5);
      const diskMat = new THREE.MeshBasicMaterial({
        color: 0xccffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      [-flameLength * 0.18, -flameLength * 0.38, -flameLength * 0.58, -flameLength * 0.78].forEach(zPos => {
        const disk = new THREE.Mesh(diskGeo, diskMat);
        disk.position.set(0, 0, zPos);
        nozzleGroup.add(disk);
        shockDisks.push(disk);
      });
      visualData.shockDisks = shockDisks;

      // Circular glow disk at orifice
      const glowGeo = new THREE.CircleGeometry(radius, 16);
      glowGeo.rotateX(Math.PI);
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffaa00,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const glowDisk = new THREE.Mesh(glowGeo, glowMat);
      glowDisk.position.set(0, 0, -0.05);
      nozzleGroup.add(glowDisk);
      visualData.glowDisk = glowDisk;
    }

    // Dynamic flickering point light (idle = 0 intensity)
    const flameLight = new THREE.PointLight(0xff7722, 0.0, 16.0);
    flameLight.name = 'flameLight';
    flameLight.position.set(0, 0, -flameLength * 0.35);
    nozzleGroup.add(flameLight);
    visualData.flameLight = flameLight;

    // Embers / Exhaust spark stream
    const particleCount = 20;
    const pGeo = new THREE.BufferGeometry();
    const pPositions = new Float32Array(particleCount * 3);
    const pVelocities = [];

    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * radius * 0.6;
      pPositions[i * 3 + 1] = (Math.random() - 0.5) * radius * 0.6;
      pPositions[i * 3 + 2] = -Math.random() * flameLength;

      pVelocities.push({
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        vz: -12.0 - Math.random() * 16.0,
        life: Math.random() * 0.25,
        maxLife: 0.25
      });
    }

    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffbb44,
      size: 0.22,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const particles = new THREE.Points(pGeo, pMat);
    nozzleGroup.add(particles);
    visualData.particles = particles;
    visualData.pPositions = pPositions;
    visualData.pVelocities = pVelocities;

  } else {
    // -------------------------------------------------------------
    // NON-AFTERBURNING POWERPLANTS (B-2, B-52, A-10, Tu-95, Tanks, SAMs, Ships)
    // STRICTLY ZERO FLAME CONES, ZERO SHOCK DIAMONDS, ZERO LIGHT
    // -------------------------------------------------------------
    if (exhaustEffect === 'heat_shimmer_only' || shape === 'slot') {
      // B-2 SPIRIT: Buried engines, upper-surface trailing-edge slot heat shimmer only
      const slotGeo = new THREE.PlaneGeometry(width, height);
      slotGeo.rotateX(-Math.PI * 0.5); // Flat horizontal on upper trailing surface
      const slotMat = new THREE.MeshBasicMaterial({
        color: 0xffeedd,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const glowDisk = new THREE.Mesh(slotGeo, slotMat);
      glowDisk.name = 'heatShimmerSlot';
      glowDisk.position.set(0, 0.02, -0.05);
      nozzleGroup.add(glowDisk);
      visualData.glowDisk = glowDisk;

      // Faint thermal distortion puffs drifting aft
      const particleCount = 12;
      const pGeo = new THREE.BufferGeometry();
      const pPositions = new Float32Array(particleCount * 3);
      const pVelocities = [];

      for (let i = 0; i < particleCount; i++) {
        pPositions[i * 3] = (Math.random() - 0.5) * width * 0.8;
        pPositions[i * 3 + 1] = 0.02 + Math.random() * 0.1;
        pPositions[i * 3 + 2] = -Math.random() * 2.0;

        pVelocities.push({
          vx: (Math.random() - 0.5) * 0.1,
          vy: 0.05 + Math.random() * 0.1,
          vz: -6.0 - Math.random() * 8.0,
          life: Math.random() * 0.35,
          maxLife: 0.35
        });
      }

      pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
      const pMat = new THREE.PointsMaterial({
        color: 0xe2e8f0,
        size: 0.28,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const particles = new THREE.Points(pGeo, pMat);
      nozzleGroup.add(particles);
      visualData.particles = particles;
      visualData.pPositions = pPositions;
      visualData.pVelocities = pVelocities;

    } else {
      // B-52 STRATOFORTRESS / A-10: Thin smoke and heat shimmer
      const orificeGeo = new THREE.CircleGeometry(radius * 0.8, 12);
      orificeGeo.rotateX(Math.PI);
      const orificeMat = new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.25,
        blending: THREE.NormalBlending,
        depthWrite: false
      });
      const glowDisk = new THREE.Mesh(orificeGeo, orificeMat);
      glowDisk.position.set(0, 0, -0.05);
      nozzleGroup.add(glowDisk);
      visualData.glowDisk = glowDisk;

      // Thin smoke puffs
      const particleCount = 16;
      const pGeo = new THREE.BufferGeometry();
      const pPositions = new Float32Array(particleCount * 3);
      const pVelocities = [];

      for (let i = 0; i < particleCount; i++) {
        pPositions[i * 3] = (Math.random() - 0.5) * radius * 0.5;
        pPositions[i * 3 + 1] = (Math.random() - 0.5) * radius * 0.5;
        pPositions[i * 3 + 2] = -Math.random() * 3.0;

        pVelocities.push({
          vx: (Math.random() - 0.5) * 0.2,
          vy: 0.1 + Math.random() * 0.2,
          vz: -8.0 - Math.random() * 10.0,
          life: Math.random() * 0.4,
          maxLife: 0.4
        });
      }

      pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
      const pMat = new THREE.PointsMaterial({
        color: 0x64748b,
        size: 0.32,
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      });
      const particles = new THREE.Points(pGeo, pMat);
      nozzleGroup.add(particles);
      visualData.particles = particles;
      visualData.pPositions = pPositions;
      visualData.pVelocities = pVelocities;
    }
  }

  return visualData;
}

/**
 * Updates engine nozzle visual effects based on throttle, WEP, and powerplant type.
 * 
 * @param {Object} nozzleData - Object returned by createEngineNozzleVisual
 * @param {number} throttle - Engine throttle (0.0 to 1.1)
 * @param {boolean} isWep - War Emergency Power active
 * @param {number} dt - Frame delta time in seconds
 */
export function updateEngineNozzleVisual(nozzleData, throttle = 0.0, isWep = false, dt = 0.016) {
  if (!nozzleData || !nozzleData.group) return;

  const clampedThrottle = Math.max(0, Math.min(1.1, throttle !== undefined ? throttle : 0.0));

  // 1. NON-AFTERBURNING POWERPLANTS (B-2, B-52, A-10, etc.)
  if (!nozzleData.hasAfterburner) {
    // Zero flame cones and zero afterburner light ever
    if (nozzleData.flameLight) nozzleData.flameLight.intensity = 0;
    if (nozzleData.outerCone) nozzleData.outerCone.visible = false;
    if (nozzleData.innerCone) nozzleData.innerCone.visible = false;

    // Show subtle heat shimmer / smoke only when engine is running (> 0.1 throttle)
    if (clampedThrottle < 0.1) {
      nozzleData.group.visible = false;
      return;
    }

    nozzleData.group.visible = true;

    // Modulate shimmer opacity
    if (nozzleData.glowDisk) {
      if (nozzleData.exhaustEffect === 'heat_shimmer_only') {
        nozzleData.glowDisk.material.opacity = 0.08 + clampedThrottle * 0.14 + (Math.random() * 0.04);
        nozzleData.glowDisk.scale.set(1.0 + Math.sin(performance.now() * 0.01) * 0.05, 1.0, 1.0);
      } else {
        nozzleData.glowDisk.material.opacity = 0.15 + clampedThrottle * 0.2;
      }
    }

    // Update smoke/heat particles
    if (nozzleData.particles && nozzleData.pPositions && nozzleData.pVelocities) {
      const posArr = nozzleData.pPositions;
      const vels = nozzleData.pVelocities;
      for (let i = 0; i < vels.length; i++) {
        const v = vels[i];
        v.life += dt;
        if (v.life >= v.maxLife) {
          v.life = 0;
          posArr[i * 3] = (Math.random() - 0.5) * (nozzleData.width || nozzleData.radius * 2) * 0.6;
          posArr[i * 3 + 1] = (Math.random() - 0.5) * (nozzleData.height || nozzleData.radius * 2) * 0.4;
          posArr[i * 3 + 2] = -0.05;
        } else {
          posArr[i * 3] += v.vx * dt;
          posArr[i * 3 + 1] += v.vy * dt;
          posArr[i * 3 + 2] += v.vz * dt * (0.6 + clampedThrottle * 0.6);
        }
      }
      nozzleData.particles.geometry.attributes.position.needsUpdate = true;
    }
    return;
  }

  // 2. AFTERBURNING POWERPLANTS (F-35, F-22, Su-57, Su-35, F-15, F-16, Tu-160, etc.)
  const threshold = nozzleData.afterburnerThreshold !== undefined ? nozzleData.afterburnerThreshold : 0.85;

  // Below threshold and not in WEP (idle / cruise): afterburner flame is completely off
  if (clampedThrottle < threshold && !isWep) {
    nozzleData.group.visible = false;
    if (nozzleData.flameLight) nozzleData.flameLight.intensity = 0;
    return;
  }

  nozzleData.group.visible = true;

  // WEP (110%) gives maximum elongation and electric heat intensity
  const wepFactor = isWep ? 1.55 : (clampedThrottle > 1.0 ? 1.45 : clampedThrottle);

  // Flame stretch along Z-axis
  const stretchZ = wepFactor * (0.85 + Math.random() * 0.15);
  const stretchXY = 0.8 + wepFactor * 0.25;

  if (nozzleData.outerCone) {
    if (nozzleData.shape === 'rectangular') {
      nozzleData.outerCone.scale.set(stretchXY, stretchXY, stretchZ);
    } else {
      nozzleData.outerCone.scale.set(stretchXY, stretchXY, stretchZ);
    }
    const baseAlpha = Math.min(1.0, 0.4 + wepFactor * 0.55);
    nozzleData.outerCone.material.opacity = baseAlpha;
  }

  if (nozzleData.innerCone) {
    nozzleData.innerCone.scale.set(stretchXY * 0.9, stretchXY * 0.9, stretchZ * 1.15);
    nozzleData.innerCone.material.opacity = Math.min(1.0, (0.4 + wepFactor * 0.55) * 1.25);
  }

  // Flickering point light
  if (nozzleData.flameLight) {
    const flicker = 0.8 + Math.random() * 0.4;
    nozzleData.flameLight.intensity = (isWep ? 3.8 : 2.0 * clampedThrottle) * flicker;
    nozzleData.flameLight.color.setHex(isWep ? 0x55ccff : 0xff7722);
  }

  // Shock diamonds visibility during high power
  if (nozzleData.shockDisks) {
    nozzleData.shockDisks.forEach((disk, idx) => {
      disk.visible = (clampedThrottle >= threshold || isWep);
      disk.scale.setScalar(0.7 + wepFactor * 0.45 + Math.sin(performance.now() * 0.02 + idx) * 0.1);
    });
  }

  // Glow shimmer at throat
  if (nozzleData.glowDisk) {
    nozzleData.glowDisk.scale.setScalar(0.8 + wepFactor * 0.35 + Math.random() * 0.12);
  }

  // Particles update
  if (nozzleData.particles && nozzleData.pPositions && nozzleData.pVelocities) {
    const posArr = nozzleData.pPositions;
    const vels = nozzleData.pVelocities;
    for (let i = 0; i < vels.length; i++) {
      const v = vels[i];
      v.life += dt;
      if (v.life >= v.maxLife) {
        v.life = 0;
        posArr[i * 3] = (Math.random() - 0.5) * nozzleData.radius * 0.4;
        posArr[i * 3 + 1] = (Math.random() - 0.5) * nozzleData.radius * 0.4;
        posArr[i * 3 + 2] = -0.05;
      } else {
        posArr[i * 3] += v.vx * dt;
        posArr[i * 3 + 1] += v.vy * dt;
        posArr[i * 3 + 2] += v.vz * dt * (isWep ? 1.4 : 1.0);
      }
    }
    nozzleData.particles.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * Backward compatibility wrapper for createAfterburnerEffect.
 */
export function createAfterburnerEffect(nozzleOffset = [0, 0, 0], nozzleDiameter = 0.85, flameLength = 4.5, modelScale = 1.0) {
  const spec = {
    id: 'nozzle_c',
    position: nozzleOffset,
    radius: nozzleDiameter * 0.5,
    shape: 'circular'
  };
  const cfg = {
    hasAfterburner: true,
    flameLength,
    afterburnerThreshold: 0.85
  };
  return createEngineNozzleVisual(spec, cfg, modelScale);
}

/**
 * Backward compatibility wrapper for updateAfterburner.
 */
export function updateAfterburner(abData, throttle, isWep, dt = 0.016) {
  return updateEngineNozzleVisual(abData, throttle, isWep, dt);
}
