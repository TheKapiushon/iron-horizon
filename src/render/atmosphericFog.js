import * as THREE from 'three';

/**
 * Installs Exponential Height Fog and Atmospheric Blue Haze
 * into Three.js global shader chunks.
 */
export function setupAtmosphericHeightFog() {
  THREE.ShaderChunk.fog_pars_vertex = `
    #ifdef USE_FOG
      varying float vFogDepth;
      varying vec3 vFogWorldPos;
    #endif
  `;

  THREE.ShaderChunk.fog_vertex = `
    #ifdef USE_FOG
      vFogDepth = - mvPosition.z;
      vec4 _wPos = modelMatrix * vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        _wPos = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
      #endif
      vFogWorldPos = _wPos.xyz;
    #endif
  `;

  THREE.ShaderChunk.fog_pars_fragment = `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      varying float vFogDepth;
      varying vec3 vFogWorldPos;
      #ifdef FOG_EXP2
        uniform float fogDensity;
      #else
        uniform float fogNear;
        uniform float fogFar;
      #endif
    #endif
  `;

  THREE.ShaderChunk.fog_fragment = `
    #ifdef USE_FOG
      // Atmospheric Exponential Height Fog
      // High altitude flight has crisp visibility; fog naturally settles in low terrain & valleys
      float _camY = cameraPosition.y;
      float _pixY = vFogWorldPos.y;
      float _heightFalloff = 0.012;
      
      // Optical density derived dynamically from scene fogDensity
      float _density = fogDensity;
      float _baseDensity = _density * 1.15;

      float _hDiff = max(abs(_pixY - _camY), 0.002);
      float _heightFactor = abs(exp(-_heightFalloff * max(0.0, _camY)) - exp(-_heightFalloff * max(0.0, _pixY))) / (_heightFalloff * _hDiff);
      float _opticalThickness = _baseDensity * vFogDepth * max(0.15, _heightFactor);

      // Distance fog towards horizon (scaled dynamically by scene fogDensity)
      float _horizonDist = max(3500.0, 1.0 / max(_density, 0.00001));
      float _horizonFactor = pow(clamp(vFogDepth / _horizonDist, 0.0, 1.0), 2.4);
      float fogFactor = clamp(1.0 - exp(-_opticalThickness * _opticalThickness) + _horizonFactor * 0.40, 0.0, 1.0);

      // Pure, harmonious fog matching the celestial horizon without artificial color contamination
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif
  `;
}
