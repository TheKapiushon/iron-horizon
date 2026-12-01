/**
 * Iron Horizon — Aircraft QA (afterburners & weapon mounting)
 *
 * Pure, renderer-independent validation of the SAME data the renderer consumes.
 * Imported by:
 *   - scripts/aircraft_qa_validator.mjs  (headless CLI report)
 *   - src/render/modelLab.js             (in-browser "Aircraft QA" panel, ?lab=1)
 *
 * No three.js / DOM imports here so Node can run it directly.
 *
 * Each check is measured against what src/render/*.js actually builds:
 *  nose-forward      models.json forwardAxis is +Z (weapon meshes are nose-forward on +Z)
 *  axes-up-mirror    models.json upAxis is +Y and mirror is [1,1,1]
 *  loadout-hp-exist  every unit loadout hardpointIds[] entry exists in hardpoints.json
 *  loadout-w-exist   every unit loadout weaponId exists in weapons.json
 *  pylon-height      every external_pylon has pylonHeight > 0 (else the store detaches/floats)
 *  mirrored-pairs    every left hardpoint has a right twin mirrored on X (and vice versa)
 *  flame-anchors     every nozzle sits on the exit plane: z < 0 with a real radius/width
 *  nozzle-count      engines.json nozzleCount matches the number of nozzle entries
 *  non-ab-no-flame   A-10 / B-2 / B-52 carry no afterburner effect and no flame length
 *  weapon-dimensions every mounted store resolves to a real-size entry in weapon_dimensions.json
 *
 * Warnings (reported but never block PASS):
 *  slot-category     the selected store type is allowed by one of its stations
 *  bay-concealed     internal bays carry no pylon / external pylons are not bays
 */

export const NON_AB_AIRCRAFT = ['a-10', 'b-2', 'b-52'];

/**
 * weaponId (data/weapons.json, as selected in a unit loadout)
 *   -> dims: key in data/weapon_dimensions.json used for the real size
 *   -> store: mesh family built by weaponVisuals.js
 */
export const STORE_MAP = {
  fighter_cannon_20mm: { dims: null, store: 'gun', category: 'cannon' },
  cannon_heavy: { dims: null, store: 'gun', category: 'cannon_heavy' },
  aam_short_heat: { dims: 'aim9', store: 'aam_short', category: 'aam_short' },
  aam_short_radar: { dims: 'aim9', store: 'aam_short', category: 'aam_short' },
  aam_med_radar: { dims: 'aim120', store: 'aam_medium', category: 'aam_medium' },
  aam_med_heat: { dims: 'aim120', store: 'aam_medium', category: 'aam_medium' },
  aam_long_radar: { dims: 'aim120', store: 'aam_medium', category: 'aam_long' },
  rocket_pod_unguided: { dims: 'hydra70', store: 'rocket_pod', category: 'rocket_pod' },
  bomb_500lb: { dims: 'mk82', store: 'bomb_500', category: 'bomb_medium' },
  bomb_2000lb: { dims: 'mk84', store: 'bomb_2000', category: 'bomb_heavy' },
  bomb_guided_gbu: { dims: 'gbu31', store: 'bomb_2000', category: 'bomb_medium' },
  bomber_heavy_bomb_freefall: { dims: 'mk84', store: 'bomb_2000', category: 'bomb_heavy' },
  bomber_guided_heavy_bomb: { dims: 'gbu31', store: 'bomb_2000', category: 'bomb_heavy' },
  bomber_cluster_bomb: { dims: 'mk82', store: 'bomb_500', category: 'bomb_medium' },
  agm_maverick: { dims: 'agm65', store: 'aam_medium', category: 'agm_maverick' },
  anti_radiation: { dims: 'agm88', store: 'aam_medium', category: 'arm' },
  cruise_missile: { dims: 'tomahawk', store: 'cruise', category: 'cruise_missile' },
  anti_ship_missile: { dims: 'harpoon', store: 'anti_ship', category: 'anti_ship_missile' },
  pod_ecm: { dims: null, store: 'pod', category: 'pod_ecm' },
  flare_pod: { dims: null, store: 'pod', category: 'pod_ecm' }
};

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Normalizes a nozzle position (object / array / legacy offset) to { x, y, z }. */
export function nozzlePosition(nozzle) {
  const p = nozzle?.position ?? nozzle?.offset ?? [0, 0, 0];
  if (Array.isArray(p)) return { x: num(p[0]), y: num(p[1]), z: num(p[2]) };
  return { x: num(p.x), y: num(p.y), z: num(p.z) };
}

