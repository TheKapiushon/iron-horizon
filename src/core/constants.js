/**
 * Iron Horizon - Core Global Constants
 * 
 * ARCHITECTURE RULE:
 * This module is pure JavaScript with zero rendering or Three.js dependencies.
 * It may be imported by src/core, src/render, or test suites.
 */

/**
 * World coordinate scale: 1 Three.js 3D scene unit corresponds to exactly 1.0 meter.
 * All vehicle physics, speeds, ranges, radar envelopes, and 3D visual bounding boxes
 * are calibrated strictly to real-world meters.
 */
export const METERS_PER_UNIT = 1.0;

/**
 * Helper to convert real-world meters to local units inside a scaled node.
 * Used to guarantee that weapons (e.g. 3.7m AIM-120) and effects maintain exact
 * real-world dimensions regardless of the model parent scale factor.
 * 
 * @param {number} meters 
 * @param {number} modelScale 
 * @returns {number}
 */
export function metersToLocal(meters, modelScale = 1.0) {
  if (!modelScale || modelScale === 0) return meters;
  return meters / modelScale;
}

export function localToMeters(localUnits, modelScale = 1.0) {
  if (!modelScale) return localUnits;
  return localUnits * modelScale;
}

export default {
  METERS_PER_UNIT,
  metersToLocal,
  localToMeters
};
