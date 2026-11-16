/**
 * Standardize and enrich data/maps.json with full bases, spawn zones,
 * complete 16 static targets per map, environments, and supported vehicles.
 */

import fs from 'fs';
import path from 'path';

const mapsPath = 'D:/IronHorizon/data/maps.json';
const publicMapsPath = 'D:/IronHorizon/public/data/maps.json';

const mapsConfig = JSON.parse(fs.readFileSync(mapsPath, 'utf8'));

const mapEnvironments = {
  procedural_island: {
    environment: 'tropical_atoll',
    environmentFa: 'آب‌سنگ استوایی',
    envIcon: '🌴',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  desert_outpost: {
    environment: 'desert_mountains',
    environmentFa: 'رشته‌کوه‌های کویری و خلیج',
    envIcon: '🏜️',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  industrial_airbase: {
    environment: 'industrial_coast',
    environmentFa: 'منطقه صنعتی ساحلی',
    envIcon: '🏭',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  fortress_island: {
    environment: 'volcanic_fortress',
    environmentFa: 'دژ جزیره‌ای آتشفشانی',
    envIcon: '🌋',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  golden_city: {
    environment: 'coastal_metropolis',
    environmentFa: 'آب‌نمای کلان‌شهر ساحلی',
    envIcon: '🏙️',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  sector_78: {
    environment: 'arctic_outpost',
    environmentFa: 'پایگاه قطبی سکتور ۷۸',
    envIcon: '❄️',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  },
  sea_cave: {
    environment: 'rocky_archipelago',
    environmentFa: 'مجمع‌الجزایر صخره‌ای و غار دریایی',
    envIcon: '🌊',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  }
};

for (const map of mapsConfig.maps) {
  const envMeta = mapEnvironments[map.id] || {
    environment: 'temperate',
    environmentFa: 'معتدل',
    envIcon: '🗺️',
    supportedVehicles: ['fighter', 'bomber', 'tank', 'sam_medium', 'sam_long', 'ship'],
    supportedDomains: ['air', 'land', 'sea']
  };

  map.environment = envMeta.environment;
  map.environmentFa = envMeta.environmentFa;
  map.envIcon = envMeta.envIcon;
  map.supportedVehicles = envMeta.supportedVehicles;
  map.supportedDomains = envMeta.supportedDomains;
  map.previewImage = `/images/map_previews/${map.id}.png`;

  if (!map.bases) map.bases = { player: {}, enemy: {} };

  // Generate or complete standardized 16 structures per map (8 player, 8 enemy)
  for (const team of ['player', 'enemy']) {
    const isP = (team === 'player');
    const teamBases = map.bases[team];
    if (!teamBases) continue;

    const af = teamBases.airfield;
    const gb = teamBases.ground_base;
    const np = teamBases.naval_port;

    const prefix = `${map.id}_${isP ? 'p' : 'e'}`;

    if (af) {
      const px = af.position.x;
      const py = af.position.y;
      const pz = af.position.z;
      const sign = isP ? 1 : -1;

      af.structures = [
        {
          id: `struct_${prefix}_radar`,
          name: isP ? 'Airbase EW Radar Tower' : 'Hostile EW Radar Array',
          nameFa: isP ? 'دکل رادار هشدار هوایی آلفا' : 'رادار هشدار زودهنگام متخاصم',
          type: 'radar',
          position: { x: Number((px - 25 * sign).toFixed(1)), y: Number((py + 2.0).toFixed(1)), z: Number((pz + 30 * sign).toFixed(1)) },
          hp: 350,
          maxHp: 350,
          points: 50,
          isCapturable: false,
          isDestroyed: false
        },
        {
          id: `struct_${prefix}_sam`,
          name: isP ? 'Airfield Defense SAM Battery' : 'Hostile Airfield SAM Site',
          nameFa: isP ? 'سامانه موشکی پدافند فرودگاه' : 'سایت پدافند موشکی هوایی دشمن',
          type: 'sam',
          position: { x: Number((px + 28 * sign).toFixed(1)), y: Number((py + 1.0).toFixed(1)), z: Number((pz - 35 * sign).toFixed(1)) },
          hp: 300,
          maxHp: 300,
          points: 60,
          isCapturable: false,
          isDestroyed: false
        },
        {
          id: `struct_${prefix}_fuel`,
          name: isP ? 'Aviation Fuel Storage Depot' : 'Enemy Jet Fuel Depots',
          nameFa: isP ? 'مخزن سوخت هوانوردی و مهمات' : 'انبار سوخت جت و تجهیزات متخاصم',
          type: 'depot',
          position: { x: Number((px - 40 * sign).toFixed(1)), y: Number((py + 0.5).toFixed(1)), z: Number((pz + 10 * sign).toFixed(1)) },
          hp: 400,
          maxHp: 400,
          points: 75,
          isCapturable: false,
          isDestroyed: false
        },
        {
          id: `struct_${prefix}_hangar`,
          name: isP ? 'Aircraft Maintenance Hangar' : 'Hostile Flight Line Hangar',
          nameFa: isP ? 'آشیانه تعمیرات و نگهداری جنگنده' : 'آشیانه تسلیحات پروازی دشمن',
          type: 'hangar',
          position: { x: Number((px + 45 * sign).toFixed(1)), y: Number((py).toFixed(1)), z: Number((pz + 25 * sign).toFixed(1)) },
          hp: 500,
          maxHp: 500,
          points: 80,
          isCapturable: false,
          isDestroyed: false
        }
      ];
    }

    if (gb) {
      const px = gb.position.x;
      const py = gb.position.y;
      const pz = gb.position.z;
      const sign = isP ? 1 : -1;

      gb.structures = [
        {
          id: `struct_${prefix}_hq`,
          name: isP ? 'Forward Command Bunker HQ' : 'Enemy Tactical Command Post',
          nameFa: isP ? 'پناهگاه فرماندهی تاکتیکی پیشرو' : 'پست فرماندهی و ستاد دشمن',
          type: 'bunker',
          position: { x: Number((px - 15 * sign).toFixed(1)), y: Number((py + 0.5).toFixed(1)), z: Number((pz - 20 * sign).toFixed(1)) },
          hp: 600,
          maxHp: 600,
          points: 100,
          isCapturable: true,
          isDestroyed: false
        },
        {
          id: `struct_${prefix}_gdepot`,
          name: isP ? 'Armor Logistics & Ammo Depot' : 'Enemy Munitions Staging Depot',
          nameFa: isP ? 'انبار آماد و مهمات زرهی' : 'زاغه مهمات و لجستیک دشمن',
          type: 'depot',
          position: { x: Number((px + 22 * sign).toFixed(1)), y: Number((py).toFixed(1)), z: Number((pz + 18 * sign).toFixed(1)) },
          hp: 400,
          maxHp: 400,
          points: 70,
          isCapturable: false,
          isDestroyed: false
        }
      ];
    }

    if (np) {
      const px = np.position.x;
      const py = np.position.y;
      const pz = np.position.z;
      const sign = isP ? 1 : -1;

      np.structures = [
        {
          id: `struct_${prefix}_nradar`,
          name: isP ? 'Coastal Surveillance Radar' : 'Hostile Coastal Radar Tower',
          nameFa: isP ? 'رادار پایش و مراقبت ساحلی' : 'دکل رادار ساحلی متخاصم',
          type: 'radar',
          position: { x: Number((px - 20 * sign).toFixed(1)), y: Number((py + 4.0).toFixed(1)), z: Number((pz - 20 * sign).toFixed(1)) },
          hp: 350,
          maxHp: 350,
          points: 50,
          isCapturable: false,
          isDestroyed: false
        },
        {
          id: `struct_${prefix}_pier`,
          name: isP ? 'Deepwater Naval Mooring Pier' : 'Hostile Naval Docking Pier',
          nameFa: isP ? 'اسکله بارگیری و سوخت‌رسانی ناوشکن' : 'اسکله پهلوگیری ناوگان متخاصم',
          type: 'pier',
          position: { x: Number((px + 15 * sign).toFixed(1)), y: Number((py + 1.0).toFixed(1)), z: Number((pz + 15 * sign).toFixed(1)) },
          hp: 450,
          maxHp: 450,
          points: 60,
          isCapturable: false,
          isDestroyed: false
        }
      ];
    }
  }
}

fs.writeFileSync(mapsPath, JSON.stringify(mapsConfig, null, 2), 'utf8');
fs.writeFileSync(publicMapsPath, JSON.stringify(mapsConfig, null, 2), 'utf8');
console.log('Successfully updated both data/maps.json and public/data/maps.json!');