/** Real exit-plane radius of a nozzle (circular) or half-width (rectangular/slot). */
export function nozzleRadius(nozzle) {
  if (typeof nozzle?.radius === 'number') return nozzle.radius;
  if (typeof nozzle?.diameter === 'number') return nozzle.diameter * 0.5;
  if (typeof nozzle?.width === 'number') return nozzle.width * 0.5;
  return 0;
}

/**
 * Mirror twin key for a hardpoint id: the `l` token becomes `r` keeping its
 * index, so hp_wing_l_out -> hp_wing_r_out and hp_bay_l1 -> hp_bay_r1.
 * Returns null for centreline stations.
 */
export function mirrorKey(id) {
  const m = /(^|_)l(\d*)(?=_|$)/.exec(id);
  if (!m) return null;
  return id.replace(/(^|_)l(\d*)(?=_|$)/, `${m[1]}r${m[2]}`);
}

/** Every hardpoint id -> weaponId selected in the unit loadout. */
export function buildLoadoutMap(unit) {
  const map = {};
  for (const slot of (unit?.loadout || [])) {
    if (!slot?.weaponId) continue;
    for (const hpId of slot.hardpointIds || []) {
      if (map[hpId] === undefined) map[hpId] = slot.weaponId;
    }
  }
  return map;
}

export function isAircraft(id, model) {
  if (!model) return false;
  return model.force === 'air' || model.category === 'fighter' || model.category === 'bomber' || /^(f|b|a)-\d|^(mig|su|tu)-/i.test(id);
}

const isWarn = (check) => check === 'slot-category' || check === 'bay-concealed';

/**
 * Validates one aircraft.
 * @param {string} id
 * @param {{ models: object, units: object, hardpoints: object, engines: object, weapons: object, weaponDimensions: object }} catalogs
 */
