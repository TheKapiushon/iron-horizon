import fs from 'fs';
import path from 'path';
import gltfPipeline from 'gltf-pipeline';

const { processGlb } = gltfPipeline;

const RAW_MAPS_DIR = 'D:/IronHorizon/assets/map';
const RUNTIME_MAPS_DIR = 'D:/IronHorizon/assets/runtime_maps';
const PUBLIC_MAPS_DIR = 'D:/IronHorizon/public/models/maps';
const DATA_DIR = 'D:/IronHorizon/data';

fs.mkdirSync(RUNTIME_MAPS_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_MAPS_DIR, { recursive: true });

const MAP_DEFINITIONS = [
  {
    id: 'procedural_island',
    name: 'Iron Atoll',
    nameFa: 'جزیره آهن (آب‌سنگ استوایی)',
    type: 'procedural',
    terrainGenerator: 'perlin_island',
    scale: 1.0,
    seaLevel: 0.0,
    playableRadius: 140.0,
    weather: { preset: 'clear', timeOfDay: 'noon' }
  },
  {
    id: 'desert_outpost',
    name: 'Sinai Gulf',
    nameFa: 'خلیج سینا (صحرای کوهستانی)',
    type: 'glb',
    rawFile: 'new_map.glb',
    runtimeFile: 'desert_map.glb',
    scale: 40.0,
    originOffset: { x: 106.82, y: 0.0, z: -72.72 },
    seaLevel: 0.0,
    playableRadius: 1200.0,
    weather: { preset: 'clear', timeOfDay: 'noon' }
  },
  {
    id: 'industrial_airbase',
    name: 'Industrial Airbase',
    nameFa: 'پایگاه هوایی و منطقه صنعتی',
    type: 'glb',
    rawFile: 'chicken_shoot_gun_-_industrial_map.glb',
    runtimeFile: 'industrial_airbase.glb',
    scale: 0.45,
    originOffset: { x: 0.0, y: 0.0, z: 0.0 },
    seaLevel: -25.0, // Inland airbase, dry terrain
    playableRadius: 850.0,
    weather: { preset: 'overcast', timeOfDay: 'noon' }
  },
  {
    id: 'fortress_island',
    name: 'Fortress Island',
    nameFa: 'جزیره دژ مستحکم (سنگر دریایی)',
    type: 'glb',
    rawFile: 'fortress_island.glb',
    runtimeFile: 'fortress_island.glb',
    scale: 0.16,
    originOffset: { x: -750.0, y: 0.0, z: -800.0 },
    seaLevel: 0.0, // Surrounded by navigable sea
    playableRadius: 950.0,
    weather: { preset: 'storm', timeOfDay: 'dusk' }
  },
  {
    id: 'golden_city',
    name: 'Golden City Waterfront',
    nameFa: 'شهر طلایی (کلان‌شهر ساحلی)',
    type: 'glb',
    rawFile: 'gm_goldencity_map_3_-_32.glb',
    runtimeFile: 'golden_city.glb',
    scale: 1.6,
    originOffset: { x: 0.0, y: 0.0, z: 0.0 },
    seaLevel: 0.0, // Coastal city with bay
    playableRadius: 900.0,
    weather: { preset: 'clear', timeOfDay: 'noon' }
  },
  {
    id: 'sector_78',
    name: 'Sector 78 Outpost',
    nameFa: 'پایگاه نظامی بخش ۷۸',
    type: 'glb',
    rawFile: 'map_78.glb',
    runtimeFile: 'sector_78.glb',
    scale: 1.5,
    originOffset: { x: 0.0, y: 0.0, z: 0.0 },
    seaLevel: -30.0, // Plateau base
    playableRadius: 850.0,
    weather: { preset: 'light_fog', timeOfDay: 'dawn' }
  },
  {
    id: 'sea_cave',
    name: 'Umanose Sea Arches',
    nameFa: 'صخره و غار دریایی اومانوئوسه',
    type: 'glb',
    rawFile: 'umanosehorseback_sea_cave.glb',
    runtimeFile: 'sea_cave.glb',
    scale: 14.0,
    originOffset: { x: 280.0, y: 0.0, z: -370.0 },
    seaLevel: 0.0, // Deep maritime canyons
    playableRadius: 900.0,
    weather: { preset: 'rain', timeOfDay: 'dusk' }
  }
];

