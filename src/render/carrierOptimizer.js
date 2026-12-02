/**
 * Iron Horizon - Aircraft Carrier runtime integration.
 *
 * The rebuilt asset (`scripts/rebuild_carrier.mjs`) already contains:
 *   - `carrier_lod0`: hull + deck + details (3 primitives, 3 draw calls),
 *   - `carrier_lod1` / `carrier_lod2`: single-mesh distance LODs,
 *   - a separate low-poly deck-fighter proxy (`carrier_deck_fighter.glb`)
 *     derived from the real F/A-18 model, instanced over `data/deck_slots.json`.
 *
 * This module only prepares that asset and switches its LODs; it no longer
 * merges or synthesizes geometry at runtime.
 */

import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import deckSlotsConfig from '../../data/deck_slots.json' assert { type: 'json' };

export { deckSlotsConfig };

export const DECK_FIGHTER_URL = '/models/runtime/USA/USA-Navy/Aircraft Carrier/carrier_deck_fighter.glb';

const LOD_NAMES = ['carrier_lod1', 'carrier_lod2'];

/**
 * Prepares the rebuilt carrier model: hides the distance LODs, keeps the
 * shadow pass to the hull/deck only and makes every mesh cullable.
 *
 * @param {THREE.Object3D} root
 * @returns {THREE.Object3D}
 */
export function prepareCarrierModel(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.frustumCulled = true;
    node.receiveShadow = true;
    // The two distance LODs never cast shadows; LOD0 casts on the hull/deck.
    const parent = node.parent ? node.parent.name : '';
    node.castShadow = parent !== 'carrier_lod2';
  });
  for (const name of LOD_NAMES) {
    const lod = root.getObjectByName(name);
    if (lod) lod.visible = false;
  }
  return root;
}

/**
 * Builds the instanced parked aircraft on the flight deck from the low-poly
 * F/A-18 proxy. One draw call for all parked aircraft.
 *
 * @param {THREE.Object3D} fighterTemplate a loaded `carrier_deck_fighter.glb` scene
 * @returns {THREE.InstancedMesh|null}
 */
export function createCarrierDeckAircraft(fighterTemplate) {
  const slots = deckSlotsConfig.slots || [];
  if (!fighterTemplate || slots.length === 0) return null;

  fighterTemplate.updateMatrixWorld(true);
  const geometries = [];
  let material = null;
  fighterTemplate.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    material = material || node.material;
    const geometry = node.geometry.clone();
    geometry.applyMatrix4(node.matrixWorld);
    geometries.push(geometry);
  });
  if (geometries.length === 0) return null;

  const merged = geometries.length === 1
    ? geometries[0]
    : BufferGeometryUtils.mergeGeometries(geometries, false);
  if (!merged) return null;

  const instanced = new THREE.InstancedMesh(merged, material, slots.length);
  instanced.name = 'carrier_deck_aircraft_instanced';
  instanced.castShadow = false;
  instanced.receiveShadow = false;
  instanced.frustumCulled = true;

  const dummy = new THREE.Object3D();
  slots.forEach((slot, index) => {
    const [x, y, z] = slot.position;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, slot.heading || 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    instanced.setMatrixAt(index, dummy.matrix);
  });
  instanced.instanceMatrix.needsUpdate = true;
  instanced.userData = {
    isDeckAircraft: true,
    slotCount: slots.length,
    slots
  };
  return instanced;
}

/**
 * Switches the carrier LODs and the parked deck aircraft by camera distance,
 * and clears the deck when the ship is destroyed.
 *
 * @param {THREE.Object3D} mesh the unit mesh group
 * @param {number} distanceSq squared distance from the camera
 * @param {boolean} sunk whether the carrier is destroyed
 */
export function updateCarrierLodVisibility(mesh, distanceSq, sunk) {
  const lod0 = mesh.getObjectByName('carrier_lod0');
  const lod1 = mesh.getObjectByName('carrier_lod1');
  const lod2 = mesh.getObjectByName('carrier_lod2');
  const deckAircraft = mesh.userData.deckAircraft || mesh.getObjectByName('carrier_deck_aircraft_instanced');

  const { near = 240, far = 900 } = deckSlotsConfig.lods || {};
  const nearSq = near * near;
  const farSq = far * far;

  if (sunk) {
    if (lod0) lod0.visible = false;
    if (lod1) lod1.visible = false;
    if (lod2) lod2.visible = true;
    if (deckAircraft) deckAircraft.visible = false;
    return;
  }

  const useLod2 = distanceSq > farSq;
  const useLod1 = !useLod2 && distanceSq > nearSq;
  if (lod0) lod0.visible = !useLod1 && !useLod2;
  if (lod1) lod1.visible = useLod1;
  if (lod2) lod2.visible = useLod2;
  // Parked aircraft only exist at deck-detail range.
  if (deckAircraft) deckAircraft.visible = !useLod1 && !useLod2;
}
