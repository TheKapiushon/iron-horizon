import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/**
 * Creates procedural soft sun glare disc texture with warm corona and outer glow.
 */
function createSunGlareTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;

  // Multi-tier radial gradient: bright core, intense inner halo, soft diffuse corona
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.12, 'rgba(255, 250, 220, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 220, 160, 0.65)');
  grad.addColorStop(0.55, 'rgba(255, 180, 100, 0.25)');
  grad.addColorStop(0.85, 'rgba(255, 150, 80, 0.06)');
  grad.addColorStop(1.0, 'rgba(255, 140, 60, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Creates procedural luminous moon disk texture with cool silver-blue corona.
 */
function createMoonTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;

  // Outer atmospheric silver glow
  const glowGrad = ctx.createRadialGradient(cx, cy, 32, cx, cy, cx);
  glowGrad.addColorStop(0.0, 'rgba(215, 235, 255, 0.85)');
  glowGrad.addColorStop(0.35, 'rgba(165, 205, 250, 0.45)');
  glowGrad.addColorStop(0.70, 'rgba(110, 165, 235, 0.15)');
  glowGrad.addColorStop(1.0, 'rgba(60, 110, 200, 0.0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, size, size);

  // Sharp bright lunar core
  const moonGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 36);
  moonGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  moonGrad.addColorStop(0.80, 'rgba(235, 245, 255, 0.92)');
  moonGrad.addColorStop(1.0, 'rgba(190, 220, 250, 0.0)');
  ctx.fillStyle = moonGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  return texture;
}

/**
 * Creates celestial star field sphere for realistic night skies.
 */