export function validateAircraft(id, catalogs) {
  const model = catalogs.models?.[id] || {};
  const unit = catalogs.units?.[id] || {};
  const hardpoints = catalogs.hardpoints?.[id]?.hardpoints || model.hardpoints || [];
  const engine = catalogs.engines?.[id] || {};
  const weaponsCatalog = catalogs.weapons || {};
  const dims = catalogs.weaponDimensions?.weapons || {};

  const checks = [];
  const add = (check, ok, note = '') => checks.push({ check, ok: Boolean(ok), warn: isWarn(check), note });

  // ---- 1. nose forward -------------------------------------------------
  add('nose-forward', model.forwardAxis === '+Z', model.forwardAxis ? `forwardAxis ${model.forwardAxis}` : 'forwardAxis missing (renderer falls back to +Z)');

  // ---- 2. explicit axes + mirror --------------------------------------
  const mirror = model.mirror;
  const mirrorOk = model.upAxis === '+Y' && Array.isArray(mirror) && mirror.length === 3 && mirror.every((v) => v === 1);
  add('axes-up-mirror', mirrorOk, mirrorOk ? '+Y / [1,1,1]' : `upAxis ${model.upAxis || 'missing'} / mirror ${Array.isArray(mirror) ? `[${mirror.join(',')}]` : 'missing'}`);

  // ---- 3. loadout hardpoints exist ------------------------------------
  const hpIds = new Set(hardpoints.map((h) => h.id));
  const slots = Array.isArray(unit.loadout) ? unit.loadout : [];
  const badHp = [];
  for (const slot of slots) for (const hpId of slot.hardpointIds || []) if (!hpIds.has(hpId)) badHp.push(`${hpId} (slot ${slot.slot})`);
  add('loadout-hp-exist', badHp.length === 0, badHp.length ? badHp.join(', ') : `${slots.length} slots resolved`);

  // ---- 4. loadout weapons exist ---------------------------------------
  const badW = [];
  for (const slot of slots) if (!slot.weaponId || !weaponsCatalog[slot.weaponId]) badW.push(`${slot.weaponId || 'none'} (slot ${slot.slot})`);
  add('loadout-w-exist', badW.length === 0, badW.length ? badW.join(', ') : `${new Set(slots.map((s) => s.weaponId)).size} store types`);

  // ---- 5. the mounted store resolves to a real-size dimension entry ----
  const missingDims = [];
  for (const slot of slots) {
    const entry = STORE_MAP[slot.weaponId];
    if (!entry || !entry.dims) continue;
    const d = dims[entry.dims];
    if (!d || !(num(d.length) > 0) || !(num(d.diameter) > 0)) missingDims.push(`${slot.weaponId} -> ${entry.dims}`);
  }
  add('weapon-dimensions', missingDims.length === 0, missingDims.length ? `no real size for ${missingDims.join(', ')}` : 'all stores have real dimensions');

  // ---- 6. pylon height on every external pylon ------------------------
  const floating = hardpoints.filter((h) => (h.mountType || 'external_pylon') === 'external_pylon' && !(num(h.pylonHeight) > 0));
  add('pylon-height', floating.length === 0, floating.length ? floating.map((h) => h.id).join(', ') : 'every external pylon has height');

  // ---- 7. left/right mirrored ----------------------------------------
  const pairs = [];
  const orphan = [];
  for (const hp of hardpoints) {
    const key = mirrorKey(hp.id);
    if (!key) continue;
    const mate = hardpoints.find((h) => h.id === key);
    if (mate) pairs.push([hp, mate]);
    else orphan.push(hp.id);
  }
  const asym = pairs.filter(([l, r]) => Math.abs(num(l.localPosition?.x) + num(r.localPosition?.x)) > 1e-4);
  // Bombers with buried launchers (B-1B/B-2/Tu-160/Tu-22M/Tu-95) have no lateral
  // stations at all, so "left/right mirrored" is not applicable there.
  const lateral = hardpoints.some((h) => Math.abs(num(h.localPosition?.x)) > 1e-3);
  add('mirrored-pairs', !lateral || (pairs.length > 0 && asym.length === 0 && orphan.length === 0),
    !lateral
      ? 'N/A — centerline/bay stations only'
      : (asym.length || orphan.length
        ? `${asym.map(([l, r]) => `${l.id} x=${num(l.localPosition?.x)} vs ${r.id} x=${num(r.localPosition?.x)}`).join('; ')}${orphan.length ? ` orphan: ${orphan.join(', ')}` : ''}`
        : `${pairs.length} pairs mirrored on X`));

  // ---- 8. flame anchors on nozzle exit planes -------------------------
  const nozzles = engine.nozzles || model.nozzles || [];
  const badNozzle = nozzles.filter((nz) => {
    const z = nozzlePosition(nz).z;
    const r = nozzleRadius(nz);
    return !(z < -0.05) || !(r > 0.02);
  });
  add('flame-anchors', nozzles.length > 0 && badNozzle.length === 0,
    nozzles.length === 0 ? 'no nozzles defined' : (badNozzle.length ? badNozzle.map((nz) => nz.id).join(', ') : `${nozzles.length} anchors on exit planes`));

  // ---- 9. nozzle count matches the documented count -------------------
  const documented = engine.nozzleCount ?? model.nozzleCount ?? 0;
  add('nozzle-count', nozzles.length > 0 && nozzles.length === documented,
    nozzles.length === documented ? `${nozzles.length} nozzles` : `${nozzles.length} nozzles != doc ${documented}`);

  // ---- 10. no afterburner flame on models that have none --------------
  const effect = engine.exhaustEffect || (engine.hasAfterburner ? 'afterburner' : 'smoke_shimmer');
  if (NON_AB_AIRCRAFT.includes(id)) {
    const abOnNonAb = engine.hasAfterburner === true || effect === 'afterburner';
    add('non-ab-no-flame', !abOnNonAb, abOnNonAb ? `afterburner enabled on a non-AB airframe (effect ${effect})` : `no afterburner (${engine.nozzleShape || 'circular'}, ${effect})`);
  } else {
    add('ab-configured', typeof engine.hasAfterburner === 'boolean', engine.hasAfterburner ? `afterburner, ${effect}` : `no afterburner, ${effect}`);
  }

  // ---- 11. bays vs pylons (warning) ----------------------------------
  const badMount = hardpoints.filter((h) => {
    const type = h.mountType || (h.type === 'bay' ? 'internal_bay' : 'external_pylon');
    if (type === 'internal_bay') return num(h.pylonHeight) > 0;
    if (type === 'external_pylon') return /bay/i.test(h.id);
    return false;
  });
  add('bay-concealed', badMount.length === 0, badMount.length ? badMount.map((h) => h.id).join(', ') : 'bays and pylons are distinct');

  // ---- 12. the selected store fits one of its stations (warning) ----
  const badCat = [];
  for (const slot of slots) {
    const entry = STORE_MAP[slot.weaponId];
    const cat = entry?.category || weaponsCatalog[slot.weaponId]?.category;
    if (!cat || !slot.hardpointIds?.length) continue;
    const fits = slot.hardpointIds.some((hpId) => {
      const hp = hardpoints.find((h) => h.id === hpId);
      const allowed = hp?.allowedCategories || [];
      return allowed.length === 0 || allowed.includes(cat);
    });
    if (!fits) badCat.push(`${slot.weaponId} -> ${slot.hardpointIds.join('/')}`);
  }
  add('slot-category', badCat.length === 0, badCat.length ? badCat.join(', ') : 'all stores fit their stations');

  const blocking = checks.filter((c) => !c.ok && !c.warn);
  return { id, checks, warnings: checks.filter((c) => !c.ok && c.warn), pass: blocking.length === 0 };
}

