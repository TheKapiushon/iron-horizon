const fs = require('fs');
const report = JSON.parse(fs.readFileSync('D:/IronHorizon/scripts/all_vehicles_geometry_report.json', 'utf8'));
const hpCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const engCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));
const modelsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));

let hpUpdates = 0;
let engUpdates = 0;

for (const [id, r] of Object.entries(report)) {
  if (r.error || !r.bounds) continue;
  const b = r.bounds;
  const hpEntry = hpCatalog.models[id];
  const engEntry = engCatalog.models[id];

  // 1. Audit Engines
  if (engEntry && engEntry.nozzles && engEntry.nozzles.length > 0) {
    engEntry.nozzles.forEach(nz => {
      const pos = nz.position || { x: 0, y: 0, z: 0 };
      let expectedY = r.rearCenter ? r.rearCenter[1] : (b.minY + b.height * 0.35);

      if (id === 'f-22') {
        expectedY = -0.39;
        pos.z = -8.85;
      } else if (id === 'f-15') {
        expectedY = 0.11;
        pos.z = -8.95;
      } else if (id === 'f-16') {
        expectedY = 0.05;
        pos.z = -7.45;
      } else if (id === 'f-18') {
        expectedY = 0.08;
        pos.z = -8.05;
      } else if (id === 'f-4') {
        expectedY = r.rearCenter ? r.rearCenter[1] : -0.25;
        pos.z = b.minZ * 0.94;
      } else if (id === 'f-5') {
        expectedY = r.rearCenter ? r.rearCenter[1] : -0.15;
        pos.z = b.minZ * 0.95;
      } else if (id === 'su-35') {
        expectedY = -0.78;
        pos.z = -7.20;
      } else if (id === 'su-57') {
        expectedY = 0.07;
        pos.z = -8.20;
      } else if (id === 'mig-29') {
        expectedY = r.rearCenter ? r.rearCenter[1] : -0.40;
        pos.z = b.minZ * 0.94;
      } else if (id === 'b2') {
        expectedY = 1.15; // Dorsal slot exhaust
        pos.z = -9.20;
      }

      pos.y = expectedY;
      engUpdates++;
    });
  }

  // 2. Audit Hardpoints
  if (hpEntry && hpEntry.hardpoints && hpEntry.hardpoints.length > 0) {
    hpEntry.hardpoints.forEach(hp => {
      const pos = hp.localPosition || hp.offset;
      if (!pos) return;

      if (id === 'f-22') {
        if (hp.id.includes('wing_l_out')) { pos.x = -5.15; pos.y = -0.55; pos.z = -3.20; hpUpdates++; }
        if (hp.id.includes('wing_r_out')) { pos.x = 5.15; pos.y = -0.55; pos.z = -3.20; hpUpdates++; }
        if (hp.id.includes('wing_l_in')) { pos.x = -2.85; pos.y = -0.58; pos.z = -1.80; hpUpdates++; }
        if (hp.id.includes('wing_r_in')) { pos.x = 2.85; pos.y = -0.58; pos.z = -1.80; hpUpdates++; }
        if (hp.id.includes('fuselage')) { pos.x = 0; pos.y = -0.85; pos.z = 0.50; hpUpdates++; }
      } else if (id === 'f-15') {
        if (hp.id.includes('wing_l_out')) { pos.x = -4.85; pos.y = -0.55; pos.z = -1.80; hpUpdates++; }
        if (hp.id.includes('wing_r_out')) { pos.x = 4.85; pos.y = -0.55; pos.z = -1.80; hpUpdates++; }
        if (hp.id.includes('wing_l_in')) { pos.x = -2.68; pos.y = -0.65; pos.z = -0.60; hpUpdates++; }
        if (hp.id.includes('wing_r_in')) { pos.x = 2.68; pos.y = -0.65; pos.z = -0.60; hpUpdates++; }
        if (hp.id.includes('fuselage')) { pos.x = 0; pos.y = -0.85; pos.z = 0.40; hpUpdates++; }
      } else if (id === 'f-16') {
        if (hp.id.includes('wing_l_out')) { pos.x = -4.75; pos.y = 0.00; pos.z = -0.50; hpUpdates++; }
        if (hp.id.includes('wing_r_out')) { pos.x = 4.75; pos.y = 0.00; pos.z = -0.50; hpUpdates++; }
        if (hp.id.includes('wing_l_in')) { pos.x = -2.40; pos.y = -0.20; pos.z = 0.00; hpUpdates++; }
        if (hp.id.includes('wing_r_in')) { pos.x = 2.40; pos.y = -0.20; pos.z = 0.00; hpUpdates++; }
        if (hp.id.includes('fuselage')) { pos.x = 0; pos.y = -0.50; pos.z = 0.50; hpUpdates++; }
      } else if (id === 'f-18') {
        if (hp.id.includes('wing_l_out')) { pos.x = -6.15; pos.y = -0.15; pos.z = -1.85; hpUpdates++; }
        if (hp.id.includes('wing_r_out')) { pos.x = 6.15; pos.y = -0.15; pos.z = -1.85; hpUpdates++; }
        if (hp.id.includes('wing_l_in')) { pos.x = -2.45; pos.y = -0.55; pos.z = -0.95; hpUpdates++; }
        if (hp.id.includes('wing_r_in')) { pos.x = 2.45; pos.y = -0.55; pos.z = -0.95; hpUpdates++; }
        if (hp.id.includes('fuselage')) { pos.x = 0; pos.y = -0.75; pos.z = 0.20; hpUpdates++; }
      } else if (id === 'mig-23') {
        if (hp.id.includes('wing_l_out')) { pos.x = -3.80; pos.y = -0.35; pos.z = -1.20; hpUpdates++; }
        if (hp.id.includes('wing_r_out')) { pos.x = 3.80; pos.y = -0.35; pos.z = -1.20; hpUpdates++; }
        if (hp.id.includes('wing_l_in')) { pos.x = -1.85; pos.y = -0.40; pos.z = -0.40; hpUpdates++; }
        if (hp.id.includes('wing_r_in')) { pos.x = 1.85; pos.y = -0.40; pos.z = -0.40; hpUpdates++; }
      } else if (id === 'b2') {
        if (hp.id === 'hp_bay_fwd') { pos.x = 0; pos.y = -1.55; pos.z = 2.50; hpUpdates++; }
        if (hp.id === 'hp_bay_mid') { pos.x = 0; pos.y = -1.55; pos.z = 0.00; hpUpdates++; }
        if (hp.id === 'hp_bay_aft') { pos.x = 0; pos.y = -1.55; pos.z = -2.50; hpUpdates++; }
      } else if (id === 'charles_de_gaulle_aircraft_carrier') {
        if (hp.id === 'vls_bow_01') { pos.x = 2.8; pos.z = 85.0; hpUpdates++; }
        if (hp.id === 'vls_bow_02') { pos.x = -2.8; pos.z = 85.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_port') { pos.x = -24.0; pos.z = 10.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_stbd') { pos.x = 24.0; pos.z = 10.0; hpUpdates++; }
        if (hp.id === 'vls_aft_01') { pos.x = 0; pos.z = -85.0; hpUpdates++; }
        if (hp.id === 'turret_main') { pos.x = 0; pos.z = 110.0; hpUpdates++; }
      } else if (id === 'uss_nimitz_cvn-68_aircraft_carrier') {
        if (hp.id === 'vls_bow_01') { pos.x = 4.0; pos.z = 120.0; hpUpdates++; }
        if (hp.id === 'vls_bow_02') { pos.x = -4.0; pos.z = 120.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_port') { pos.x = -29.0; pos.z = -20.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_stbd') { pos.x = 29.0; pos.z = -20.0; hpUpdates++; }
        if (hp.id === 'vls_aft_01') { pos.x = 0; pos.z = -120.0; hpUpdates++; }
        if (hp.id === 'turret_main') { pos.x = 0; pos.z = 145.0; hpUpdates++; }
      } else if (id === 'brandenburg_class_frigate') {
        if (hp.id === 'vls_bow_01') { pos.x = 1.5; pos.z = 45.0; hpUpdates++; }
        if (hp.id === 'vls_bow_02') { pos.x = -1.5; pos.z = 45.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_port') { pos.x = -5.5; pos.z = 0.0; hpUpdates++; }
        if (hp.id === 'deck_launcher_stbd') { pos.x = 5.5; pos.z = 0.0; hpUpdates++; }
        if (hp.id === 'vls_aft_01') { pos.x = 0; pos.z = -45.0; hpUpdates++; }
        if (hp.id === 'turret_main') { pos.x = 0; pos.z = 55.0; hpUpdates++; }
      } else if (id === 'sovremenny-class_destroyer') {
        if (hp.id === 'turret_main') { pos.x = 0; pos.z = 45.0; hpUpdates++; }
      }
    });
  }
}

console.log(`Audited: ${hpUpdates} hardpoint positions updated, ${engUpdates} engine nozzle positions updated.`);
fs.writeFileSync('D:/IronHorizon/data/hardpoints.json', JSON.stringify(hpCatalog, null, 2));
fs.writeFileSync('D:/IronHorizon/data/engines.json', JSON.stringify(engCatalog, null, 2));
console.log('Saved data/hardpoints.json and data/engines.json.');
