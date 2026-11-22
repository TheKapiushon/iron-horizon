/**
 * Iron Horizon - Environment & Weather Configuration (Stage 9)
 * Pure Core Module: Defines weather presets, time of day presets,
 * weighted probability distributions, and deterministic/random environment rollers.
 * 
 * ARCHITECTURE RULE: src/core must never import from Three.js or src/render.
 */

/**
 * Weighted distribution probabilities for match weather.
 * Sum = 1.00 (100%)
 */
export const WEATHER_WEIGHTS = Object.freeze({
  clear: 0.35,          // 35%
  partly_cloudy: 0.25,  // 25%
  overcast: 0.15,       // 15%
  rain: 0.10,           // 10%
  fog: 0.08,            // 8%
  storm: 0.07           // 7%
});

/**
 * Supported Times of Day across matches.
 */
export const TIME_OF_DAY_LIST = Object.freeze([
  'dawn',
  'morning',
  'noon',
  'afternoon',
  'dusk',
  'night'
]);

/**
 * Rich environmental presets for all 6 weather states.
 * Defines sky scattering, sun intensity, fog density, water colors, cloud cover, and sensor visibility.
 */
export const WEATHER_PRESETS = Object.freeze({
  clear: {
    id: 'clear',
    name: 'Clear Sky',
    nameFa: 'آفتابی و زلال',
    sunIntensityMult: 1.35,
    hemiIntensityMult: 1.20,
    fogDensityBase: 0.00004,        // Extremely low fog - crisp horizon
    fogColorHex: undefined,         // Defer to natural time-of-day horizon color
    skyTurbidity: 2.1,              // Pristine crystal-clear atmosphere
    skyRayleigh: 3.4,               // Vibrant deep azure blue sky
    skyMieCoeff: 0.0010,            // Minimal aerosol haze
    skyMieG: 0.85,
    cloudCover: 0.05,               // Sparse wispy clouds
    cloudOpacityMult: 0.20,
    sparseCloudsOnly: true,         // Only thin wisps, no blanket
    waveHeightMult: 0.85,           // Calm, tranquil waters
    windSpeed: 0.7,
    windDirection: [0.707, 0.707],
    rainStrength: 0.0,
    wetDarkening: 1.0,
    lightning: false,
    visibilityFactor: 1.00,         // 100% nominal sensor / optical range
    water: {
      deepColorHex: 0x061c36,       // Deep sapphire ocean
      shallowColorHex: 0x0d4250,    // Clear coastal emerald
      turquoiseColorHex: 0x168090,  // Brilliant shoreline turquoise
      skyColorHex: 0x5088c8,        // Deep blue sky reflection
      foamColorHex: 0xf0f8ff
    }
  },

  partly_cloudy: {
    id: 'partly_cloudy',
    name: 'Partly Cloudy',
    nameFa: 'نیمه‌ابری با لکه‌های آفتاب',
    sunIntensityMult: 1.12,
    hemiIntensityMult: 1.05,
    fogDensityBase: 0.00009,        // Gentle atmospheric depth
    fogColorHex: undefined,
    skyTurbidity: 3.2,              // Light natural sky haze
    skyRayleigh: 2.6,               // Bright natural blue sky
    skyMieCoeff: 0.0024,
    skyMieG: 0.82,
    cloudCover: 0.32,               // Scattered fluffy cumulus puffs
    cloudOpacityMult: 0.55,
    sparseCloudsOnly: false,
    waveHeightMult: 1.00,
    windSpeed: 1.1,
    windDirection: [0.707, 0.707],
    rainStrength: 0.0,
    wetDarkening: 1.0,
    lightning: false,
    visibilityFactor: 0.95,         // 95% nominal sensor range
    water: {
      deepColorHex: 0x081e32,
      shallowColorHex: 0x0e3a44,
      turquoiseColorHex: 0x166874,
      skyColorHex: 0x608ca8,
      foamColorHex: 0xe8f0f6
    }
  },

  overcast: {
    id: 'overcast',
    name: 'Overcast',
    nameFa: 'ابری متراکم و تاریک',
    sunIntensityMult: 0.52,
    hemiIntensityMult: 0.65,
    fogDensityBase: 0.00065,        // Noticeable low-altitude overcast haze
    fogColorHex: 0x909ca8,          // Neutral cool cloud gray
    skyTurbidity: 8.5,              // Heavy milky overcast
    skyRayleigh: 0.75,              // Blunted blue scattering
    skyMieCoeff: 0.0140,            // Heavy forward aerosol scattering
    skyMieG: 0.76,
    cloudCover: 0.85,               // Dense continuous overcast blanket
    cloudOpacityMult: 0.88,
    sparseCloudsOnly: false,
    waveHeightMult: 1.25,
    windSpeed: 1.4,
    windDirection: [0.8, 0.6],
    rainStrength: 0.0,
    wetDarkening: 0.92,
    lightning: false,
    visibilityFactor: 0.85,         // 85% nominal sensor range
    water: {
      deepColorHex: 0x16222c,       // Steel-slate lead water
      shallowColorHex: 0x1e3038,    // Muted gray-green
      turquoiseColorHex: 0x2c444c,
      skyColorHex: 0x808c94,        // Cloud gray reflection
      foamColorHex: 0xd8e0e6
    }
  },

  rain: {
    id: 'rain',
    name: 'Rain Squall',
    nameFa: 'باران شدید و دریای مواج',
    sunIntensityMult: 0.36,
    hemiIntensityMult: 0.48,
    fogDensityBase: 0.00125,        // Dense rain mist
    fogColorHex: 0x5e6e7c,          // Dark wet slate gray
    skyTurbidity: 10.5,
    skyRayleigh: 0.45,
    skyMieCoeff: 0.0220,
    skyMieG: 0.72,
    cloudCover: 0.96,               // Thick dark rain clouds
    cloudOpacityMult: 0.95,
    sparseCloudsOnly: false,
    waveHeightMult: 1.65,           // Choppy, foaming waves
    windSpeed: 2.0,
    windDirection: [0.85, 0.52],
    rainStrength: 1.0,              // Active rain streaks
    wetDarkening: 0.68,             // Darkened wet rock and ground
    lightning: false,
    visibilityFactor: 0.70,         // 70% sensor range (attenuation)
    water: {
      deepColorHex: 0x101a22,       // Dark turbulent rain ocean
      shallowColorHex: 0x16242c,
      turquoiseColorHex: 0x20323c,
      skyColorHex: 0x52606c,
      foamColorHex: 0xc8d8e4
    }
  },

  fog: {
    id: 'fog',
    name: 'Dense Fog',
    nameFa: 'مه غلیظ صبحگاهی',
    sunIntensityMult: 0.28,
    hemiIntensityMult: 0.42,
    fogDensityBase: 0.00320,        // Heavy whiteout fog
    fogColorHex: 0xd0d8e2,          // Pale silver mist
    skyTurbidity: 13.5,             // Extreme haze
    skyRayleigh: 0.25,
    skyMieCoeff: 0.0380,
    skyMieG: 0.65,
    cloudCover: 0.82,
    cloudOpacityMult: 0.75,
    sparseCloudsOnly: false,
    waveHeightMult: 0.55,           // Eerily calm glassy water
    windSpeed: 0.4,
    windDirection: [0.6, 0.8],
    rainStrength: 0.0,
    wetDarkening: 0.85,
    lightning: false,
    visibilityFactor: 0.35,         // >65% attenuation on optical sensors
    water: {
      deepColorHex: 0x223038,       // Ghostly pale teal
      shallowColorHex: 0x304046,
      turquoiseColorHex: 0x3e525a,
      skyColorHex: 0xb4c2cc,        // Fog envelope reflection
      foamColorHex: 0xe0e8ee
    }
  },

  storm: {
    id: 'storm',
    name: 'Severe Storm',
    nameFa: 'طوفان سهمگین و صاعقه',
    sunIntensityMult: 0.18,
    hemiIntensityMult: 0.32,
    fogDensityBase: 0.00165,        // Squall spray and storm fog
    fogColorHex: 0x303a46,          // Dark tempest charcoal
    skyTurbidity: 15.0,
    skyRayleigh: 0.18,
    skyMieCoeff: 0.0300,
    skyMieG: 0.68,
    cloudCover: 1.00,               // Towering cumulonimbus ceiling
    cloudOpacityMult: 1.00,
    sparseCloudsOnly: false,
    waveHeightMult: 2.45,           // Massive storm swells & whitecap spray
    windSpeed: 2.8,
    windDirection: [0.92, 0.38],
    rainStrength: 1.25,
    wetDarkening: 0.60,
    lightning: true,                // Thunder & lightning flashes
    visibilityFactor: 0.50,         // Severe optical and radar clutter
    water: {
      deepColorHex: 0x080f16,       // Pitch black-navy tempest water
      shallowColorHex: 0x0c161e,
      turquoiseColorHex: 0x122028,
      skyColorHex: 0x2c343c,
      foamColorHex: 0xd0dfea
    }
  }
});