/** Validates every aircraft present in models.json. */
export function validateAllAircraft(catalogs) {
  const ids = Object.keys(catalogs.models || {}).filter((id) => isAircraft(id, catalogs.models[id]));
  return ids.sort().map((id) => validateAircraft(id, catalogs));
}

const GLYPH = (c) => (c.ok ? 'OK  ' : (c.warn ? 'WARN' : 'FAIL'));

/** Formats the report as plain text (used by the headless CLI). */
export function formatReport(results) {
  const lines = [];
  const pass = results.filter((r) => r.pass).length;
  const checks = results.reduce((acc, r) => acc + r.checks.length, 0);
  const failed = results.reduce((acc, r) => acc + r.checks.filter((c) => !c.ok && !c.warn).length, 0);
  lines.push('Aircraft QA report — afterburners & weapons');
  lines.push('='.repeat(78));
  lines.push(`Aircraft: ${results.length}  |  PASS: ${pass}  |  FAIL: ${results.length - pass}  |  Checks: ${checks}  |  Failed: ${failed}`);
  lines.push('-'.repeat(78));
  for (const r of results) {
    lines.push(`${r.id.padEnd(9)} ${r.pass ? 'PASS' : 'FAIL   <-- needs manual placement'}`);
    for (const c of r.checks) lines.push(`   ${GLYPH(c)}  ${c.check.padEnd(18)} ${c.note}`);
  }
  return lines.join('\n');
}

export default { validateAircraft, validateAllAircraft, formatReport, buildLoadoutMap, STORE_MAP, NON_AB_AIRCRAFT };
