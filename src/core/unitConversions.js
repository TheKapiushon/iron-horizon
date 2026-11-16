/**
 * UnitConversions - Authoritative Spatial & Velocity Mapping System
 * Maps compressed 3D simulation units to believable real-world telemetry:
 * km/h, km, meters, knots, and Mach.
 *
 * Base Factor:
 *   SIM_TO_DISPLAY_FACTOR = 10.0
 *   1.0 simulation distance unit = 10.0 real-world meters (0.010 km).
 *
 * The Spatial-Temporal Compression Tradeoff:
 *   Combat theatres span ~1.7km to 2.4km in simulation units (17km to 24km in real-world display).
 *   In real life, supersonic jet fighters fly at 1,500 - 2,400 km/h (Mach 1.2 - 2.0).
 *   If the simulation physics ran at 500 units/second, aircraft would traverse the entire
 *   theatre in under 4 seconds, destroying dogfighting maneuverability and visual tracking.
 *   Conversely, real-world tanks cruise at 50 - 70 km/h (~15 m/s); running tanks at 1.5 units/s
 *   would require 20 minutes of monotonous travel across the theatre.
 *   Therefore, the simulation physics uses compressed/balanced speeds, and this module derives
 *   physically believable display metrics per vehicle class from the single base factor.
 */

export const SIM_TO_DISPLAY_FACTOR = 10.0;

// Speed of sound at standard sea level conditions (15°C) in km/h
export const SPEED_OF_SOUND_KMH = 1225.0;

/**
 * Derives display speed in km/h from simulation speed.
 * @param {number} simSpeed - Raw simulation speed (units/second)
 * @param {string} [domain='air'] - 'air' | 'land' | 'sea'
 * @param {string} [baseClass='fighter'] - 'fighter' | 'bomber' | 'tank' | 'ship' | 'sam_long' | 'sam_medium'
 * @returns {number} Speed in km/h
 */
export function getSpeedKmh(simSpeed, domain = 'air', baseClass = 'fighter') {
  const s = Math.abs(simSpeed || 0);
  const isBomber = (baseClass === 'bomber');
  const isFighter = (baseClass === 'fighter' || (domain === 'air' && !isBomber));
  const isShip = (domain === 'sea' || baseClass === 'ship');

  if (isFighter) {
    // Air combat: base factor 10.0 * 3.6 = 36.0
    // E.g. F-22 sim speed 32 -> 1,152 km/h (Mach 0.94); WEP 40 -> 1,440 km/h (Mach 1.18)
    return Math.round(s * (SIM_TO_DISPLAY_FACTOR * 3.6));
  }

  if (isBomber) {
    // Heavy bomber: derived multiplier 12.5 * 3.6 = 45.0
    // E.g. B-52 cruise 12.5 -> 562 km/h; max 17 -> 765 km/h; B-1B 22 -> 990 km/h
    return Math.round(s * (12.5 * 3.6));
  }

  if (isShip) {
    // Naval warships: derived multiplier (10.0 / 4.5) * 3.6 = 8.0
    // E.g. Destroyer 6.8 -> 54 km/h (29.4 knots); Cruiser 7.2 -> 58 km/h (31 knots)
    return Math.round(s * 8.0);
  }

  // Land MBT / SAM: derived multiplier (10.0 / 5.0) * 3.6 = 7.2
  // E.g. M1A2 Abrams 9.2 -> 66 km/h; Leopard 2 10.0 -> 72 km/h; S-400 TEL 7.8 -> 56 km/h
  return Math.round(s * 7.2);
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
 * Formats distance with auto-scaling (m or km).
 * @param {number} simDistance - Raw simulation distance
 * @returns {string} Formatted string, e.g. "850 m" or "4.2 km"
 */
export function formatDistance(simDistance) {
  const distM = Math.max(0, Math.round((simDistance || 0) * SIM_TO_DISPLAY_FACTOR));
  if (distM >= 1000) {
    return `${(distM / 1000).toFixed(1)} km`;
  }
  return `${distM} m`;
}