function createStarField(radius = 4200, count = 1800) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const starPalettes = [
    new THREE.Color(0xffffff), // Pure white
    new THREE.Color(0xdbe9ff), // Pale blue-white
    new THREE.Color(0xfff1dc), // Warm gold
    new THREE.Color(0xbcdcff)  // Cold azure
  ];

  for (let i = 0; i < count; i++) {
    // Upper hemisphere distribution with gradual fade towards horizon
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08); // Keep above horizon

    const x = radius * Math.sin(phi) * Math.cos(theta);
    const y = radius * Math.cos(phi);
    const z = radius * Math.sin(phi) * Math.sin(theta);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const col = starPalettes[Math.floor(Math.random() * starPalettes.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    sizes[i] = 1.2 + Math.random() * 2.4;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 }
    },
    vertexShader: `
      attribute float size;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;

      void main() {
        vColor = color;
        // Pseudo-random twinkle frequency based on position hash
        float hash = sin(dot(position.xyz, vec3(12.9898, 78.233, 45.164))) * 43758.5453;
        vTwinkle = 0.65 + 0.35 * sin(uTime * 3.0 + hash);

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (280.0 / -mvPosition.z) * vTwinkle;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uOpacity;

      void main() {
        if (uOpacity <= 0.01) discard;
        // Circular soft star point
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.05, d) * uOpacity * vTwinkle;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geometry, material);
  return { mesh: points, material };
}

/**
 * Physically-plausible atmospheric sky model (Preetham / Hosek-Wilkie)
 * with dynamic sun disk glare, realistic horizon haze, and nighttime starfield.
 */
export function createPhysicalSky(sunPosition) {
  const group = new THREE.Group();
  group.name = 'skyAtmosphereGroup';

  // 1. Preetham Sky Dome
  const sky = new Sky();
  sky.scale.setScalar(4500);
  group.add(sky);

  const uniforms = sky.material.uniforms;
  uniforms['turbidity'].value = 6.5;
  uniforms['rayleigh'].value = 1.4;
  uniforms['mieCoefficient'].value = 0.0035;
  uniforms['mieDirectionalG'].value = 0.82;

  const sunDir = (sunPosition ? sunPosition.clone() : new THREE.Vector3(65, 95, 45)).normalize();
  uniforms['sunPosition'].value.copy(sunDir);

  // 2. Realistic Sun Glare Disk
  const glareGeo = new THREE.PlaneGeometry(380, 380);
  const glareTex = createSunGlareTexture();
  const glareMat = new THREE.MeshBasicMaterial({
    map: glareTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const sunGlareMesh = new THREE.Mesh(glareGeo, glareMat);
  sunGlareMesh.position.copy(sunDir).multiplyScalar(3800);
  sunGlareMesh.lookAt(0, 0, 0);
  group.add(sunGlareMesh);

  // 2b. Realistic Moon Disk for Night Sky
  const moonGeo = new THREE.PlaneGeometry(280, 280);
  const moonTex = createMoonTexture();
  const moonMat = new THREE.MeshBasicMaterial({
    map: moonTex,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.visible = false;
  group.add(moonMesh);

  // 3. Night Starfield
  const starField = createStarField(4200, 1800);
  group.add(starField.mesh);

  return {
    mesh: group,
    sky,
    sunGlareMesh,
    moonMesh,
    starField,
    updateSun: (pos) => {
      const dir = pos.clone().normalize();
      uniforms['sunPosition'].value.copy(dir);
      sunGlareMesh.position.copy(dir).multiplyScalar(3800);
      sunGlareMesh.lookAt(0, 0, 0);

      // Glare fades out if sun dips below horizon
      const sunHeight = dir.y;
      const isNight = sunHeight <= 0.05;
      sunGlareMesh.visible = !isNight;
      if (sunGlareMesh.visible) {
        glareMat.opacity = Math.min(0.92, Math.max(0.0, sunHeight * 1.8));
      }

      // Moon shines brightly during night / late twilight
      moonMesh.visible = isNight;
      if (isNight) {
        const moonDir = new THREE.Vector3(-dir.x, Math.max(0.35, Math.abs(dir.y)), -dir.z).normalize();
        moonMesh.position.copy(moonDir).multiplyScalar(3800);
        moonMesh.lookAt(0, 0, 0);
      }
    },
    applyTimeOfDay: (todConfig) => {
      if (!todConfig) return;
      if (todConfig.skyTurbidity !== undefined) uniforms['turbidity'].value = todConfig.skyTurbidity;
      if (todConfig.skyRayleigh !== undefined) uniforms['rayleigh'].value = todConfig.skyRayleigh;
      if (todConfig.skyMieCoeff !== undefined) uniforms['mieCoefficient'].value = todConfig.skyMieCoeff;
      if (todConfig.skyMieG !== undefined) uniforms['mieDirectionalG'].value = todConfig.skyMieG;
      if (todConfig.starsOpacity !== undefined) {
        starField.material.uniforms.uOpacity.value = todConfig.starsOpacity;
      }
    },
    applyAtmosphere: (todConfig, weatherConfig) => {
      const turbidity = (weatherConfig && weatherConfig.skyTurbidity !== undefined)
        ? weatherConfig.skyTurbidity
        : (todConfig?.skyTurbidity ?? 3.5);
      const rayleigh = (weatherConfig && weatherConfig.skyRayleigh !== undefined)
        ? weatherConfig.skyRayleigh
        : (todConfig?.skyRayleigh ?? 2.0);
      const mieCoeff = (weatherConfig && weatherConfig.skyMieCoeff !== undefined)
        ? weatherConfig.skyMieCoeff
        : (todConfig?.skyMieCoeff ?? 0.0035);
      const mieG = (weatherConfig && weatherConfig.skyMieG !== undefined)
        ? weatherConfig.skyMieG
        : (todConfig?.skyMieG ?? 0.82);

      uniforms['turbidity'].value = turbidity;
      uniforms['rayleigh'].value = rayleigh;
      uniforms['mieCoefficient'].value = mieCoeff;
      uniforms['mieDirectionalG'].value = mieG;

      if (todConfig && todConfig.starsOpacity !== undefined) {
        const starsMult = (weatherConfig && weatherConfig.id && weatherConfig.id !== 'clear' && weatherConfig.id !== 'partly_cloudy') ? 0.15 : 1.0;
        starField.material.uniforms.uOpacity.value = todConfig.starsOpacity * starsMult;
      }
    },
    update: (time, cameraPos) => {
      if (starField && starField.material.uniforms.uTime) {
        starField.material.uniforms.uTime.value = time;
      }
      if (cameraPos) {
        group.position.copy(cameraPos);
      }
    }
  };
}