async function main() {
  console.log('========================================================================');
  console.log(' IRON HORIZON - MAP BUILDER & DRACO COMPRESSION PIPELINE');
  console.log('========================================================================');

  const report = [];

  for (const m of MAP_DEFINITIONS) {
    if (m.type !== 'glb') continue;

    const rawPath = path.join(RAW_MAPS_DIR, m.rawFile);
    const runtimeAssetPath = path.join(RUNTIME_MAPS_DIR, m.runtimeFile);
    const publicPath = path.join(PUBLIC_MAPS_DIR, m.runtimeFile);

    console.log(`\nProcessing map: ${m.name} (${m.rawFile})...`);
    const rawBuf = fs.readFileSync(rawPath);
    const rawSizeMB = rawBuf.length / (1024 * 1024);

    let compressedBuf;
    if (fs.existsSync(publicPath) && m.rawFile === 'new_map.glb') {
      // Use existing ultra-compressed desert_map.glb if already built
      compressedBuf = fs.readFileSync(publicPath);
      console.log(`Using existing optimized ${m.runtimeFile} (${(compressedBuf.length / 1024 / 1024).toFixed(2)} MB)`);
    } else {
      console.log(`Compressing with Draco (level 7)...`);
      const res = await processGlb(rawBuf, {
        dracoOptions: {
          compressionLevel: 7
        }
      });
      compressedBuf = res.glb;
    }

    fs.writeFileSync(runtimeAssetPath, compressedBuf);
    fs.writeFileSync(publicPath, compressedBuf);

    const compSizeMB = compressedBuf.length / (1024 * 1024);
    const ratio = ((1.0 - compSizeMB / rawSizeMB) * 100).toFixed(1);

    console.log(`✓ ${m.rawFile}: ${rawSizeMB.toFixed(2)} MB -> ${compSizeMB.toFixed(2)} MB (-${ratio}%)`);

    report.push({
      id: m.id,
      name: m.name,
      rawFile: m.rawFile,
      rawSizeMB: rawSizeMB.toFixed(2),
      compSizeMB: compSizeMB.toFixed(2),
      ratio: ratio + '%'
    });
  }

  console.log('\n--- MAP COMPRESSION SUMMARY ---');
  console.table(report);

  // Read existing maps.json template to preserve schema
  const existingMapsJson = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'maps.json'), 'utf8'));

  // Build complete maps catalog
  const fullCatalog = {
    defaultMap: 'desert_outpost',
    maps: MAP_DEFINITIONS.map(def => {
      const existing = existingMapsJson.maps.find(em => em.id === def.id);
      const R = def.playableRadius;
      const isOcean = def.seaLevel >= 0.0;

      const aiNavDef = {
        navNodes: [
          { id: 'node_center', x: 0.0, z: 0.0, type: 'chokepoint', priority: 1.0 },
          { id: 'node_p_flank', x: -R * 0.35, z: R * 0.25, type: 'patrol', priority: 0.7 },
          { id: 'node_e_flank', x: R * 0.35, z: -R * 0.25, type: 'patrol', priority: 0.7 },
          { id: 'node_north_bay', x: 0.0, z: -R * 0.5, type: isOcean ? 'naval_transit' : 'patrol', priority: 0.8 },
          { id: 'node_south_bay', x: 0.0, z: R * 0.5, type: isOcean ? 'naval_transit' : 'patrol', priority: 0.8 }
        ],
        combatHotspots: [
          { x: 0.0, z: 0.0, radius: 120.0, label: 'Central Strategic Sector' }
        ]
      };

      if (existing) {
        return {
          ...existing,
          scale: def.scale,
          seaLevel: def.seaLevel,
          aiNav: existing.aiNav || aiNavDef,
          weatherPreset: def.weather.preset,
          defaultTimeOfDay: def.weather.timeOfDay
        };
      }

      // Generate base/spawn/nav structure for newly imported maps
      return {
        id: def.id,
        name: def.name,
        nameFa: def.nameFa,
        previewImage: `/images/map_previews/${def.id}.png`,
        assetSize: `${report.find(r => r.id === def.id)?.compSizeMB || '12.00'} MB`,
        loadTimeEst: '~18ms',
        description: `Tactical theatre with dynamic terrain and structured bases.`,
        descriptionFa: `منطقه عملیاتی نبرد ترکیبی با پایگاه‌های راهبردی و عوارض متنوع.`,
        type: 'glb',
        glbPath: `/models/maps/${def.runtimeFile}`,
        scale: def.scale,
        rotation: [0, 0, 0],
        originOffset: def.originOffset,
        seaLevel: def.seaLevel,
        navigableWaterMinDepth: 4.0,
        maxTankSlope: 0.55,
        size: {
          width: Math.round(R * 2),
          height: 180,
          depth: Math.round(R * 2)
        },
        playableBounds: {
          type: 'circle',
          radius: R,
          warningRadius: R * 0.88,
          minX: -R,
          maxX: R,
          minZ: -R,
          maxZ: R,
          flightCeiling: 220.0
        },
        spawnPoints: {
          player: {
            land: { x: -R * 0.45, y: isOcean ? 5.0 : 12.0, z: -R * 0.25, heading: 0.8 },
            sea: { x: -R * 0.70, y: def.seaLevel, z: -R * 0.50, heading: 0.5 },
            air: { x: -R * 0.60, y: 65.0, z: -R * 0.40, heading: 0.8 }
          },
          enemy: {
            land: { x: R * 0.45, y: isOcean ? 5.0 : 12.0, z: R * 0.25, heading: -2.3 },
            sea: { x: R * 0.70, y: def.seaLevel, z: R * 0.50, heading: -2.6 },
            air: { x: R * 0.60, y: 65.0, z: R * 0.40, heading: -2.3 }
          }
        },
        bases: {
          player: {
            airfield: {
              id: `base_${def.id}_p_airfield`,
              type: 'airfield',
              name: `${def.name} Blue Airbase`,
              nameFa: `پایگاه هوایی آبی ${def.nameFa}`,
              team: 'player',
              position: { x: -R * 0.45, y: isOcean ? 5.2 : 12.2, z: -R * 0.25 },
              runway: {
                id: `spawn_${def.id}_p_runway`,
                name: 'Runway 09L',
                nameFa: 'باند پرواز شماره ۱',
                start: { x: -R * 0.45 - 35, y: isOcean ? 5.2 : 12.2, z: -R * 0.25 },
                end: { x: -R * 0.45 + 35, y: isOcean ? 5.2 : 12.2, z: -R * 0.25 },
                heading: 1.5708,
                width: 18.0,
                length: 70.0,
                spawnMode: 'runway',
                validDomains: ['air'],
                validVehicles: ['fighter', 'bomber']
              },
              airSpawn: {
                id: `spawn_${def.id}_p_air`,
                name: 'Air Ingress West',
                nameFa: 'ورود هوایی غرب',
                position: { x: -R * 0.60, y: 65.0, z: -R * 0.40 },
                heading: 0.8,
                speed: 35.0,
                altitude: 65.0,
                spawnMode: 'air',
                validDomains: ['air'],
                validVehicles: ['fighter', 'bomber']
              },
              structures: [
                {
                  id: `struct_${def.id}_p_radar`,
                  name: 'Airbase Radar Tower',
                  nameFa: 'دکل رادار پایگاه هوایی',
                  type: 'radar',
                  position: { x: -R * 0.45 - 20, y: 8.0, z: -R * 0.25 + 18 },
                  hp: 300,
                  maxHp: 300,
                  points: 60,
                  isCapturable: false,
                  isDestroyed: false
                },
                {
                  id: `struct_${def.id}_p_fuel`,
                  name: 'Fuel Depot Storage',
                  nameFa: 'مخازن سوخت پایگاه',
                  type: 'depot',
                  position: { x: -R * 0.45 + 20, y: 7.0, z: -R * 0.25 + 18 },
                  hp: 350,
                  maxHp: 350,
                  points: 70,
                  isCapturable: false,
                  isDestroyed: false
                }
              ]
            },
            ground_base: {
              id: `base_${def.id}_p_ground`,
              type: 'ground_base',
              name: `${def.name} Blue Garrison`,
              nameFa: `پادگان زرهی آبی ${def.nameFa}`,
              team: 'player',
              position: { x: -R * 0.35, y: isOcean ? 5.0 : 12.0, z: -R * 0.15 },
              spawnPoint: {
                id: `spawn_${def.id}_p_ground`,
                name: 'Ground Staging Depot',
                nameFa: 'مقر استقرار زرهی آبی',
                position: { x: -R * 0.35, y: isOcean ? 5.0 : 12.0, z: -R * 0.15 },
                radius: 20.0,
                heading: 0.8,
                spawnMode: 'ground',
                validDomains: ['land'],
                validVehicles: ['tank', 'sam_medium', 'sam_long']
              },
              structures: [
                {
                  id: `struct_${def.id}_p_hq`,
                  name: 'Forward Command Bunker',
                  nameFa: 'سنگر فرماندهی پیشرو',
                  type: 'bunker',
                  position: { x: -R * 0.35 + 8, y: 6.0, z: -R * 0.15 + 10 },
                  hp: 450,
                  maxHp: 450,
                  points: 90,
                  isCapturable: true,
                  isDestroyed: false
                }
              ]
            },
            naval_port: {
              id: `base_${def.id}_p_naval`,
              type: 'naval_port',
              name: `${def.name} Blue Anchorage`,
              nameFa: `لنگرگاه دریایی آبی`,
              team: 'player',
              position: { x: -R * 0.70, y: def.seaLevel, z: -R * 0.50 },
              spawnPoint: {
                id: `spawn_${def.id}_p_naval`,
                name: 'Deepwater Anchorage',
                nameFa: 'لنگرگاه ناوگان آبی',
                position: { x: -R * 0.70, y: def.seaLevel, z: -R * 0.50 },
                radius: 35.0,
                heading: 0.5,
                minDepth: 4.0,
                spawnMode: 'naval',
                validDomains: ['sea'],
                validVehicles: ['ship']
              },
              structures: [
                {
                  id: `struct_${def.id}_p_pier`,
                  name: 'Naval Quay',
                  nameFa: 'اسکله بارگیری ناو جنگی',
                  type: 'pier',
                  position: { x: -R * 0.65, y: def.seaLevel + 1.5, z: -R * 0.45 },
                  hp: 400,
                  maxHp: 400,
                  points: 80,
                  isCapturable: false,
                  isDestroyed: false
                }
              ]
            }
          },
          enemy: {
            airfield: {
              id: `base_${def.id}_e_airfield`,
              type: 'airfield',
              name: `${def.name} Red Airbase`,
              nameFa: `پایگاه هوایی قرمز ${def.nameFa}`,
              team: 'enemy',
              position: { x: R * 0.45, y: isOcean ? 5.2 : 12.2, z: R * 0.25 },
              runway: {
                id: `spawn_${def.id}_e_runway`,
                name: 'Runway 27R',
                nameFa: 'باند پرواز شماره ۲',
                start: { x: R * 0.45 + 35, y: isOcean ? 5.2 : 12.2, z: R * 0.25 },
                end: { x: R * 0.45 - 35, y: isOcean ? 5.2 : 12.2, z: R * 0.25 },
                heading: -1.5708,
                width: 18.0,
                length: 70.0,
                spawnMode: 'runway',
                validDomains: ['air'],
                validVehicles: ['fighter', 'bomber']
              },
              airSpawn: {
                id: `spawn_${def.id}_e_air`,
                name: 'Air Ingress East',
                nameFa: 'ورود هوایی شرق',
                position: { x: R * 0.60, y: 65.0, z: R * 0.40 },
                heading: -2.3,
                speed: 35.0,
                altitude: 65.0,
                spawnMode: 'air',
                validDomains: ['air'],
                validVehicles: ['fighter', 'bomber']
              },
              structures: [
                {
                  id: `struct_${def.id}_e_radar`,
                  name: 'Hostile Airbase Radar',
                  nameFa: 'دکل رادار پایگاه هوایی متخاصم',
                  type: 'radar',
                  position: { x: R * 0.45 + 20, y: 8.0, z: R * 0.25 - 18 },
                  hp: 300,
                  maxHp: 300,
                  points: 60,
                  isCapturable: false,
                  isDestroyed: false
                }
              ]
            },
            ground_base: {
              id: `base_${def.id}_e_ground`,
              type: 'ground_base',
              name: `${def.name} Red Garrison`,
              nameFa: `پادگان زرهی قرمز ${def.nameFa}`,
              team: 'enemy',
              position: { x: R * 0.35, y: isOcean ? 5.0 : 12.0, z: R * 0.15 },
              spawnPoint: {
                id: `spawn_${def.id}_e_ground`,
                name: 'Hostile Staging Depot',
                nameFa: 'مقر استقرار زرهی قرمز',
                position: { x: R * 0.35, y: isOcean ? 5.0 : 12.0, z: R * 0.15 },
                radius: 20.0,
                heading: -2.3,
                spawnMode: 'ground',
                validDomains: ['land'],
                validVehicles: ['tank', 'sam_medium', 'sam_long']
              },
              structures: [
                {
                  id: `struct_${def.id}_e_hq`,
                  name: 'Hostile Command Bunker',
                  nameFa: 'سنگر فرماندهی متخاصم',
                  type: 'bunker',
                  position: { x: R * 0.35 - 8, y: 6.0, z: R * 0.15 - 10 },
                  hp: 450,
                  maxHp: 450,
                  points: 90,
                  isCapturable: true,
                  isDestroyed: false
                }
              ]
            },
            naval_port: {
              id: `base_${def.id}_e_naval`,
              type: 'naval_port',
              name: `${def.name} Red Anchorage`,
              nameFa: `لنگرگاه دریایی قرمز`,
              team: 'enemy',
              position: { x: R * 0.70, y: def.seaLevel, z: R * 0.50 },
              spawnPoint: {
                id: `spawn_${def.id}_e_naval`,
                name: 'Hostile Naval Anchorage',
                nameFa: 'لنگرگاه ناوگان قرمز',
                position: { x: R * 0.70, y: def.seaLevel, z: R * 0.50 },
                radius: 35.0,
                heading: -2.6,
                minDepth: 4.0,
                spawnMode: 'naval',
                validDomains: ['sea'],
                validVehicles: ['ship']
              },
              structures: [
                {
                  id: `struct_${def.id}_e_pier`,
                  name: 'Hostile Naval Pier',
                  nameFa: 'اسکله بارگیری متخاصم',
                  type: 'pier',
                  position: { x: R * 0.65, y: def.seaLevel + 1.5, z: R * 0.45 },
                  hp: 400,
                  maxHp: 400,
                  points: 80,
                  isCapturable: false,
                  isDestroyed: false
                }
              ]
            }
          }
        },
        aiNav: {
          navNodes: [
            { id: 'node_center', x: 0.0, z: 0.0, type: 'chokepoint', priority: 1.0 },
            { id: 'node_p_flank', x: -R * 0.3, z: R * 0.3, type: 'patrol', priority: 0.7 },
            { id: 'node_e_flank', x: R * 0.3, z: -R * 0.3, type: 'patrol', priority: 0.7 },
            { id: 'node_north_bay', x: 0.0, z: -R * 0.5, type: 'naval_transit', priority: 0.8 },
            { id: 'node_south_bay', x: 0.0, z: R * 0.5, type: 'naval_transit', priority: 0.8 }
          ],
          combatHotspots: [
            { x: 0.0, z: 0.0, radius: 120.0, label: 'Central Strategic Sector' }
          ]
        },
        weatherPreset: def.weather.preset,
        defaultTimeOfDay: def.weather.timeOfDay
      };
    })
  };

  fs.writeFileSync(path.join(DATA_DIR, 'maps.json'), JSON.stringify(fullCatalog, null, 2), 'utf8');
  console.log(`\n✓ Updated ${path.join(DATA_DIR, 'maps.json')} with ${fullCatalog.maps.length} total maps.`);
}

main().catch(err => {
  console.error('Fatal error in build_maps:', err);
  process.exit(1);
});
