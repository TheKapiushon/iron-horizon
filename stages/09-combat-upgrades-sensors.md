# Stage 09 — Combat Upgrades & Sensors

**Scope:** the combat-upgrade round and the sensor/EW round: SAM systems, missile guidance upgrades, radar types, RCS/stealth, RWR, countermeasures, and the expanded weapon catalog this round introduced.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **`data/sensors.json` (8 entries):** `sensor_fighter_aesa`, `sensor_fighter_pulse_doppler`, `sensor_bomber_ground_radar`, `sensor_sam_long_radar`, `sensor_sam_medium_radar`, `sensor_naval_radar`, `sensor_tank_optics`, `sensor_targeting_pod`. Each carries a radar type (search / track / fire-control), range, cone, update rate and air/ground capability flags.
- **`src/core/sensorSystem.js` (602 L):** 4th-root RCS range law, stealth signatures (B-2 ≈ 0.001, F-22 ≈ 0.0005, F-35 ≈ 0.005, Su-57 ≈ 0.05), passive RWR detection with bearing/distance, radar emission toggle (SAM "radar silent"), lock state machine with 5 break invariants (range, cone, LOS/terrain, smoke obscuration, target dead), and the clean track API the HUD and AI both read.
- **`src/ai/perception.js`** — AI is bound to the same sensor model (non-cheating).
- **SAM systems:** S-400 (`sam_long`) and MIM-104 (`sam_medium`) as playable units in `data/units.json`; PPI sweep, progressive track→lock (2.5 s / 1.8 s), tube launch, proportional-navigation homing missiles, minimum blind zones (25 m / 15 m), canister ammo/reload (stage 15 has the full detail).
- **Weapons/countermeasures:** `data/weapons.json` grew to **78** weapons including 10 SAM entries, ARM/anti-ship/land-attack families; flares/chaff seduce radar locks; bomber ground-search radar auto-designates for guided bombs; HUD debug overlay on `[O]`.
- **Verification:** `scripts/test_sensors_radar.js`, `test_weapon_loadout_expansion.js`, `test_stage6_sam.js`, `test_targeting_systems.js`, `capture_sensor_evidence.js`.

## Known issues in this area

1. **Sensor count drift:** `PROGRESS.md` says "7 sensors", the catalog has 8 (7 radars + targeting pod). `validate_data.js` does not validate `sensors.json` at all.
2. Lock-break invariants are implemented in one function with five conditions; a new countermeasure or terrain feature must be added there or locks will persist through it.
3. Stealth values are hardcoded in data but tuned by hand; there is no assertion tying them to the radar range law beyond the sensor suite's own checks.
4. The RWR is player-facing HUD only — the AI reacts to tracks, not to being illuminated, so "SAM radar silent" tricks the HUD but not necessarily AI doctrine.
5. Flare/chaff seduction is a probability roll; tests that assert a lock is broken must run with a fixed seed or a high-trial count.
6. Weapon categories overlap ("missile" generic entry #1, "anti-ship missile" 6, etc.) which makes balance queries by category unreliable.

## Running log

- **2026-12-01 — Onboarding.** Counted and listed the 8 sensor entries, confirmed the sensor system's API is imported by `main.js`, `unit.js` and AI perception, and recorded the 78-weapon catalog. No sensor or EW values changed.
