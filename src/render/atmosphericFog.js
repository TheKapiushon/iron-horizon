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
      // Exponential Height Fog
      // Fog density is concentrated at low altitude / sea level and decays with height
      float _camY = cameraPosition.y;
      float _pixY = vFogWorldPos.y;
      float _heightFalloff = 0.038;
      float _baseDensity = 0.0065;

      float _hDiff = max(abs(_pixY - _camY), 0.002);
      float _heightFactor = abs(exp(-_heightFalloff * max(0.0, _camY)) - exp(-_heightFalloff * max(0.0, _pixY))) / (_heightFalloff * _hDiff);
      float _opticalThickness = _baseDensity * vFogDepth * max(0.25, _heightFactor);

      // Distance fog towards horizon (dynamically scaled by scene fog density)
      float _horizonDist = (fogDensity > 0.001) ? (1.2 / fogDensity) : 3800.0;
      float _horizonFactor = pow(clamp(vFogDepth / _horizonDist, 0.0, 1.0), 2.2);
      float fogFactor = clamp(1.0 - exp(-_opticalThickness * _opticalThickness * 2.0) + _horizonFactor * 0.85, 0.0, 1.0);

      // Blue haze: subtle color shift for distant objects towards atmospheric sky blue
      // Modulated by ambient fog brightness so dusk and night remain deeply dark
      float _fogLum = max(fogColor.r, max(fogColor.g, fogColor.b));
      vec3 _seaLevelHaze = vec3(0.68, 0.79, 0.89);
      vec3 _skyBlueHaze = vec3(0.42, 0.62, 0.82);
      float _altitudeRatio = clamp(_pixY / 40.0, 0.0, 1.0);
      vec3 _hazeColor = mix(_seaLevelHaze, _skyBlueHaze, _altitudeRatio * 0.6) * _fogLum;

      float _hazeBlend = clamp(_fogLum * 0.55, 0.0, 0.55);
      vec3 _finalFogColor = mix(fogColor, _hazeColor, _hazeBlend);
      gl_FragColor.rgb = mix( gl_FragColor.rgb, _finalFogColor, fogFactor );
    #endif
  `;
}
