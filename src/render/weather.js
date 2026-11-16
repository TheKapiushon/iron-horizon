import * as THREE from 'three';
import { soundManager } from '../ui/audio.js';

/**
 * Iron Horizon - Weather FX System (Stage 7E)
 * Manages Rain Streaks, Wet Surface Darkening, and Storm Lightning & Thunder.
 */
export class WeatherSystem {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;

    this.currentPresetKey = 'clear';
    this.weatherConfig = null;
    this.quality = 'high';

    this.rainGroup = new THREE.Group();
    this.rainGroup.name = 'rainStreaks';
    this.scene.add(this.rainGroup);

    // Rain Particle System
    this.rainCount = 1200;
    this.rainBox = { x: 75, y: 55, z: 75 };
    this._initRainParticles();

    // Lightning State
    this.lightningTimer = 0;
    this.nextLightningInterval = 9.0;
    this.isFlashing = false;
    this.flashDuration = 0;
    this.flashPhase = 0;
    this.baseSunIntensity = 2.3;
    this.baseFogColor = new THREE.Color(0xa6c2dc);

    // Wet Darkening Tracking
    this.wetDarkening = 1.0;
  }

  _initRainParticles() {
    const count = this.rainCount;
    const positions = new Float32Array(count * 6); // 2 vertices per line streak

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * this.rainBox.x;
      const y = Math.random() * this.rainBox.y;
      const z = (Math.random() - 0.5) * this.rainBox.z;

      const streakLen = 1.4 + Math.random() * 0.8;
      // Start vertex
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      // End vertex (downward tilt)
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y - streakLen;
      positions[i * 6 + 5] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: 0xc4e2fa,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainGroup.add(this.rainLines);
  }

  setWeather(presetKey, weatherConfig) {
    this.currentPresetKey = presetKey;
    this.weatherConfig = weatherConfig;

    if (!weatherConfig) return;

    // Start / update environmental audio ambience
    soundManager.startWeatherAmbience(presetKey);

    this.wetDarkening = weatherConfig.wetDarkening !== undefined ? weatherConfig.wetDarkening : 1.0;

    // Rain visibility
    const isRainy = (presetKey === 'rain' || presetKey === 'storm');
    this.rainGroup.visible = (isRainy && this.quality !== 'low');
    if (this.rainLines && this.rainLines.material) {
      if (this.quality === 'low' || !isRainy) {
        this.rainLines.material.opacity = 0.0;
      } else {
        this.rainLines.material.opacity = (presetKey === 'storm' ? 0.48 : 0.35);
      }
    }

    // Reset lightning timers
    this.lightningTimer = 0;
    this.nextLightningInterval = 7.0 + Math.random() * 10.0;
  }

  setQuality(level) {
    this.quality = level;
    if (level === 'low') {
      if (this.rainLines && this.rainLines.material) {
        this.rainLines.material.opacity = 0.0;
      }
      this.rainGroup.visible = false;
    } else {
      this.rainGroup.visible = true;
      if (this.rainLines && this.rainLines.material) {
        const isRainy = (this.currentPresetKey === 'rain' || this.currentPresetKey === 'storm');
        this.rainLines.material.opacity = isRainy ? (this.currentPresetKey === 'storm' ? 0.48 : 0.35) : 0.0;
      }
    }
  }

  update(dt, sunLight, sceneFog) {
    const isRainy = (this.currentPresetKey === 'rain' || this.currentPresetKey === 'storm');
    const isStorm = (this.currentPresetKey === 'storm');

    // 1. Update Falling Rain Streaks
    if (isRainy && this.quality !== 'low' && this.rainLines) {
      const pos = this.rainLines.geometry.attributes.position;
      const count = this.rainCount;
      const camPos = this.camera.position;
      this.rainGroup.position.set(camPos.x, camPos.y, camPos.z);

      const fallSpeed = (isStorm ? 58.0 : 44.0) * dt;
      const windX = (this.weatherConfig?.windDirection?.[0] || 0.707) * (this.weatherConfig?.windSpeed || 1.0) * 12.0 * dt;
      const windZ = (this.weatherConfig?.windDirection?.[1] || 0.707) * (this.weatherConfig?.windSpeed || 1.0) * 12.0 * dt;

      for (let i = 0; i < count; i++) {
        let y1 = pos.getY(i * 2) - fallSpeed;
        let y2 = pos.getY(i * 2 + 1) - fallSpeed;

        let x1 = pos.getX(i * 2) + windX;
        let x2 = pos.getX(i * 2 + 1) + windX;

        let z1 = pos.getZ(i * 2) + windZ;
        let z2 = pos.getZ(i * 2 + 1) + windZ;

        // Wrap particles within rain box
        if (y2 < -this.rainBox.y * 0.5) {
          const resetY = this.rainBox.y * 0.5;
          const streakLen = 1.4 + Math.random() * 0.8;
          y1 = resetY;
          y2 = resetY - streakLen;

          x1 = (Math.random() - 0.5) * this.rainBox.x;
          x2 = x1 + (windX / dt) * 0.035;

          z1 = (Math.random() - 0.5) * this.rainBox.z;
          z2 = z1 + (windZ / dt) * 0.035;
        }

        pos.setY(i * 2, y1);
        pos.setY(i * 2 + 1, y2);
        pos.setX(i * 2, x1);
        pos.setX(i * 2 + 1, x2);
        pos.setZ(i * 2, z1);
        pos.setZ(i * 2 + 1, z2);
      }
      pos.needsUpdate = true;
    }

    // 2. Storm Lightning & Delayed Thunder Simulation
    if (isStorm && this.quality !== 'low' && sunLight) {
      this.lightningTimer += dt;
      if (!this.isFlashing && this.lightningTimer >= this.nextLightningInterval) {
        // Trigger lightning flash
        this.isFlashing = true;
        this.flashDuration = 0.14; // 140ms quick double pulse
        this.flashPhase = 0;
        this.lightningTimer = 0;
        this.nextLightningInterval = 8.0 + Math.random() * 12.0;

        // Delayed distant thunder (0.6 - 1.4 seconds after light flash)
        const thunderDelay = 600 + Math.random() * 800;
        setTimeout(() => {
          if (this.currentPresetKey === 'storm') {
            soundManager.playThunder(0.85 + Math.random() * 0.3);
          }
        }, thunderDelay);
      }

      if (this.isFlashing) {
        this.flashDuration -= dt;
        if (this.flashDuration <= 0) {
          this.isFlashing = false;
          sunLight.intensity = this.baseSunIntensity;
          if (sceneFog) sceneFog.color.copy(this.baseFogColor);
        } else {
          // Double burst flicker curve
          const progress = 1.0 - (this.flashDuration / 0.14);
          const flashCurve = Math.sin(progress * Math.PI * 3.5);
          const flashMult = Math.max(0.0, flashCurve) * 3.8;

          sunLight.intensity = this.baseSunIntensity + flashMult;
          if (sceneFog) {
            sceneFog.color.setHex(flashCurve > 0.3 ? 0xd0e8ff : 0x485868);
          }
        }
      }
    }
  }

  setBaseAtmosphere(sunIntensity, fogColor) {
    this.baseSunIntensity = sunIntensity;
    if (fogColor) this.baseFogColor.copy(fogColor);
  }
}
