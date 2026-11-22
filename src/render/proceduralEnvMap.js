import * as THREE from 'three';

/**
 * Iron Horizon - Procedural PBR Environment Map Generator
 * Generates radiometrically-balanced PMREM environment cubemaps
 * from the celestial sky dome, sun position, and terrain ground bounce.
 * Provides rich IBL (Image-Based Lighting) for all PBR metallic & rough materials.
 */
export class ProceduralEnvMapManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.cache = new Map(); // key -> THREE.Texture
  }

  /**
   * Generates or retrieves a cached PMREM environment map for the given environment state.
   */
  getEnvMap(timeOfDayKey = 'noon', weatherKey = 'clear', todConfig, weatherConfig) {
    const cacheKey = `${timeOfDayKey}_${weatherKey}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    const envTexture = this._generateEquirectEnvMap(timeOfDayKey, weatherKey, todConfig, weatherConfig);
    this.cache.set(cacheKey, envTexture);
    return envTexture;
  }

  _generateEquirectEnvMap(todKey, weatherKey, tod, weather) {
    const width = 1024;
    const height = 512;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // 1. Determine celestial colors per Time of Day
    let zenithHex = '#1a56a6';
    let midSkyHex = '#4a90e2';
    let horizonHex = '#c4daf8';
    let groundZenithHex = '#1c2820';
    let groundHorizonHex = '#4a5548';
    let sunColor = '#ffffff';
    let sunGlowColor = 'rgba(255, 240, 200, 0.6)';
    let sunCoreRadius = 24;
    let sunGlowRadius = 140;

    const sunOffset = tod?.sunOffset || { x: 42, y: 108, z: 34 };
    const sunDir = new THREE.Vector3(sunOffset.x, sunOffset.y, sunOffset.z).normalize();

    switch (todKey) {
      case 'dawn':
        zenithHex = '#203a64';
        midSkyHex = '#4e749c';
        horizonHex = '#f5be8c';
        groundZenithHex = '#1a1816';
        groundHorizonHex = '#4a4036';
        sunColor = '#fff6ea';
        sunGlowColor = 'rgba(255, 180, 110, 0.75)';
        sunCoreRadius = 22;
        sunGlowRadius = 140;
        break;

      case 'morning':
        zenithHex = '#1a52aa';
        midSkyHex = '#4ea0f4';
        horizonHex = '#b4d6f8';
        groundZenithHex = '#1c261a';
        groundHorizonHex = '#404e38';
        sunColor = '#fffaea';
        sunGlowColor = 'rgba(255, 230, 160, 0.65)';
        sunCoreRadius = 26;
        sunGlowRadius = 140;
        break;

      case 'noon':
        zenithHex = '#124ea6';
        midSkyHex = '#4694ea';
        horizonHex = '#bcd8f8';
        groundZenithHex = '#1c2c1c';
        groundHorizonHex = '#3c4c34';
        sunColor = '#ffffff';
        sunGlowColor = 'rgba(255, 250, 230, 0.85)';
        sunCoreRadius = 26;
        sunGlowRadius = 150;
        break;

      case 'afternoon':
        zenithHex = '#184ea0';
        midSkyHex = '#5494e4';
        horizonHex = '#b8d4f4';
        groundZenithHex = '#20281c';
        groundHorizonHex = '#424c36';
        sunColor = '#fff6e0';
        sunGlowColor = 'rgba(255, 220, 150, 0.65)';
        sunCoreRadius = 26;
        sunGlowRadius = 145;
        break;

      case 'dusk':
        zenithHex = '#182848';
        midSkyHex = '#3e4e74';
        horizonHex = '#f0853e';
        groundZenithHex = '#181616';
        groundHorizonHex = '#3e3028';
        sunColor = '#ffe2b8';
        sunGlowColor = 'rgba(255, 120, 50, 0.80)';
        sunCoreRadius = 24;
        sunGlowRadius = 150;
        break;

      case 'night':
        zenithHex = '#040a16';
        midSkyHex = '#081428';
        horizonHex = '#0e1c36';
        groundZenithHex = '#04060a';
        groundHorizonHex = '#0c121c';
        sunColor = '#dbeafe';
        sunGlowColor = 'rgba(140, 180, 240, 0.40)';
        sunCoreRadius = 16;
        sunGlowRadius = 80;
        break;
    }

    // Weather modifications
    if (weatherKey === 'overcast' || weatherKey === 'rain') {
      zenithHex = '#485566';
      midSkyHex = '#6e7e90';
      horizonHex = '#92a2b4';
      groundZenithHex = '#182028';
      groundHorizonHex = '#28323c';
      sunGlowColor = 'rgba(230, 235, 245, 0.25)';
    } else if (weatherKey === 'fog') {
      zenithHex = '#8496a8';
      midSkyHex = '#a4b6c8';
      horizonHex = '#c8d8e8';
      groundZenithHex = '#2c3640';
      groundHorizonHex = '#404c58';
      sunGlowColor = 'rgba(240, 245, 255, 0.20)';
    } else if (weatherKey === 'storm') {
      zenithHex = '#1c2430';
      midSkyHex = '#2a3442';
      horizonHex = '#445060';
      groundZenithHex = '#0c1016';
      groundHorizonHex = '#182028';
      sunGlowColor = 'rgba(180, 200, 220, 0.15)';
    }

    // 2. Render Sky Hemisphere (Top Half: y = 0 to height / 2)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height / 2);
    skyGrad.addColorStop(0.0, zenithHex);
    skyGrad.addColorStop(0.65, midSkyHex);
    skyGrad.addColorStop(1.0, horizonHex);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height / 2);

    // 3. Render Ground Hemisphere (Bottom Half: y = height / 2 to height)
    const groundGrad = ctx.createLinearGradient(0, height / 2, 0, height);
    groundGrad.addColorStop(0.0, groundHorizonHex);
    groundGrad.addColorStop(0.35, groundZenithHex);
    groundGrad.addColorStop(1.0, groundZenithHex);
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, height / 2, width, height / 2);

    // 4. Render Sun / Moon Disk in Equirectangular projection
    // Map Cartesian vector to Equirectangular UV
    // u = 0.5 + atan2(z, x) / (2 * PI)
    // v = 0.5 - asin(y) / PI
    const u = 0.5 + Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2);
    const v = 0.5 - Math.asin(Math.max(-0.999, Math.min(0.999, sunDir.y))) / Math.PI;

    const sunX = u * width;
    const sunY = v * height;

    // Outer Corona Glow
    const coronaGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, sunGlowRadius);
    coronaGrad.addColorStop(0.0, sunColor);
    coronaGrad.addColorStop(0.2, sunGlowColor);
    coronaGrad.addColorStop(0.6, sunGlowColor.replace(/[\d\.]+\)$/, '0.15)'));
    coronaGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = coronaGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunGlowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Intense Solar Core
    const coreGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunCoreRadius);
    coreGrad.addColorStop(0.0, '#ffffff');
    coreGrad.addColorStop(0.7, sunColor);
    coreGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunCoreRadius, 0, Math.PI * 2);
    ctx.fill();

    // 5. Generate Texture and PMREM Target
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;

    const pmremTarget = this.pmremGenerator.fromEquirectangular(texture);
    texture.dispose();

    return pmremTarget.texture;
  }

  dispose() {
    this.cache.forEach(tex => tex.dispose());
    this.cache.clear();
    this.pmremGenerator.dispose();
  }
}