/**
 * Lighting, sun vector and celestial presets for all 6 Times of Day.
 */
export const TIME_OF_DAY_PRESETS = Object.freeze({
  dawn: {
    id: 'dawn',
    name: 'Dawn',
    nameFa: 'سپیده‌دم',
    sunOffset: { x: 88, y: 32, z: 52 },
    sunColor: '0xffb87a',           // Warm morning golden-amber
    sunIntensity: 2.45,
    hemiSkyColor: '0x6e90cc',       // Crisp morning blue
    hemiGroundColor: '0x38342a',     // Natural terrain bounce
    hemiIntensity: 0.90,
    ambientColor: '0x8898b8',
    ambientIntensity: 0.55,
    fogColor: '0xf5b88c',           // Warm sunrise golden-peach horizon
    skyTurbidity: 3.6,
    skyRayleigh: 2.4,
    skyMieCoeff: 0.0032,
    skyMieG: 0.84,
    starsOpacity: 0.0,
    exposure: 1.15
  },

  morning: {
    id: 'morning',
    name: 'Morning',
    nameFa: 'صبح زود',
    sunOffset: { x: 74, y: 68, z: 46 },
    sunColor: '0xfff4da',           // Bright golden morning sun
    sunIntensity: 2.70,
    hemiSkyColor: '0x5ca0f4',
    hemiGroundColor: '0x384432',
    hemiIntensity: 1.00,
    ambientColor: '0x90b8e8',
    ambientIntensity: 0.65,
    fogColor: '0xb4d6f8',           // Bright pale morning horizon
    skyTurbidity: 3.0,
    skyRayleigh: 2.8,
    skyMieCoeff: 0.0022,
    skyMieG: 0.83,
    starsOpacity: 0.0,
    exposure: 1.18
  },

  noon: {
    id: 'noon',
    name: 'Noon',
    nameFa: 'ظهر روشن',
    sunOffset: { x: 42, y: 110, z: 34 },
    sunColor: '0xfffaee',           // High zenith natural warm white
    sunIntensity: 2.95,
    hemiSkyColor: '0x4ea0f8',       // Vibrant deep azure sky
    hemiGroundColor: '0x3c4c34',     // Rich ground bounce
    hemiIntensity: 1.05,
    ambientColor: '0x94c4f0',
    ambientIntensity: 0.70,
    fogColor: '0xbcd8f8',           // Bright pale sky blue horizon
    skyTurbidity: 2.6,
    skyRayleigh: 3.4,
    skyMieCoeff: 0.0016,
    skyMieG: 0.84,
    starsOpacity: 0.0,
    exposure: 1.20
  },

  afternoon: {
    id: 'afternoon',
    name: 'Afternoon',
    nameFa: 'عصر طلایی',
    sunOffset: { x: -68, y: 64, z: 42 },
    sunColor: '0xffe6b8',           // Warm honey amber
    sunIntensity: 2.70,
    hemiSkyColor: '0x5ca0f0',
    hemiGroundColor: '0x384030',
    hemiIntensity: 0.95,
    ambientColor: '0x8cb4e0',
    ambientIntensity: 0.65,
    fogColor: '0xb8d4f4',
    skyTurbidity: 3.2,
    skyRayleigh: 2.6,
    skyMieCoeff: 0.0024,
    skyMieG: 0.82,
    starsOpacity: 0.0,
    exposure: 1.18
  },

  dusk: {
    id: 'dusk',
    name: 'Dusk',
    nameFa: 'غروب آفتاب',
    sunOffset: { x: -94, y: 26, z: 28 },
    sunColor: '0xff8a38',           // Vibrant golden sunset amber-orange
    sunIntensity: 2.35,
    hemiSkyColor: '0x586e94',       // Twilight slate-blue
    hemiGroundColor: '0x342c26',     // Neutral warm dark terrain bounce
    hemiIntensity: 0.88,
    ambientColor: '0x7a7482',
    ambientIntensity: 0.50,
    fogColor: '0xf0853e',           // Rich sunset golden-amber horizon (no purple/brown)
    skyTurbidity: 4.8,
    skyRayleigh: 2.0,
    skyMieCoeff: 0.0042,
    skyMieG: 0.85,
    starsOpacity: 0.15,
    exposure: 1.12
  },

  night: {
    id: 'night',
    name: 'Night',
    nameFa: 'شب مهتابی',
    sunOffset: { x: 45, y: 80, z: -35 }, // Moonlight shining down from above
    sunColor: '0x7ca4d8',           // Crisp cool silver-blue moonlight
    sunIntensity: 0.65,
    hemiSkyColor: '0x142036',       // Deep navy starfield
    hemiGroundColor: '0x0a101a',
    hemiIntensity: 0.50,
    ambientColor: '0x18243c',
    ambientIntensity: 0.35,
    fogColor: '0x0a1220',           // Midnight deep navy horizon
    skyTurbidity: 2.0,
    skyRayleigh: 0.15,
    skyMieCoeff: 0.0010,
    skyMieG: 0.70,
    starsOpacity: 1.00,             // Full twinkling starfield
    exposure: 1.05
  }
});

