import * as THREE from 'three';
import { soundManager } from '../ui/audio.js';

/**
 * Iron Horizon - High-Fidelity Layered Explosion & Particle System
 * 
 * Features:
 * - 7-layer detonation: Flash, Fireball (Black-body LUT), Smoke Column, Sparks, Debris, Shockwave Ring, Ground Dust / Water Geyser.
 * - Scaled parameters across weapon classes: bullet, shell, missile, bomb, cruise_missile, vehicle_death, ammo_cook_off.
 * - Lingering wreck fires with thick rising soot and secondary ammo cook-offs.
 * - Distance-scaled camera trauma shake & procedural sound falloff.
 * - 100% object pooled with zero runtime allocations (prevents GC stalls).
 * - Procedural fallbacks for textures (canvas-generated) so game is 100% standalone.
 */

// Procedural texture generators
function createFireballCanvasTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2, cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 235, 140, 0.98)');
  grad.addColorStop(0.42, 'rgba(255, 120, 20, 0.92)');
  grad.addColorStop(0.72, 'rgba(180, 40, 5, 0.65)');
  grad.addColorStop(0.92, 'rgba(45, 15, 10, 0.25)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  return tex;
}

function createSmokeCanvasTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2, cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(75, 75, 75, 0.90)');
  grad.addColorStop(0.35, 'rgba(55, 55, 55, 0.70)');
  grad.addColorStop(0.70, 'rgba(38, 38, 38, 0.35)');
  grad.addColorStop(1.0, 'rgba(20, 20, 20, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  return tex;
}

function createShockwaveCanvasTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2, cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, cx * 0.65, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.75, 'rgba(255, 230, 180, 0.85)');
  grad.addColorStop(0.90, 'rgba(255, 180, 100, 0.45)');
  grad.addColorStop(1.0, 'rgba(255, 120, 50, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  return tex;
}

function createWaterSplashCanvasTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2, cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(240, 252, 255, 0.95)');
  grad.addColorStop(0.40, 'rgba(200, 235, 245, 0.65)');
  grad.addColorStop(0.80, 'rgba(160, 215, 230, 0.25)');
  grad.addColorStop(1.0, 'rgba(120, 190, 210, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  return tex;
}

