/**
 * Visual configuration for 3D unit models in the Three.js rendering layer.
 * 
 * ARCHITECTURAL CONSTRAINT:
 * This file belongs strictly to src/render/ and contains visual transforms
 * (scale, rotation, offset, shadow settings). It must NEVER be imported by src/core/.
 */

import unitsConfig from '../../data/units.json' assert { type: 'json' };
import modelsCatalog from '../../data/models.json' assert { type: 'json' };
import realDimensionsCatalog from '../../data/real_dimensions.json' assert { type: 'json' };
import weaponDimensionsCatalog from '../../data/weapon_dimensions.json' assert { type: 'json' };
import hardpointsCatalog from '../../data/hardpoints.json' assert { type: 'json' };
import enginesCatalog from '../../data/engines.json' assert { type: 'json' };
import modelOverridesCatalog from '../../data/model_overrides.json' assert { type: 'json' };
import { METERS_PER_UNIT, metersToLocal, localToMeters } from '../core/constants.js';

export { METERS_PER_UNIT, metersToLocal, localToMeters, realDimensionsCatalog, weaponDimensionsCatalog, hardpointsCatalog, enginesCatalog, modelOverridesCatalog };

const u = unitsConfig.units || {};
const cat = modelsCatalog.models || {};

// Base backward-compatible configs for standard 5 vehicle classes
const baseDefaults = {
  fighter: {
    path: '/models/Fighter.glb',
    scale: u.fighter?.modelScale || 0.22,
    rotation: u.fighter?.modelRotation || [0, -Math.PI * 0.5, 0],
    offset: u.fighter?.modelOffset || [0, 0, 0],
    groundOffset: 0.12,
    waterlineOffset: 0.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 2.2,
    selectionRadius: 2.6,
    nodeMap: cat['f-35']?.nodeMap || {
      landingGear: ['noseGear_45', 'leftGear_51', 'rightGear_57'],
      bayDoors: ['leftNoseDoor_21', 'rightNoseDoor_22', 'leftDoor_25', 'rightDoor_26', 'topLiftDoor_29']
    }
  },
  tank: {
    path: '/models/Tank.glb',
    scale: u.tank?.modelScale || 0.55,
    rotation: u.tank?.modelRotation || [0, 0, 0],
    offset: u.tank?.modelOffset || [0, 0.5, 0],
    groundOffset: 0.45,
    waterlineOffset: 0.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 2.8,
    selectionRadius: 2.4
  },
  ship: {
    path: '/models/runtime/USA/USA-Navy/Ships/Brandenburg_class_frigate.glb',
    scale: 33.301021,
    rotation: [0, Math.PI * 0.5, 0],
    offset: [0.022, -0.26, -0.277],
    groundOffset: 0.0,
    waterlineOffset: 0.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 42.0,
    selectionRadius: 85.0
  },
  sam_long: {
    path: '/models/sam_s400.glb',
    scale: u.sam_long?.modelScale || 0.0052,
    rotation: u.sam_long?.modelRotation || [0, 0, 0],
    offset: u.sam_long?.modelOffset || [0, 0.02, -320],
    groundOffset: 0.45,
    waterlineOffset: 0.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 4.8,
    selectionRadius: 4.5
  },
  sam_medium: {
    path: '/models/sam_patriot.glb',
    scale: u.sam_medium?.modelScale || 0.24,
    rotation: u.sam_medium?.modelRotation || [0, -Math.PI * 0.5, 0],
    offset: u.sam_medium?.modelOffset || [2.424, 0.05, 0],
    groundOffset: 0.45,
    waterlineOffset: 0.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 3.2,
    selectionRadius: 3.2
  },
  bomber: {
    path: cat['b-52']?.runtimePath || '/models/runtime/USA/USA-Bombers/b-52.glb',
    scale: u.bomber?.modelScale || cat['b-52']?.scale || 0.214,
    rotation: u.bomber?.modelRotation || cat['b-52']?.rotation || [0, -Math.PI * 0.5, 0],
    offset: u.bomber?.modelOffset || cat['b-52']?.pivot || [0, -2.513, -3.062],
    groundOffset: 0.35,
    waterlineOffset: 0.0,
    targetLength: 12.0,
    castShadow: true,
    receiveShadow: true,
    healthBarY: 4.5,
    selectionRadius: 6.5,
    nodeMap: cat['b-52']?.nodeMap || {}
  }
};

export const MODEL_CONFIG = { ...baseDefaults };

// Populate all registered runtime models from data/models.json
Object.entries(cat).forEach(([id, m]) => {
  const isAir = (m.force === 'air');
  const isSea = (m.force === 'sea');
  const isLand = (m.force === 'land' || m.force === 'air_defense');
  const override = modelOverridesCatalog.overrides?.[id] || {};

  MODEL_CONFIG[id] = {
    id: m.id,
    name: m.name,
    country: m.country,
    force: m.force,
    category: m.category,
    path: m.runtimePath,
    scale: m.scale,
    rotation: override.rotation || m.rotation || [0, 0, 0],
    forwardAxis: override.forwardAxis || m.forwardAxis || '+Z',
    upAxis: override.upAxis || m.upAxis || '+Y',
    mirror: override.mirror || m.mirror || [1, 1, 1],
    offset: m.pivot || [0, 0, 0],
    groundOffset: m.groundOffset || 0.08,
    waterlineOffset: m.waterlineOffset || 0.0,
    targetLength: m.targetLength,
    nodeMap: m.nodeMap || {},
    engines: enginesCatalog.models?.[id] || null,
    nozzleCount: enginesCatalog.models?.[id]?.nozzleCount ?? (m.nozzles?.length || 0),
    nozzles: enginesCatalog.models?.[id]?.nozzles || m.nozzles || [],
    hasAfterburner: enginesCatalog.models?.[id]?.hasAfterburner !== undefined ? enginesCatalog.models[id].hasAfterburner : (m.hasAfterburner !== false),
    nozzleShape: enginesCatalog.models?.[id]?.nozzleShape || 'circular',
    exhaustEffect: enginesCatalog.models?.[id]?.exhaustEffect || ((enginesCatalog.models?.[id]?.hasAfterburner !== false) ? 'afterburner' : 'smoke_shimmer'),
    flameLength: enginesCatalog.models?.[id]?.flameLength || 4.5,
    afterburnerThreshold: enginesCatalog.models?.[id]?.afterburnerThreshold !== undefined ? enginesCatalog.models[id].afterburnerThreshold : 0.85,
    hardpoints: hardpointsCatalog.models?.[id]?.hardpoints || m.hardpoints || [],
    hasSeparableParts: m.hasSeparableParts,
    proceduralFallback: m.proceduralFallback,
    castShadow: true,
    receiveShadow: true,
    healthBarY: isSea ? (m.realDimensions?.height ? m.realDimensions.height * 1.15 : 45.0) : (isAir ? 2.5 : 2.8),
    selectionRadius: isSea ? (m.realDimensions?.length ? m.realDimensions.length * 0.55 : 85.0) : (isAir ? 3.0 : 2.5)
  };
});

/**
 * Returns model configuration for a given unit or model ID.
 * Falls back gracefully to default unit type if specific model is not found.
 */
export function getModelConfig(key) {
  if (MODEL_CONFIG[key]) return MODEL_CONFIG[key];
  if (baseDefaults[key]) return baseDefaults[key];
  return null;
}

export const MODEL_CATALOG = modelsCatalog;
