/**
 * UnitConversions - Authoritative Spatial & Velocity Mapping System
 * Maps compressed 3D simulation units to believable real-world telemetry:
 * km/h, km, meters, knots, and Mach.
 *
 * Base Factor:
 *   SIM_TO_DISPLAY_FACTOR = 10.0
 *   1.0 simulation distance unit = 10.0 real-world meters (0.010 km) in air domain.
 *
 * Standardized Speed Conversion Multipliers:
 *   Speed in km/h = simSpeed * getSpeedConversionFactor(domain, baseClass)
 *   - Air (Fighter & Bomber): 36.0 (10.0 m/unit * 3.6)
 *   - Sea (Naval Warships):   8.0  ((10.0 / 4.5) m/unit * 3.6)
 *   - Land (Tanks & SAMs):    7.2  ((10.0 / 5.0) m/unit * 3.6)
 *
 * This ensures that for every domain:
 *   Measured Speed (km/h) = Path Length (km) / Time (hours)
 *   matches the instantaneous displayed speed on HUD and menu exactly.
 */

export const SIM_TO_DISPLAY_FACTOR = 10.0;

// Speed of sound at standard sea level conditions (15°C) in km/h
export const SPEED_OF_SOUND_KMH = 1225.0;

export const SPEED_CONVERSION_FACTORS = {
  air: 36.0,
  sea: 8.0,
  land: 7.2
};

/**
 * Returns the authoritative speed conversion factor (km/h per simulation unit/s).
 * @param {string} [domain='air']
 * @param {string} [baseClass='fighter']
 * @returns {number}
 */
export function getSpeedConversionFactor(domain = 'air', baseClass = 'fighter') {
  if (domain === 'sea' || baseClass === 'ship') {
    return SPEED_CONVERSION_FACTORS.sea;
  }
  if (domain === 'land' || baseClass === 'tank' || baseClass === 'sam_long' || baseClass === 'sam_medium') {
    return SPEED_CONVERSION_FACTORS.land;
  }
  // All aircraft (fighter, bomber, etc.) share the unified air domain factor (36.0)
  return SPEED_CONVERSION_FACTORS.air;
}

/**
 * Derives display speed in km/h from simulation speed.
 * @param {number} simSpeed - Raw simulation speed (units/second)
 * @param {string} [domain='air'] - 'air' | 'land' | 'sea'
 * @param {string} [baseClass='fighter'] - 'fighter' | 'bomber' | 'tank' | 'ship' | 'sam_long' | 'sam_medium'
 * @returns {number} Speed in km/h
 */
export function getSpeedKmh(simSpeed, domain = 'air', baseClass = 'fighter') {
  const s = Math.abs(simSpeed || 0);
  const factor = getSpeedConversionFactor(domain, baseClass);
  return Math.round(s * factor);
}

/**
 * Derives real-world distance in meters from simulation units.
 * @param {number} simDist - Simulation units
 * @param {string} [domain='air']
 * @param {string} [baseClass='fighter']
 * @returns {number} Distance in meters
 */
export function getDistanceMeters(simDist, domain = 'air', baseClass = 'fighter') {
  const factor = getSpeedConversionFactor(domain, baseClass);
  return (simDist || 0) * (factor / 3.6);
}

/**
 * Derives real-world distance in kilometers from simulation units.
 * @param {number} simDist - Simulation units
 * @param {string} [domain='air']
 * @param {string} [baseClass='fighter']
 * @returns {number} Distance in kilometers
 */
export function getDistanceKm(simDist, domain = 'air', baseClass = 'fighter') {
  return getDistanceMeters(simDist, domain, baseClass) / 1000.0;
}

/**
 * Calculates Mach number from speed in km/h.
 * @param {number} speedKmh
 * @returns {number} Mach number rounded to 2 decimals
 */
export function getMachNumber(speedKmh) {
  return Number((Math.max(0, speedKmh) / SPEED_OF_SOUND_KMH).toFixed(2));
}

/**
 * Calculates naval speed in knots from speed in km/h.
 * @param {number} speedKmh
 * @returns {number} Knots rounded to 1 decimal
 */
export function getKnots(speedKmh) {
  return Number((Math.max(0, speedKmh) * 0.539957).toFixed(1));
}

/**
 * Converts simulation altitude (position.y) to real-world meters.
 * @param {number} simY - Simulation Y coordinate
 * @returns {number} Altitude in meters
 */
export function getAltitudeM(simY) {
  return Math.max(0, Math.round((simY || 0) * SIM_TO_DISPLAY_FACTOR));
}

/**
 * Converts simulation sensor/radar range to kilometers.
 * @param {number} simRange - Simulation radar detection range
 * @returns {number} Radar range in kilometers
 */
export function getSensorRangeKm(simRange) {
  // 1 sim range unit = 1.0 km radar coverage (e.g. 240 units -> 240 km)
  return Math.round((simRange || 150) * (SIM_TO_DISPLAY_FACTOR / 10.0));
}

/**
 * Formats distance with auto-scaling (m or km) from simulation units.
 * @param {number} simUnits - Distance in simulation units
 * @returns {string} e.g. "450 m" or "1.2 km"
 */
export function formatDistance(simUnits) {
  const m = Math.max(0, (simUnits || 0) * SIM_TO_DISPLAY_FACTOR);
  if (m < 1000) {
    return `${Math.round(m)} m`;
  }
  return `${(m / 1000).toFixed(1)} km`;
}