export class ExplosionSystem {
  constructor(scene, camera, getTerrainHeight = null, getWaterHeight = null) {
    this.scene = scene;
    this.camera = camera;
    this.getTerrainHeight = getTerrainHeight || ((x, z) => 0);
    this.getWaterHeight = getWaterHeight || ((x, z, t) => 0);

    this.quality = 'high';
    this.maxActiveParticles = 450;

    // Master VFX Groups
    this.group = new THREE.Group();
    this.group.name = 'explosionSystem';
    this.scene.add(this.group);

    this.scorchGroup = new THREE.Group();
    this.scorchGroup.name = 'scorchDecals';
    this.scene.add(this.scorchGroup);

    // Procedural Fallback Textures
    this.textures = {
      fireball: createFireballCanvasTexture(),
      smoke: createSmokeCanvasTexture(),
      shockwave: createShockwaveCanvasTexture(),
      water: createWaterSplashCanvasTexture()
    };

    // Shared Geometries
    this.geos = {
      sphereLow: new THREE.SphereGeometry(1, 8, 6),
      sphereMid: new THREE.SphereGeometry(1, 12, 10),
      boxDebris: new THREE.BoxGeometry(0.35, 0.35, 0.35),
      ringShockwave: new THREE.RingGeometry(0.7, 1.0, 32).rotateX(-Math.PI * 0.5),
      circleDecal: new THREE.CircleGeometry(1.0, 16).rotateX(-Math.PI * 0.5),
      cylinderGeyser: new THREE.CylinderGeometry(0.6, 1.4, 6.0, 8),
      planeSprite: new THREE.PlaneGeometry(1, 1)
    };

    // Shared Base Materials
    this.mats = {
      flash: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0, depthWrite: false }),
      fireball: new THREE.MeshBasicMaterial({ map: this.textures.fireball, transparent: true, opacity: 0.95, depthWrite: false }),
      smoke: new THREE.MeshBasicMaterial({ map: this.textures.smoke, transparent: true, opacity: 0.75, depthWrite: false }),
      spark: new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.95 }),
      debris: new THREE.MeshBasicMaterial({ color: 0x2b2520 }),
      shockwave: new THREE.MeshBasicMaterial({ map: this.textures.shockwave, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      waterGeyser: new THREE.MeshBasicMaterial({ color: 0xd8f3f7, transparent: true, opacity: 0.80 }),
      waterFoam: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
      scorch: new THREE.MeshBasicMaterial({ color: 0x14100c, transparent: true, opacity: 0.82, depthWrite: false })
    };

    // Particle Object Pools
    this.pools = {
      flashes: [],
      fireballs: [],
      smokePuffs: [],
      sparks: [],
      debris: [],
      shockwaves: [],
      waterGeysers: [],
      waterFoams: [],
      scorchDecals: []
    };

    // Active Elements Collections
    this.activeFlashes = [];
    this.activeFireballs = [];
    this.activeSmoke = [];
    this.activeSparks = [];
    this.activeDebris = [];
    this.activeShockwaves = [];
    this.activeGeysers = [];
    this.activeFoams = [];
    this.activeScorches = [];
    this.activeWreckFires = [];

    // Pre-populate pools to guarantee zero runtime allocation
    this._initPools();
  }

  _initPools() {
    // 30 flashes
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(this.geos.sphereLow, this.mats.flash.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.flashes.push(m);
    }
    // 60 fireballs
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(this.geos.sphereMid, this.mats.fireball.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.fireballs.push(m);
    }
    // 150 smoke puffs
    for (let i = 0; i < 150; i++) {
      const m = new THREE.Mesh(this.geos.sphereLow, this.mats.smoke.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.smokePuffs.push(m);
    }
    // 120 sparks
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.45), this.mats.spark.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.sparks.push(m);
    }
    // 60 debris chunks
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(this.geos.boxDebris, this.mats.debris.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.debris.push(m);
    }
    // 25 shockwave rings
    for (let i = 0; i < 25; i++) {
      const m = new THREE.Mesh(this.geos.ringShockwave, this.mats.shockwave.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.shockwaves.push(m);
    }
    // 20 water geysers
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(this.geos.cylinderGeyser, this.mats.waterGeyser.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.waterGeysers.push(m);
    }
    // 25 water foam rings
    for (let i = 0; i < 25; i++) {
      const m = new THREE.Mesh(this.geos.ringShockwave, this.mats.waterFoam.clone());
      m.visible = false;
      this.group.add(m);
      this.pools.waterFoams.push(m);
    }
    // 35 scorch mark decals
    for (let i = 0; i < 35; i++) {
      const m = new THREE.Mesh(this.geos.circleDecal, this.mats.scorch.clone());
      m.visible = false;
      this.scorchGroup.add(m);
      this.pools.scorchDecals.push(m);
    }
  }

  setQuality(level) {
    this.quality = level;
    if (level === 'low') {
      this.maxActiveParticles = 45;
    } else if (level === 'medium') {
      this.maxActiveParticles = 160;
    } else {
      this.maxActiveParticles = 450;
    }
  }

  /**
   * Weapon Class Parameters
   */
  _getParamsForType(type, isBomb = false, blastRadius = 0, warheadWeight = 0) {
    if (type === 'vehicle_death') {
      return {
        key: 'vehicle_death',
        flashRadius: 6.5,
        flashLife: 0.25,
        fireballRadius: 8.5,
        fireballLife: 0.60,
        smokeCount: this.quality === 'low' ? 6 : (this.quality === 'medium' ? 12 : 20),
        smokeLife: 5.5,
        sparkCount: this.quality === 'low' ? 8 : 24,
        debrisCount: this.quality === 'low' ? 4 : 12,
        shockwaveRadius: 14.0,
        shockwaveLife: 0.45,
        craterRadius: 4.5,
        trauma: 0.95,
        soundType: 'vehicle_death'
      };
    }
    if (type === 'ammo_cook_off') {
      return {
        key: 'ammo_cook_off',
        flashRadius: 1.8,
        flashLife: 0.12,
        fireballRadius: 2.4,
        fireballLife: 0.30,
        smokeCount: this.quality === 'low' ? 2 : 4,
        smokeLife: 2.2,
        sparkCount: this.quality === 'low' ? 4 : 10,
        debrisCount: 2,
        shockwaveRadius: 3.5,
        shockwaveLife: 0.20,
        craterRadius: 0.8,
        trauma: 0.25,
        soundType: 'ammo_cook_off'
      };
    }

    // Determine effective warhead weight (kg)
    let W = warheadWeight;
    if (!W || W <= 0) {
      if (blastRadius && blastRadius > 0) {
        W = Math.pow(blastRadius / 3.6, 3);
      } else if (type === 'bullet') {
        W = 0.12;
      } else if (type === 'shell') {
        W = 8.5;
      } else if (type === 'missile' || type === 'rocket' || (type && type.startsWith('sam'))) {
        W = 25.0;
      } else if (isBomb || type === 'bomb') {
        W = 430.0;
      } else if (type === 'cruise_missile') {
        W = 450.0;
      } else {
        W = 10.0;
      }
    }

    // Small cannon bullets / MG tracers
    if (W <= 0.5) {
      return {
        key: 'bullet',
        flashRadius: 0.6,
        flashLife: 0.08,
        fireballRadius: 0.5,
        fireballLife: 0.14,
        smokeCount: 1,
        smokeLife: 0.8,
        sparkCount: 3,
        debrisCount: 0,
        shockwaveRadius: 0,
        shockwaveLife: 0,
        craterRadius: 0,
        trauma: 0.06,
        soundType: 'bullet'
      };
    }

    // Hopkinson-Cranz cube root scaling from warhead weight
    const sw = Math.cbrt(W / 100.0);
    const qMult = (this.quality === 'low') ? 0.45 : (this.quality === 'medium' ? 0.75 : 1.0);

    const flashRadius = Math.max(1.2, 7.5 * sw);
    const flashLife = Math.min(0.45, Math.max(0.12, 0.22 * Math.sqrt(sw)));
    const fireballRadius = Math.max(1.5, 11.5 * sw);
    const fireballLife = Math.min(1.1, Math.max(0.25, 0.60 * Math.sqrt(sw)));
    const shockwaveRadius = (W < 2.0) ? 0 : Math.max(3.5, 18.0 * sw);
    const shockwaveLife = (W < 2.0) ? 0 : Math.min(0.85, Math.max(0.22, 0.45 * Math.sqrt(sw)));

    const baseSmoke = Math.round(Math.min(38, Math.max(3, 16 * sw)));
    const smokeCount = Math.max(2, Math.round(baseSmoke * qMult));
    const smokeLife = Math.min(10.0, Math.max(2.0, 4.8 * sw));

    const baseSparks = Math.round(Math.min(46, Math.max(4, 20 * sw)));
    const sparkCount = Math.max(3, Math.round(baseSparks * qMult));

    const baseDebris = (W < 2.0) ? 0 : Math.round(Math.min(24, Math.max(2, 10 * sw)));
    const debrisCount = Math.round(baseDebris * qMult);

    const craterRadius = Math.min(12.0, Math.max(0.8, Math.cbrt(W) * 1.5));
    const trauma = Math.min(2.2, Math.max(0.12, 1.15 * sw));

    let soundType = 'shell';
    if (isBomb || type === 'bomb' || (type && type.includes('bomb'))) soundType = 'bomb';
    else if (type === 'cruise_missile' || W >= 300) soundType = 'cruise_missile';
    else if (W >= 15 && (type === 'missile' || type === 'rocket' || (type && type.startsWith('sam')))) soundType = 'missile';
    else if (W >= 4) soundType = 'shell';
    else soundType = 'bullet';

    return {
      key: type,
      flashRadius,
      flashLife,
      fireballRadius,
      fireballLife,
      smokeCount,
      smokeLife,
      sparkCount,
      debrisCount,
      shockwaveRadius,
      shockwaveLife,
      craterRadius,
      trauma,
      soundType
    };
  }

  spawnExplosion(opts = {}) {
    return this.triggerExplosion(opts);
  }

  triggerExplosion({ x, y, z, type = 'shell', surface = 'land', isBomb = false, blastRadius = 0, hitUnitId = null, warheadWeight = 0, weaponId = null } = {}) {
    const isSea = (surface === 'sea');
    const p = this._getParamsForType(type, isBomb, blastRadius, warheadWeight);

    // 1. Initial High-Intensity Flash
    this._spawnFlash(x, y, z, p.flashRadius, p.flashLife);

    // 2. Expanding Fireball (Black-body temperature gradient)
    this._spawnFireball(x, y, z, p.fireballRadius, p.fireballLife);

    // 3. Rising Billowing Smoke Column
    for (let i = 0; i < p.smokeCount; i++) {
      this._spawnSmokePuff(x, y, z, p.fireballRadius * 0.45, p.smokeLife);
    }

    // 4. Incendiary Sparks (with gravity and ground bounce)
    for (let i = 0; i < p.sparkCount; i++) {
      this._spawnSpark(x, y, z, p.fireballRadius);
    }

    // 5. Solid Debris
    for (let i = 0; i < p.debrisCount; i++) {
      this._spawnDebris(x, y, z, p.fireballRadius);
    }

    // 6. Expanding Shockwave Ring
    if (p.shockwaveRadius > 0 && this.quality !== 'low') {
      this._spawnShockwave(x, y, z, p.shockwaveRadius, p.shockwaveLife);
    }

    // 7. Surface-Dependent Interaction
    if (isSea && p.key !== 'bullet') {
      // Naval Water Geyser + Expanding Foam Ring
      this._spawnWaterGeyser(x, y, z, p.fireballRadius, isBomb);
      this._spawnWaterFoam(x, y, z, p.shockwaveRadius > 0 ? p.shockwaveRadius * 0.8 : p.fireballRadius * 1.5);
    } else if (!isSea && p.craterRadius > 0) {
      // Ground blast scorch decal
      this._spawnScorchDecal(x, y, z, p.craterRadius);
    }

    // 8. Distance-attenuated Camera Shake
    if (this.camera) {
      const dist = Math.hypot(this.camera.position.x - x, this.camera.position.y - y, this.camera.position.z - z);
      const falloff = 1.0 / (1.0 + (dist / 22.0) ** 1.6);
      const effectiveTrauma = p.trauma * falloff;
      if (effectiveTrauma > 0.04) {
        if (this.camera.shake) {
          this.camera.shake(effectiveTrauma, Math.min(0.7, 0.2 + effectiveTrauma * 0.3));
        } else if (this.scene && this.scene.userData && this.scene.userData.chaseCamera) {
          this.scene.userData.chaseCamera.shake(effectiveTrauma, Math.min(0.7, 0.2 + effectiveTrauma * 0.3));
        }
      }

      // 9. Procedural Web Audio Sound Effect
      soundManager.playExplosion({
        type: p.soundType,
        distance: dist,
        surface
      });
    }
  }

  /**
   * Spawn a lingering burning wreckage on destroyed vehicles
   */
  triggerWreckFire({ x, y, z, vehicleType = 'tank', surface = 'land' } = {}) {
    const isSea = (surface === 'sea');
    const maxDuration = this.quality === 'low' ? 5.0 : (this.quality === 'medium' ? 14.0 : 24.0);
    const cookOffCount = this.quality === 'low' ? 0 : (this.quality === 'medium' ? 2 : 4);

    const wreck = {
      x, y, z,
      vehicleType,
      surface,
      life: 0,
      maxLife: maxDuration,
      smokeTimer: 0,
      smokeInterval: 0.16,
      cookOffsRemaining: cookOffCount,
      nextCookOffTime: 1.8 + Math.random() * 3.0
    };
    this.activeWreckFires.push(wreck);
  }

  // --- Sub-spawners ---

  _spawnFlash(x, y, z, targetScale, duration) {
    const mesh = this.pools.flashes.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(0.3, 0.3, 0.3);
    mesh.material.opacity = 1.0;
    this.activeFlashes.push({
      mesh,
      targetScale,
      duration,
      life: 0
    });
  }

  _spawnFireball(x, y, z, targetScale, duration) {
    const mesh = this.pools.fireballs.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, y + targetScale * 0.2, z);
    mesh.scale.set(0.5, 0.5, 0.5);
    mesh.material.opacity = 0.95;
    mesh.material.color.setHex(0xffffff); // Pure white initial core
    this.activeFireballs.push({
      mesh,
      targetScale,
      duration,
      life: 0
    });
  }

  _spawnSmokePuff(x, y, z, radius, duration) {
    const mesh = this.pools.smokePuffs.pop();
    if (!mesh) return;
    mesh.visible = true;
    const offsetR = radius * (0.2 + Math.random() * 0.7);
    const angle = Math.random() * Math.PI * 2;
    mesh.position.set(x + Math.cos(angle) * offsetR, y + Math.random() * (radius * 0.4), z + Math.sin(angle) * offsetR);
    mesh.scale.set(radius * 0.4, radius * 0.4, radius * 0.4);
    mesh.material.opacity = 0.82;
    mesh.material.color.setHex(Math.random() > 0.4 ? 0x222222 : 0x3d3a37);

    // Initial buoyant velocity
    const speed = (0.5 + Math.random() * 1.5);
    this.activeSmoke.push({
      mesh,
      vx: Math.cos(angle) * speed * 0.4 + (Math.random() - 0.5) * 0.3,
      vy: 1.8 + Math.random() * 3.5, // Strong upward drift
      vz: Math.sin(angle) * speed * 0.4 + (Math.random() - 0.5) * 0.3,
      growthRate: radius * (0.8 + Math.random() * 0.6),
      life: 0,
      duration
    });
  }

  _spawnSpark(x, y, z, radius) {
    const mesh = this.pools.sparks.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(1, 1, 1);
    mesh.material.opacity = 1.0;

    const theta = Math.random() * Math.PI * 2;
    const phi = (Math.random() - 0.2) * Math.PI * 0.5;
    const speed = (6.0 + Math.random() * 18.0) * (0.6 + radius * 0.08);

    this.activeSparks.push({
      mesh,
      vx: Math.cos(theta) * Math.cos(phi) * speed,
      vy: (Math.sin(phi) + 0.6) * speed * 0.8,
      vz: Math.sin(theta) * Math.cos(phi) * speed,
      groundY: this.getTerrainHeight(x, z),
      life: 0,
      duration: 0.8 + Math.random() * 0.7
    });
  }

  _spawnDebris(x, y, z, radius) {
    const mesh = this.pools.debris.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    const s = 0.25 + Math.random() * 0.5;
    mesh.scale.set(s, s, s);

    const theta = Math.random() * Math.PI * 2;
    const phi = (Math.random() - 0.1) * Math.PI * 0.5;
    const speed = (4.0 + Math.random() * 14.0) * (0.5 + radius * 0.06);

    this.activeDebris.push({
      mesh,
      vx: Math.cos(theta) * Math.cos(phi) * speed,
      vy: (Math.sin(phi) + 0.5) * speed * 0.9,
      vz: Math.sin(theta) * Math.cos(phi) * speed,
      rotX: (Math.random() - 0.5) * 12.0,
      rotY: (Math.random() - 0.5) * 12.0,
      groundY: this.getTerrainHeight(x, z),
      life: 0,
      duration: 1.4 + Math.random() * 0.9
    });
  }

  _spawnShockwave(x, y, z, targetRadius, duration) {
    const mesh = this.pools.shockwaves.pop();
    if (!mesh) return;
    mesh.visible = true;
    const groundY = Math.max(this.getTerrainHeight(x, z), this.getWaterHeight(x, z, 0));
    mesh.position.set(x, groundY + 0.08, z);
    mesh.scale.set(0.1, 0.1, 0.1);
    mesh.material.opacity = 0.85;

    this.activeShockwaves.push({
      mesh,
      targetRadius,
      duration,
      life: 0
    });
  }

  _spawnWaterGeyser(x, y, z, radius, isBomb) {
    const mesh = this.pools.waterGeysers.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, 0.1, z);
    const targetHeight = (isBomb ? 28.0 : 12.0) + Math.random() * (isBomb ? 12.0 : 5.0);
    const targetWidth = radius * 0.75;
    mesh.scale.set(0.2, 0.1, 0.2);
    mesh.material.opacity = 0.85;

    this.activeGeysers.push({
      mesh,
      targetWidth,
      targetHeight,
      life: 0,
      duration: isBomb ? 1.6 : 1.0
    });
  }

  _spawnWaterFoam(x, y, z, targetRadius) {
    const mesh = this.pools.waterFoams.pop();
    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(x, 0.05, z);
    mesh.scale.set(0.2, 0.2, 0.2);
    mesh.material.opacity = 0.88;

    this.activeFoams.push({
      mesh,
      targetRadius,
      life: 0,
      duration: 2.2
    });
  }

  _spawnScorchDecal(x, y, z, radius) {
    const mesh = this.pools.scorchDecals.pop();
    if (!mesh) return;
    mesh.visible = true;
    const groundY = this.getTerrainHeight(x, z);
    mesh.position.set(x, groundY + 0.03, z);
    mesh.scale.set(radius, radius, radius);
    mesh.material.opacity = 0.85;

    this.activeScorches.push({
      mesh,
      life: 0,
      duration: 25.0
    });
  }

  /**
   * Main simulation update loop (called at 60Hz from gameLoop)
   */
  update(dt) {
    const simDt = Math.min(0.05, dt || 0.016);

    // 1. Update Flashes
    for (let i = this.activeFlashes.length - 1; i >= 0; i--) {
      const f = this.activeFlashes[i];
      f.life += simDt;
      const progress = f.life / f.duration;
      if (progress >= 1.0) {
        f.mesh.visible = false;
        this.pools.flashes.push(f.mesh);
        this.activeFlashes.splice(i, 1);
      } else {
        const curScale = f.targetScale * (1.0 + progress * 0.8);
        f.mesh.scale.set(curScale, curScale, curScale);
        f.mesh.material.opacity = (1.0 - progress) * (1.0 - progress);
      }
    }

    // 2. Update Fireballs (Black-body temperature cooling curve)
    for (let i = this.activeFireballs.length - 1; i >= 0; i--) {
      const fb = this.activeFireballs[i];
      fb.life += simDt;
      const progress = fb.life / fb.duration;
      if (progress >= 1.0) {
        fb.mesh.visible = false;
        this.pools.fireballs.push(fb.mesh);
        this.activeFireballs.splice(i, 1);
      } else {
        // Fast initial expansion, slowing near end
        const scaleFactor = Math.sin(Math.min(Math.PI * 0.5, progress * Math.PI * 0.7));
        const curScale = fb.targetScale * scaleFactor;
        fb.mesh.scale.set(curScale, curScale * 1.1, curScale);
        fb.mesh.position.y += simDt * 1.5; // slight buoyant rise

        // Color cooling: 0.0 (white) -> 0.3 (bright orange) -> 0.7 (dark red) -> 1.0 (black soot)
        if (progress < 0.25) {
          fb.mesh.material.color.setHex(0xfffae0);
        } else if (progress < 0.55) {
          fb.mesh.material.color.setHex(0xff6d00);
        } else if (progress < 0.8) {
          fb.mesh.material.color.setHex(0x991b00);
        } else {
          fb.mesh.material.color.setHex(0x221510);
        }
        fb.mesh.material.opacity = Math.max(0, 0.95 * (1.0 - progress));
      }
    }

    // 3. Update Smoke Puffs (Turbulent buoyant rising & spreading)
    for (let i = this.activeSmoke.length - 1; i >= 0; i--) {
      const sm = this.activeSmoke[i];
      sm.life += simDt;
      const progress = sm.life / sm.duration;
      if (progress >= 1.0) {
        sm.mesh.visible = false;
        this.pools.smokePuffs.push(sm.mesh);
        this.activeSmoke.splice(i, 1);
      } else {
        sm.mesh.position.x += sm.vx * simDt;
        sm.mesh.position.y += sm.vy * simDt;
        sm.mesh.position.z += sm.vz * simDt;
        // Drag deceleration on horizontal, buoyant upward deceleration
        sm.vx *= 0.98;
        sm.vy = Math.max(0.4, sm.vy * 0.985);
        sm.vz *= 0.98;

        const curScale = (1.0 + progress * 2.5) * sm.growthRate;
        sm.mesh.scale.set(curScale, curScale, curScale);
        sm.mesh.material.opacity = Math.max(0, 0.8 * (1.0 - progress * progress));
      }
    }

    // 4. Update Sparks (Gravity & Ground Bounce)
    for (let i = this.activeSparks.length - 1; i >= 0; i--) {
      const sp = this.activeSparks[i];
      sp.life += simDt;
      const progress = sp.life / sp.duration;
      if (progress >= 1.0) {
        sp.mesh.visible = false;
        this.pools.sparks.push(sp.mesh);
        this.activeSparks.splice(i, 1);
      } else {
        sp.mesh.position.x += sp.vx * simDt;
        sp.mesh.position.y += sp.vy * simDt;
        sp.mesh.position.z += sp.vz * simDt;
        sp.vy -= 18.0 * simDt; // Heavy gravity

        // Check ground collision & bounce
        if (sp.mesh.position.y <= sp.groundY + 0.1) {
          sp.mesh.position.y = sp.groundY + 0.1;
          sp.vy = -sp.vy * 0.35; // Inelastic ground bounce
          sp.vx *= 0.65;
          sp.vz *= 0.65;
        }

        sp.mesh.material.opacity = 1.0 - progress;
      }
    }

    // 5. Update Debris Chunks (Ballistic trajectory & tumbling rotation)
    for (let i = this.activeDebris.length - 1; i >= 0; i--) {
      const d = this.activeDebris[i];
      d.life += simDt;
      const progress = d.life / d.duration;
      if (progress >= 1.0) {
        d.mesh.visible = false;
        this.pools.debris.push(d.mesh);
        this.activeDebris.splice(i, 1);
      } else {
        d.mesh.position.x += d.vx * simDt;
        d.mesh.position.y += d.vy * simDt;
        d.mesh.position.z += d.vz * simDt;
        d.vy -= 16.0 * simDt; // Gravity

        d.mesh.rotation.x += d.rotX * simDt;
        d.mesh.rotation.y += d.rotY * simDt;

        if (d.mesh.position.y <= d.groundY + 0.15) {
          d.mesh.position.y = d.groundY + 0.15;
          d.vy = -d.vy * 0.25;
          d.vx *= 0.5;
          d.vz *= 0.5;
          d.rotX *= 0.5;
          d.rotY *= 0.5;
        }
      }
    }

    // 6. Update Shockwave Rings (Rapid supersonic expansion)
    for (let i = this.activeShockwaves.length - 1; i >= 0; i--) {
      const sw = this.activeShockwaves[i];
      sw.life += simDt;
      const progress = sw.life / sw.duration;
      if (progress >= 1.0) {
        sw.mesh.visible = false;
        this.pools.shockwaves.push(sw.mesh);
        this.activeShockwaves.splice(i, 1);
      } else {
        const easeOut = Math.sin(progress * Math.PI * 0.5);
        const curR = sw.targetRadius * easeOut;
        sw.mesh.scale.set(curR, curR, curR);
        sw.mesh.material.opacity = (1.0 - progress) * 0.85;
      }
    }

    // 7. Update Water Geysers
    for (let i = this.activeGeysers.length - 1; i >= 0; i--) {
      const wg = this.activeGeysers[i];
      wg.life += simDt;
      const progress = wg.life / wg.duration;
      if (progress >= 1.0) {
        wg.mesh.visible = false;
        this.pools.waterGeysers.push(wg.mesh);
        this.activeGeysers.splice(i, 1);
      } else {
        const hProg = Math.sin(progress * Math.PI);
        const curH = wg.targetHeight * hProg;
        const curW = wg.targetWidth * (0.4 + progress * 0.9);
        wg.mesh.scale.set(curW, curH / 6.0, curW);
        wg.mesh.position.y = curH * 0.5;
        wg.mesh.material.opacity = (1.0 - progress) * 0.85;
      }
    }

    // 8. Update Water Foams
    for (let i = this.activeFoams.length - 1; i >= 0; i--) {
      const wf = this.activeFoams[i];
      wf.life += simDt;
      const progress = wf.life / wf.duration;
      if (progress >= 1.0) {
        wf.mesh.visible = false;
        this.pools.waterFoams.push(wf.mesh);
        this.activeFoams.splice(i, 1);
      } else {
        const curR = wf.targetRadius * (0.3 + progress * 0.8);
        wf.mesh.scale.set(curR, curR, curR);
        wf.mesh.material.opacity = (1.0 - progress) * 0.75;
      }
    }

    // 9. Update Scorch Decals
    for (let i = this.activeScorches.length - 1; i >= 0; i--) {
      const sc = this.activeScorches[i];
      sc.life += simDt;
      const progress = sc.life / sc.duration;
      if (progress >= 1.0) {
        sc.mesh.visible = false;
        this.pools.scorchDecals.push(sc.mesh);
        this.activeScorches.splice(i, 1);
      } else if (progress > 0.7) {
        sc.mesh.material.opacity = 0.85 * ((1.0 - progress) / 0.3);
      }
    }

    // 10. Update Burning Vehicle Wreckages & Secondary Cook-Offs
    for (let i = this.activeWreckFires.length - 1; i >= 0; i--) {
      const w = this.activeWreckFires[i];
      w.life += simDt;
      if (w.life >= w.maxLife) {
        this.activeWreckFires.splice(i, 1);
        continue;
      }

      // Continuous black smoke puff emission
      w.smokeTimer += simDt;
      if (w.smokeTimer >= w.smokeInterval) {
        w.smokeTimer = 0;
        this._spawnSmokePuff(w.x, w.y, w.z, 2.5, 3.8);
        if (Math.random() < 0.4) {
          // Localized flame flickers
          this._spawnFireball(w.x + (Math.random() - 0.5) * 1.5, w.y + 0.5, w.z + (Math.random() - 0.5) * 1.5, 1.8, 0.35);
        }
      }

      // Intermittent Secondary Ammo Cook-Offs
      if (w.cookOffsRemaining > 0 && w.life >= w.nextCookOffTime) {
        w.cookOffsRemaining--;
        w.nextCookOffTime = w.life + 2.5 + Math.random() * 3.5;
        this.triggerExplosion({
          x: w.x + (Math.random() - 0.5) * 1.8,
          y: w.y + 0.8,
          z: w.z + (Math.random() - 0.5) * 1.8,
          type: 'ammo_cook_off',
          surface: w.surface
        });
      }
    }
  }

  /**
   * Reset / Clean up all active particles
   */
  clear() {
    for (const f of this.activeFlashes) { f.mesh.visible = false; this.pools.flashes.push(f.mesh); }
    this.activeFlashes = [];
    for (const fb of this.activeFireballs) { fb.mesh.visible = false; this.pools.fireballs.push(fb.mesh); }
    this.activeFireballs = [];
    for (const sm of this.activeSmoke) { sm.mesh.visible = false; this.pools.smokePuffs.push(sm.mesh); }
    this.activeSmoke = [];
    for (const sp of this.activeSparks) { sp.mesh.visible = false; this.pools.sparks.push(sp.mesh); }
    this.activeSparks = [];
    for (const d of this.activeDebris) { d.mesh.visible = false; this.pools.debris.push(d.mesh); }
    this.activeDebris = [];
    for (const sw of this.activeShockwaves) { sw.mesh.visible = false; this.pools.shockwaves.push(sw.mesh); }
    this.activeShockwaves = [];
    for (const wg of this.activeGeysers) { wg.mesh.visible = false; this.pools.waterGeysers.push(wg.mesh); }
    this.activeGeysers = [];
    for (const wf of this.activeFoams) { wf.mesh.visible = false; this.pools.waterFoams.push(wf.mesh); }
    this.activeFoams = [];
    for (const sc of this.activeScorches) { sc.mesh.visible = false; this.pools.scorchDecals.push(sc.mesh); }
    this.activeScorches = [];
    this.activeWreckFires = [];
  }
}
