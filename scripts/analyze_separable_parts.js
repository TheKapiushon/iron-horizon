import fs from 'fs';
import path from 'path';

const data = JSON.parse(fs.readFileSync('scripts/models_evaluated.json'));

// Detailed analysis per model
const detailedPartsAudit = {};

data.forEach(m => {
  const buf = fs.readFileSync('D:/IronHorizon/assets/models/' + m.relPath);
  let offset = 12;
  let json = null;

  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkType === 0x4E4F534A) {
      json = JSON.parse(buf.toString('utf8', offset, offset + chunkLength));
      break;
    }
    offset += chunkLength;
  }

  const nodes = json.nodes || [];
  const meshes = json.meshes || [];
  const materials = json.materials || [];
  
  // Categorize separable parts by inspecting node names AND material names
  const item = {
    fileName: m.fileName,
    relPath: m.relPath,
    country: m.country,
    force: m.force,
    category: m.category,
    isFused: false,
    fusedReason: '',
    landingGearNodes: [],
    bayDoorNodes: [],
    turretNodes: [],
    barrelNodes: [],
    radarNodes: [],
    rotorPropNodes: [],
    missileNodes: [],
    pylonNodes: [],
    flapNodes: [],
    otherSeparable: []
  };

  // Check specific files
  if (m.fileName === 's-400.glb') {
    item.missileNodes = ['SM_S400_VarA_01_01_Rockets_4_1', 'SM_S400_VarA_01_01_Rockets_4.001_0'];
    item.otherSeparable = ['SM_S400_VarA_01_01_Truck_1_3 (Chassis)', 'Object_5/6/9 (Hydraulics & Outriggers)'];
  } else if (m.fileName === 'Patriot.glb') {
    // 6 meshes grouped by material
    item.missileNodes = ['Object_2..7: Launcher canister assembly + M860 semitrailer chassis (separated by materials, not mechanical pivots)'];
  } else if (m.fileName.startsWith('russian_tank_kv')) {
    item.otherSeparable = ['Split into 6 mesh groups by material (tracks/running gear vs hull/turret), but turret and gun barrel are fused to hull'];
    item.fusedReason = 'Turret and gun barrel are fused with hull; running gear and tracks are separate material groups.';
  } else if (m.fileName === 'is-7_heavy_tank.glb' || m.fileName === 't29_heavy_tank.glb') {
    item.otherSeparable = ['Object_2: Tracks only'];
    item.fusedReason = 'Turret, gun barrel, and hull are 100% fused into Object_3. Only tracks are separate.';
    item.isFused = true;
  } else if (m.fileName === 'chieftain_mk-5.glb') {
    item.turretNodes = ['Object_2 (Turret_995)'];
    item.barrelNodes = ['Object_5 (Cannon_128)'];
    item.otherSeparable = ['Object_4 (Hull_361)', 'Object_10 (Track_494)', 'Object_11/12 (Wheels_310)', 'Object_3 (SideSkirts)', 'Object_6 (Applique armor)'];
  } else if (m.fileName === 'F-35.glb') {
    item.landingGearNodes = m.separable.landingGear;
    item.bayDoorNodes = m.separable.bayDoors;
    item.flapNodes = m.separable.flapsAilerons;
    item.otherSeparable = ['canopy_31 (Cockpit Canopy)', 'liftFanDoors'];
  } else if (m.fileName === 'F-22.glb') {
    item.landingGearNodes = m.separable.landingGear;
    item.bayDoorNodes = m.separable.bayDoors;
    item.flapNodes = m.separable.flapsAilerons;
  } else if (m.fileName === 'Su-27.glb') {
    item.landingGearNodes = m.separable.landingGear;
    item.flapNodes = m.separable.flapsAilerons;
    item.otherSeparable = ['cockpit', 'glass'];
  } else if (m.fileName === 'F-16.glb') {
    item.flapNodes = m.separable.flapsAilerons;
    item.otherSeparable = ['Canopy01_1', 'Glass_Canopy01_2', 'Glass_HUD_6'];
    item.fusedReason = 'No landing gear or weapon bays; airframe is single fused mesh with separate control surfaces.';
  } else if (m.fileName === 'b-52.glb') {
    item.rotorPropNodes = ['EngineBlades_0'];
    item.flapNodes = ['HorizontalStabilizers_4', 'Rudder_8', 'VerticalStabilizer_9'];
    item.fusedReason = 'Fuselage, wings, and landing gear are fused; only control surfaces and turbine fans are separate.';
  } else if (m.fileName === 'tu-95.glb') {
    // Check if prop blades exist in tu-95
    item.rotorPropNodes = nodes.filter(n => n.name && (n.name.includes('Circle') || n.name.includes('Cone') || n.name.includes('Cylinder'))).map(n => n.name);
    item.otherSeparable = ['Fuselage sections (govde1, govde2, govde3, govde4), contra-rotating propeller hubs (Cone/Circle nodes)'];
  } else if (m.fileName === 'Makin-Island.glb') {
    item.barrelNodes = ['BSD005_...40mm_bofors', 'BSD005_...120mm_bofors', 'BSD005_...533mm_5tube'];
    item.radarNodes = ['BSD005_...antenna_mf_df'];
    item.rotorPropNodes = ['BSD005_...propeller_988_0', 'BSD005_...propeller_557_0'];
    item.otherSeparable = ['Note: Model geometry is actually Destroyer Icarus/Callenburgh, NOT Makin Island LHD!'];
  } else if (m.fileName === 'kirov-class_cruiser.glb') {
    // Check nodes
    const nms = nodes.map(n => n.name || '').filter(Boolean);
    item.otherSeparable = ['122 hierarchy nodes for radars, missile deck cells, and turrets (non-standard unnamed/index labels)'];
  } else if (m.fileName === 'sovremenny-class_destroyer.glb') {
    item.otherSeparable = ['2206 individual fine detail nodes (masts, railings, turrets, missile tubes, radar dishes)'];
  } else if (m.fileName === 'charles_de_gaulle_aircraft_carrier.glb') {
    item.fusedReason = 'Only 6 nodes total; flight deck, island superstructure, and hull are fully fused.';
    item.isFused = true;
  } else if (m.fileName === 'uss_nimitz_cvn-68_aircraft_carrier.glb') {
    item.otherSeparable = ['50 nodes separating flight deck, hull, elevators, radars, and bridge island'];
  } else if (m.fileName === 'Brandenburg_class_frigate.glb' || m.fileName === 'steregushchiy_class_corvette.glb') {
    item.fusedReason = 'Single fused monolithic mesh (3 nodes total, 1-2 meshes, no separable guns or radar).';
    item.isFused = true;
  } else if (m.fileName === 'B1.glb' || m.fileName === 'tu-160.glb') {
    // Variable sweep bombers
    item.otherSeparable = ['Wings and fuselage parts in separate nodes (RootNode, object_0..3)'];
  } else if (m.fileName === 'B2.glb') {
    item.otherSeparable = ['B_2_canopy_1, airframe body split into 40 sub-objects by material'];
    item.fusedReason = 'No weapon bay doors or landing gear separated; purely material partitions.';
  } else if (m.fileName === 'tu-22.glb') {
    item.otherSeparable = ['25 sub-objects (Object_2..24) by material; sweep wings and stabilizer surfaces separate'];
  } else if (m.fileName === 'F-4.glb' || m.fileName === 'Mig-29.glb' || m.fileName === 'Su-35.glb' || m.fileName === 'Su-57.glb') {
    item.pylonNodes = m.separable.pylons || [];
    item.missileNodes = m.separable.missilesCanisters || [];
    item.otherSeparable = ['Canopy and cockpit glass separable'];
    item.fusedReason = 'Landing gear and internal weapon bays are NOT separable (either absent or baked into airframe mesh).';
  } else if (m.fileName === 'mig-21.glb' || m.fileName === 'F-15.glb' || m.fileName === 'F-18.glb') {
    item.fusedReason = 'Completely fused airframe (9 nodes total, meshes grouped by material, no gear/bays/flaps).';
    item.isFused = true;
  } else if (m.fileName === 'mig-23.glb') {
    item.pylonNodes = ['pilon, pilon_009nab.paa_0'];
    item.otherSeparable = ['Variable geometry wings and rudder/stabilators separated across 362 nodes'];
  } else if (m.fileName === 'F-5.glb') {
    item.otherSeparable = ['120 sub-nodes for control surfaces and fuselage parts'];
  } else if (m.fileName === 'Roose-type-054a_class_frigate.glb') {
    item.otherSeparable = ['15 sub-objects (Object_2..14) separating VLS deck, 76mm main gun, Type 730 CIWS, radar masts, and helicopter hangar'];
  }

  detailedPartsAudit[m.fileName] = item;
});

fs.writeFileSync('scripts/detailed_parts_audit.json', JSON.stringify(detailedPartsAudit, null, 2));
console.log('Saved detailed parts audit to scripts/detailed_parts_audit.json');
