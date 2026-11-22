import * as THREE from 'three';

/**
 * Iron Horizon - Physically-Inspired Celestial Sky Dome Shader
 * 
 * Features:
 * 1. Smooth Rayleigh atmospheric scattering gradient (vibrant azure zenith -> bright pale horizon).
 * 2. Razor-sharp optical solar disk (angular diameter ~0.53 deg) with a compact Mie corona glow.
 * 3. Crisp nighttime lunar disk with silver-blue corona and procedural twinkling starfield.
 * 4. Outputs pure linear HDR radiance: no premature tonemapping or double-sRGB color distortion.
 * 5. Full elimination of Preetham brown-purple horizon artifacts.
 */

const SkyDomeShader = {
  uniforms: {
    uSunDirection: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfffaee) },
    uZenithColor: { value: new THREE.Color(0x124ea6) },
    uHorizonColor: { value: new THREE.Color(0xbcd8f8) },
    uGroundColor: { value: new THREE.Color(0x3c4c34) },
    uMoonDirection: { value: new THREE.Vector3(-0.4, 0.8, -0.4).normalize() },
    uMoonColor: { value: new THREE.Color(0x7ca4d8) },
    uSunDiskIntensity: { value: 6.5 },
    uSunCoronaSize: { value: 160.0 },
    uSunCoronaIntensity: { value: 0.85 },
    uAtmosphereHaze: { value: 0.52 },
    uStarsOpacity: { value: 0.0 },
    uTime: { value: 0.0 }
  },

  vertexShader: `
    varying vec3 vWorldPosition;

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: `
    uniform vec3 uSunDirection;
    uniform vec3 uSunColor;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    uniform vec3 uMoonDirection;
    uniform vec3 uMoonColor;
    uniform float uSunDiskIntensity;
    uniform float uSunCoronaSize;
    uniform float uSunCoronaIntensity;
    uniform float uAtmosphereHaze;
    uniform float uStarsOpacity;
    uniform float uTime;

    varying vec3 vWorldPosition;

    // Pseudo-random hash for procedural celestial stars
    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    void main() {
      vec3 dir = normalize(vWorldPosition);
      float y = dir.y;

      // 1. Rayleigh & Mie Atmospheric Scattering Sky Gradient
      vec3 skyColor;
      if (y >= 0.0) {
        float zenithFactor = pow(clamp(y, 0.0, 1.0), uAtmosphereHaze);
        skyColor = mix(uHorizonColor, uZenithColor, zenithFactor);
      } else {
        // Below-horizon earth skirt bounce
        float groundFactor = pow(clamp(-y * 2.5, 0.0, 1.0), 0.65);
        skyColor = mix(uHorizonColor, uGroundColor, groundFactor);
      }

      // 2. Razor-Sharp Solar Disk & Compact Atmospheric Corona
      float cosSun = dot(dir, uSunDirection);
      float sunHeight = uSunDirection.y;
      float sunFade = clamp(sunHeight * 4.0 + 0.15, 0.0, 1.0);

      if (sunFade > 0.001) {
        // Sharp optical limb: angular radius ~0.53 deg (cosTheta ~ 0.99989)
        float diskLimb = smoothstep(0.99980, 0.99994, cosSun);
        vec3 sunDisk = vec3(1.15, 1.10, 1.05) * (diskLimb * uSunDiskIntensity * sunFade);

        // Compact forward Mie scattering corona (tight, realistic glow - not a giant fuzzy blob)
        float corona = pow(max(0.0, cosSun), uSunCoronaSize) * (uSunCoronaIntensity * sunFade);
        vec3 sunCorona = uSunColor * corona;

        skyColor += sunDisk + sunCorona;
      }

      // 3. Crisp Lunar Disk & Cool Silver Corona for Night / Twilight
      float cosMoon = dot(dir, uMoonDirection);
      float moonFade = clamp((1.0 - sunHeight * 2.5), 0.0, 1.0);

      if (moonFade > 0.05) {
        float moonLimb = smoothstep(0.99968, 0.99990, cosMoon);
        vec3 moonDisk = vec3(0.95, 0.98, 1.05) * (moonLimb * 2.8 * moonFade);
        float moonCorona = pow(max(0.0, cosMoon), 130.0) * (0.35 * moonFade);
        skyColor += moonDisk + uMoonColor * moonCorona;
      }

      // 4. Procedural Celestial Starfield
      if (uStarsOpacity > 0.01 && y > 0.04) {
        vec3 starCoord = dir * 280.0;
        vec3 cell = floor(starCoord);
        float h = hash(cell);
        if (h > 0.984) {
          float twinkle = 0.70 + 0.30 * sin(uTime * 3.5 + h * 62.83);
          float starBrightness = pow((h - 0.984) / 0.016, 2.5) * twinkle * uStarsOpacity;
          float horizonFade = smoothstep(0.04, 0.22, y);
          vec3 starColor = mix(vec3(0.9, 0.95, 1.0), vec3(1.0, 0.92, 0.8), fract(h * 7.0));
          skyColor += starColor * (starBrightness * horizonFade * 1.4);
        }
      }

      // Linear HDR output (clean, un-crushed, no double-tonemapping)
      gl_FragColor = vec4(skyColor, 1.0);
    }
  `
};

/**
 * Creates the physically-inspired celestial sky dome.
 * Returns an object with full backward-compatible interfaces.
 */
export function createPhysicalSky(sunPosition) {
  const group = new THREE.Group();
  group.name = 'skyAtmosphereGroup';

  // 1. Celestial Sky Sphere (radius 4800m)
  const skyGeo = new THREE.SphereGeometry(4800, 36, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SkyDomeShader.uniforms),
    vertexShader: SkyDomeShader.vertexShader,
    fragmentShader: SkyDomeShader.fragmentShader,
    side: THREE.BackSide,
    depthWrite: false
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // Set initial sun vector
  const initialSunPos = sunPosition ? sunPosition.clone() : new THREE.Vector3(42, 110, 34);
  const sunDir = initialSunPos.normalize();
  skyMat.uniforms.uSunDirection.value.copy(sunDir);

  // Dummy helper objects for backward compatibility with external references
  const dummyMesh = new THREE.Object3D();
  dummyMesh.visible = true;

  const helperUniforms = {
    turbidity: { value: 2.1 },
    rayleigh: { value: 3.4 },
    mieCoefficient: { value: 0.001 },
    mieDirectionalG: { value: 0.85 },
    sunPosition: { value: sunDir }
  };

  function updateAtmosphereColors(todKey = 'noon', weatherKey = 'clear') {
    let zenith = new THREE.Color(0x124ea6);
    let horizon = new THREE.Color(0xbcd8f8);
    let ground = new THREE.Color(0x3c4c34);
    let sunCol = new THREE.Color(0xfffaee);
    let sunIntensity = 6.5;
    let coronaSize = 160.0;
    let coronaIntensity = 0.85;
    let haze = 0.52;
    let starsOpacity = 0.0;

    switch (todKey) {
      case 'dawn':
        zenith.setHex(0x203a64);
        horizon.setHex(0xf5be8c); // Warm golden-peach sunrise
        ground.setHex(0x38342a);
        sunCol.setHex(0xffb87a);
        sunIntensity = 5.0;
        coronaSize = 120.0;
        coronaIntensity = 0.95;
        haze = 0.55;
        starsOpacity = 0.05;
        break;

      case 'morning':
        zenith.setHex(0x1a52aa);
        horizon.setHex(0xb4d6f8);
        ground.setHex(0x384432);
        sunCol.setHex(0xfff4da);
        sunIntensity = 6.0;
        coronaSize = 150.0;
        coronaIntensity = 0.88;
        haze = 0.52;
        starsOpacity = 0.0;
        break;

      case 'noon':
        zenith.setHex(0x124ea6);
        horizon.setHex(0xbcd8f8); // Bright pale horizon blue
        ground.setHex(0x3c4c34);
        sunCol.setHex(0xfffaee);
        sunIntensity = 6.5;
        coronaSize = 160.0;
        coronaIntensity = 0.85;
        haze = 0.50;
        starsOpacity = 0.0;
        break;

      case 'afternoon':
        zenith.setHex(0x184ea0);
        horizon.setHex(0xb8d4f4);
        ground.setHex(0x384030);
        sunCol.setHex(0xffe6b8);
        sunIntensity = 6.0;
        coronaSize = 145.0;
        coronaIntensity = 0.85;
        haze = 0.52;
        starsOpacity = 0.0;
        break;

      case 'dusk':
        zenith.setHex(0x182848);
        horizon.setHex(0xf0853e); // Rich sunset golden-amber (NO PURPLE)
        ground.setHex(0x342c26);
        sunCol.setHex(0xff8a38);
        sunIntensity = 4.8;
        coronaSize = 110.0;
        coronaIntensity = 1.05;
        haze = 0.58;
        starsOpacity = 0.15;
        break;

      case 'night':
        zenith.setHex(0x040a16);
        horizon.setHex(0x0a1220); // Midnight deep navy
        ground.setHex(0x0a101a);
        sunCol.setHex(0x7ca4d8); // Moonlight
        sunIntensity = 0.0;
        coronaSize = 120.0;
        coronaIntensity = 0.0;
        haze = 0.65;
        starsOpacity = 1.00;
        break;
    }

    // Weather modifications
    if (weatherKey === 'overcast') {
      zenith.setHex(0x606c7a);
      horizon.setHex(0x98a4b4);
      ground.setHex(0x28323c);
      sunIntensity *= 0.15;
      coronaIntensity *= 0.15;
      starsOpacity = 0.0;
    } else if (weatherKey === 'rain') {
      zenith.setHex(0x404c5a);
      horizon.setHex(0x788494);
      ground.setHex(0x182028);
      sunIntensity *= 0.08;
      coronaIntensity *= 0.08;
      starsOpacity = 0.0;
    } else if (weatherKey === 'fog') {
      zenith.setHex(0x8a9aa8);
      horizon.setHex(0xb8c6d4);
      ground.setHex(0x303840);
      sunIntensity *= 0.20;
      coronaIntensity *= 0.20;
      starsOpacity = 0.0;
    } else if (weatherKey === 'storm') {
      zenith.setHex(0x222a36);
      horizon.setHex(0x485260);
      ground.setHex(0x0e141c);
      sunIntensity = 0.0;
      coronaIntensity = 0.0;
      starsOpacity = 0.0;
    }

    skyMat.uniforms.uZenithColor.value.copy(zenith);
    skyMat.uniforms.uHorizonColor.value.copy(horizon);
    skyMat.uniforms.uGroundColor.value.copy(ground);
    skyMat.uniforms.uSunColor.value.copy(sunCol);
    skyMat.uniforms.uSunDiskIntensity.value = sunIntensity;
    skyMat.uniforms.uSunCoronaSize.value = coronaSize;
    skyMat.uniforms.uSunCoronaIntensity.value = coronaIntensity;
    skyMat.uniforms.uAtmosphereHaze.value = haze;
    skyMat.uniforms.uStarsOpacity.value = starsOpacity;
  }

  return {
    mesh: group,
    sky: {
      material: {
        uniforms: helperUniforms
      }
    },
    sunGlareMesh: dummyMesh,
    moonMesh: dummyMesh,
    starField: {
      material: {
        uniforms: {
          uOpacity: { value: 0.0 },
          uTime: { value: 0.0 }
        }
      }
    },

    updateSun: (pos) => {
      const dir = pos.clone().normalize();
      skyMat.uniforms.uSunDirection.value.copy(dir);
      helperUniforms.sunPosition.value.copy(dir);

      // Moonlight direction opposite to sun with comfortable elevation
      const moonDir = new THREE.Vector3(-dir.x, Math.max(0.42, Math.abs(dir.y)), -dir.z).normalize();
      skyMat.uniforms.uMoonDirection.value.copy(moonDir);
    },

    applyTimeOfDay: (todConfig) => {
      if (!todConfig) return;
      const todId = todConfig.id || 'noon';
      updateAtmosphereColors(todId, 'clear');
    },

    applyAtmosphere: (todConfig, weatherConfig) => {
      const todId = todConfig?.id || 'noon';
      const weatherId = weatherConfig?.id || 'clear';
      updateAtmosphereColors(todId, weatherId);
    },

    update: (time, cameraPos) => {
      skyMat.uniforms.uTime.value = time;
      if (cameraPos) {
        group.position.copy(cameraPos);
      }
    }
  };
}