/**
 * Rolls random weather per match using the strict weighted distribution:
 * clear 35%, partly_cloudy 25%, overcast 15%, rain 10%, fog 8%, storm 7%.
 * 
 * @param {Function} [randomFn=Math.random] - Optional PRNG for deterministic testing.
 * @returns {string} Weather preset ID.
 */
export function rollRandomWeather(randomFn = Math.random) {
  const r = randomFn();
  if (r < 0.35) return 'clear';           // 0.00 - 0.35 (35%)
  if (r < 0.60) return 'partly_cloudy';   // 0.35 - 0.60 (25%)
  if (r < 0.75) return 'overcast';        // 0.60 - 0.75 (15%)
  if (r < 0.85) return 'rain';            // 0.75 - 0.85 (10%)
  if (r < 0.93) return 'fog';             // 0.85 - 0.93 (8%)
  return 'storm';                         // 0.93 - 1.00 (7%)
}

/**
 * Rolls random Time of Day uniformly across all 6 times of day.
 * 
 * @param {Function} [randomFn=Math.random] - Optional PRNG for deterministic testing.
 * @returns {string} Time of day key.
 */
export function rollRandomTimeOfDay(randomFn = Math.random) {
  const idx = Math.floor(randomFn() * TIME_OF_DAY_LIST.length);
  return TIME_OF_DAY_LIST[Math.min(idx, TIME_OF_DAY_LIST.length - 1)];
}

