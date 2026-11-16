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

export default {
  METERS_PER_UNIT
};