/**
 * Resolves match environmental conditions.
 * Supports forced hooks (e.g. from UI chip clicks or match setup options)
 * while defaulting to weighted random per match.
 * 
 * @param {Object} [options={}]
 * @param {string} [options.forceWeather] - Explicit weather to force, or null/undefined for random.
 * @param {string} [options.forceTimeOfDay] - Explicit time of day to force, or null/undefined for random.
 * @param {Function} [randomFn=Math.random] - PRNG function.
 * @returns {{ weather: string, timeOfDay: string, isForcedWeather: boolean, isForcedTimeOfDay: boolean }}
 */
export function rollMatchEnvironment(options = {}, randomFn = Math.random) {
  const reqWeather = options.forceWeather || options.weather;
  const reqTod = options.forceTimeOfDay || options.timeOfDay;

  // Support legacy alias 'light_fog' -> 'fog'
  const normalizedWeather = (reqWeather === 'light_fog') ? 'fog' : reqWeather;

  const isForcedWeather = Boolean(normalizedWeather && normalizedWeather !== 'random' && normalizedWeather !== 'auto' && WEATHER_PRESETS[normalizedWeather]);
  const isForcedTimeOfDay = Boolean(reqTod && reqTod !== 'random' && reqTod !== 'auto' && TIME_OF_DAY_PRESETS[reqTod]);

  const weather = isForcedWeather ? normalizedWeather : rollRandomWeather(randomFn);
  const timeOfDay = isForcedTimeOfDay ? reqTod : rollRandomTimeOfDay(randomFn);

  return {
    weather,
    timeOfDay,
    isForcedWeather,
    isForcedTimeOfDay
  };
}
