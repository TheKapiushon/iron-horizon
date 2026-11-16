/**
 * Script to update data/units.json with expanded loadoutSlots and 5 presets per vehicle:
 * air_superiority, strike, sead, anti_ship, ferry.
 */
import fs from 'fs';
import path from 'path';

const unitsPath = path.resolve('data/units.json');
const data = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));
const units = data.units;

// Standard Class Slots
const SLOTS_FIGHTER_USA = [
  {
    slot: 1,
    name: 'Internal Cannon',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['fighter_cannon_20mm', 'aircraft_gatling_30mm'],
    defaultWeaponId: 'fighter_cannon_20mm',
    defaultAmmo: 400
  },
  {
    slot: 2,
    name: 'Wingtip Pylons (IR Dogfight)',
    mountType: 'external pylon',
    allowedCategories: ['air-to-air missile'],
    allowedWeapons: ['aim_9x', 'aam_short_heat', 'aim_7', 'r_73'],
    defaultWeaponId: 'aim_9x',
    defaultAmmo: 2
  },
  {
    slot: 3,
    name: 'Inboard Wing Pylons (Radar BVR / Strike)',
    mountType: 'external pylon',
    allowedCategories: ['air-to-air missile', 'anti-radiation missile', 'anti-ship missile', 'guided bomb'],
    allowedWeapons: ['aim_120', 'aam_med_radar', 'aim_7', 'agm_88', 'harpoon', 'gbu_12', 'bomb_guided_gbu'],
    defaultWeaponId: 'aim_120',
    defaultAmmo: 2
  },
  {
    slot: 4,
    name: 'Mid-Wing Station (Precision Guided / Rockets)',
    mountType: 'external pylon',
    allowedCategories: ['guided bomb', 'air-to-ground missile', 'rocket', 'free-fall bomb', 'air-to-air missile'],
    allowedWeapons: ['gbu_12', 'bomb_guided_gbu', 'gbu_39', 'agm_65', 'agm_maverick', 's8_rocket', 'rocket_pod_unguided', 'mk_82', 'bomb_500lb', 'aim_120'],
    defaultWeaponId: 'gbu_12',
    defaultAmmo: 2
  },
  {
    slot: 5,
    name: 'Centerline Heavy Pylon (Heavy Bomb / Standoff)',
    mountType: 'external pylon',
    allowedCategories: ['guided bomb', 'free-fall bomb', 'land-attack cruise missile', 'anti-ship missile', 'air-to-air missile', 'anti-radiation missile'],
    allowedWeapons: ['gbu_31', 'mk_84', 'bomb_2000lb', 'agm_154', 'agm_158', 'harpoon', 'aim_7', 'agm_88'],
    defaultWeaponId: 'gbu_31',
    defaultAmmo: 1
  },
  {
    slot: 6,
    name: 'Auxiliary Multi-Role Station',
    mountType: 'external pylon',
    allowedCategories: ['free-fall bomb', 'guided bomb', 'rocket', 'air-to-air missile', 'air-to-ground missile'],
    allowedWeapons: ['mk_82', 'bomb_500lb', 'gbu_39', 's8_rocket', 'rocket_pod_unguided', 'aim_9x', 'aam_short_heat', 'aim_120', 'agm_65'],
    defaultWeaponId: 'mk_82',
    defaultAmmo: 2
  }
];

const SLOTS_FIGHTER_RUS = [
  {
    slot: 1,
    name: 'Internal Cannon',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['fighter_cannon_20mm', 'aircraft_gatling_30mm'],
    defaultWeaponId: 'fighter_cannon_20mm',
    defaultAmmo: 300
  },
  {
    slot: 2,
    name: 'Wingtip Pylons (IR Dogfight)',
    mountType: 'external pylon',
    allowedCategories: ['air-to-air missile'],
    allowedWeapons: ['r_73', 'aam_short_heat', 'r_27'],
    defaultWeaponId: 'r_73',
    defaultAmmo: 2
  },
  {
    slot: 3,
    name: 'Inboard Wing Pylons (Radar BVR / Strike)',
    mountType: 'external pylon',
    allowedCategories: ['air-to-air missile', 'anti-radiation missile', 'anti-ship missile', 'guided bomb'],
    allowedWeapons: ['r_77', 'aam_med_radar', 'r_27', 'kh_31', 'kh_35', 'kab_500'],
    defaultWeaponId: 'r_77',
    defaultAmmo: 2
  },
  {
    slot: 4,
    name: 'Mid-Wing Station (Precision Guided / Rockets)',
    mountType: 'external pylon',
    allowedCategories: ['guided bomb', 'air-to-ground missile', 'rocket', 'free-fall bomb', 'air-to-air missile'],
    allowedWeapons: ['kab_500', 'bomb_guided_gbu', 'kh_59', 's8_rocket', 'rocket_pod_unguided', 'fab_500', 'r_77'],
    defaultWeaponId: 'kab_500',
    defaultAmmo: 2
  },
  {
    slot: 5,
    name: 'Centerline Heavy Pylon (Heavy Bomb / Anti-Ship)',
    mountType: 'external pylon',
    allowedCategories: ['guided bomb', 'free-fall bomb', 'land-attack cruise missile', 'anti-ship missile', 'air-to-air missile', 'anti-radiation missile'],
    allowedWeapons: ['fab_1500', 'fab_500', 'kh_31', 'kh_35', 'p800_oniks', 'r_27', 'kh_101'],
    defaultWeaponId: 'fab_500',
    defaultAmmo: 1
  },
  {
    slot: 6,
    name: 'Auxiliary Multi-Role Station',
    mountType: 'external pylon',
    allowedCategories: ['free-fall bomb', 'guided bomb', 'rocket', 'air-to-air missile'],
    allowedWeapons: ['fab_500', 'kab_500', 's8_rocket', 'rocket_pod_unguided', 'r_73', 'r_77'],
    defaultWeaponId: 's8_rocket',
    defaultAmmo: 20
  }
];

const SLOTS_BOMBER_USA = [
  {
    slot: 1,
    name: 'Forward Bay (Heavy Bomb / Cruise)',
    mountType: 'internal bay',
    allowedCategories: ['free-fall bomb', 'guided bomb', 'land-attack cruise missile'],
    allowedWeapons: ['mk_84', 'bomb_2000lb', 'gbu_31', 'agm_158', 'bomber_heavy_bomb_freefall', 'mk_82'],
    defaultWeaponId: 'mk_84',
    defaultAmmo: 4
  },
  {
    slot: 2,
    name: 'Mid Rotary Bay (Guided / General Bombs)',
    mountType: 'internal bay',
    allowedCategories: ['guided bomb', 'free-fall bomb'],
    allowedWeapons: ['gbu_39', 'mk_82', 'bomb_500lb', 'bomber_guided_heavy_bomb', 'bomber_cluster_bomb', 'gbu_31'],
    defaultWeaponId: 'gbu_39',
    defaultAmmo: 8
  },
  {
    slot: 3,
    name: 'Aft Standoff Bay (Strategic Cruise / Heavy Bomb)',
    mountType: 'internal bay',
    allowedCategories: ['land-attack cruise missile', 'guided bomb', 'free-fall bomb'],
    allowedWeapons: ['agm_158', 'gbu_31', 'mk_84', 'bomber_cluster_bomb', 'mk_82'],
    defaultWeaponId: 'agm_158',
    defaultAmmo: 2
  }
];

const SLOTS_BOMBER_RUS = [
  {
    slot: 1,
    name: 'Forward Bay (Heavy Demolition / Cruise)',
    mountType: 'internal bay',
    allowedCategories: ['free-fall bomb', 'guided bomb', 'land-attack cruise missile'],
    allowedWeapons: ['fab_1500', 'fab_500', 'kh_101', 'bomber_heavy_bomb_freefall', 'kab_500'],
    defaultWeaponId: 'fab_1500',
    defaultAmmo: 2
  },
  {
    slot: 2,
    name: 'Mid Rotary Bay (Guided / General Bombs)',
    mountType: 'internal bay',
    allowedCategories: ['guided bomb', 'free-fall bomb'],
    allowedWeapons: ['kab_500', 'fab_500', 'bomber_guided_heavy_bomb', 'bomber_cluster_bomb'],
    defaultWeaponId: 'kab_500',
    defaultAmmo: 4
  },
  {
    slot: 3,
    name: 'Aft Standoff Bay (Strategic Cruise / Heavy Bomb)',
    mountType: 'internal bay',
    allowedCategories: ['land-attack cruise missile', 'guided bomb', 'free-fall bomb'],
    allowedWeapons: ['kh_101', 'fab_1500', 'kab_500', 'bomber_cluster_bomb', 'fab_500'],
    defaultWeaponId: 'kh_101',
    defaultAmmo: 2
  }
];

const SLOTS_TANK = [
  {
    slot: 1,
    name: 'Main Gun (Kinetic Penetrator AP / ATGM)',
    mountType: 'turret',
    allowedCategories: ['cannon', 'anti-tank missile'],
    allowedWeapons: ['tank_ammo_ap', 'tank_cannon_120mm_ap', 'tank_cannon_125mm_ap', 'tank_cannon_75mm_ap', 'tank_cannon_105mm_ap', 'tank_ammo_atgm', 'tank_ammo_he', 'tank_ammo_smoke'],
    defaultWeaponId: 'tank_ammo_ap',
    defaultAmmo: 1
  },
  {
    slot: 2,
    name: 'Main Gun (Chemical HEAT / HE)',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['tank_ammo_heat', 'tank_cannon_120mm_heat', 'tank_ammo_he', 'tank_cannon_120mm_he', 'tank_cannon_125mm_he', 'tank_cannon_75mm_he', 'tank_ammo_smoke', 'tank_ammo_ap'],
    defaultWeaponId: 'tank_ammo_heat',
    defaultAmmo: 1
  },
  {
    slot: 3,
    name: 'Main Gun (Specialized Smoke / ATGM / AP)',
    mountType: 'turret',
    allowedCategories: ['cannon', 'anti-tank missile', 'smoke'],
    allowedWeapons: ['tank_ammo_smoke', 'tank_cannon_75mm_smoke', 'tank_ammo_atgm', 'tank_ammo_he', 'tank_ammo_heat', 'tank_ammo_ap'],
    defaultWeaponId: 'tank_ammo_smoke',
    defaultAmmo: 1
  },
  {
    slot: 4,
    name: 'Coaxial Machine Gun',
    mountType: 'turret',
    allowedCategories: ['MG'],
    allowedWeapons: ['tank_coax_mg'],
    defaultWeaponId: 'tank_coax_mg',
    defaultAmmo: 250
  }
];

const SLOTS_SHIP_USA = [
  {
    slot: 1,
    name: 'Main Naval Battery (HE Shell)',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['naval_battery_127mm', 'naval_battery_128mm_he', 'naval_battery_128mm_ap', 'naval_battery_128mm_sap', 'ship_gun'],
    defaultWeaponId: 'naval_battery_127mm',
    defaultAmmo: 20
  },
  {
    slot: 2,
    name: 'Dual-Purpose Anti-Air Battery (40mm)',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['ship_aa_cannon_40mm', 'naval_battery_128mm_ap'],
    defaultWeaponId: 'ship_aa_cannon_40mm',
    defaultAmmo: 40
  },
  {
    slot: 3,
    name: 'Point-Defense CIWS (Phalanx)',
    mountType: 'turret',
    allowedCategories: ['CIWS', 'cannon'],
    allowedWeapons: ['ship_ciws_phalanx', 'ship_ciws', 'ship_aa_cannon_40mm'],
    defaultWeaponId: 'ship_ciws_phalanx',
    defaultAmmo: 1500
  },
  {
    slot: 4,
    name: 'VLS Cell Group Alpha (Land-Attack Cruise / Anti-Ship)',
    mountType: 'VLS',
    allowedCategories: ['land-attack cruise missile', 'anti-ship missile', 'SAM'],
    allowedWeapons: ['tomahawk', 'ship_cruise_missile', 'ship_land_attack', 'harpoon', 'sm_2'],
    defaultWeaponId: 'tomahawk',
    defaultAmmo: 8
  },
  {
    slot: 5,
    name: 'VLS / Deck Missile Cell Group Beta (Anti-Ship / Land-Attack)',
    mountType: 'VLS',
    allowedCategories: ['anti-ship missile', 'land-attack cruise missile', 'SAM'],
    allowedWeapons: ['harpoon', 'ship_heavy_asm', 'ship_asm_missile', 'ship_anti_ship', 'tomahawk', 'sm_2'],
    defaultWeaponId: 'harpoon',
    defaultAmmo: 4
  },
  {
    slot: 6,
    name: 'VLS Fleet Air Defense SAM (SM-2 / Interceptor)',
    mountType: 'VLS',
    allowedCategories: ['SAM', 'anti-ship missile'],
    allowedWeapons: ['sm_2', 'ship_sam', 'harpoon'],
    defaultWeaponId: 'sm_2',
    defaultAmmo: 16
  }
];

const SLOTS_SHIP_RUS = [
  {
    slot: 1,
    name: 'Main Naval Battery (Heavy AK-130)',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['naval_battery_127mm', 'naval_battery_128mm_he', 'naval_battery_128mm_ap', 'naval_battery_128mm_sap', 'ship_gun'],
    defaultWeaponId: 'naval_battery_127mm',
    defaultAmmo: 20
  },
  {
    slot: 2,
    name: 'Dual-Purpose Anti-Air Battery (40mm)',
    mountType: 'turret',
    allowedCategories: ['cannon'],
    allowedWeapons: ['ship_aa_cannon_40mm', 'naval_battery_128mm_ap'],
    defaultWeaponId: 'ship_aa_cannon_40mm',
    defaultAmmo: 40
  },
  {
    slot: 3,
    name: 'Point-Defense CIWS (AK-630)',
    mountType: 'turret',
    allowedCategories: ['CIWS', 'cannon'],
    allowedWeapons: ['ship_ciws_phalanx', 'ship_ciws', 'ship_aa_cannon_40mm'],
    defaultWeaponId: 'ship_ciws_phalanx',
    defaultAmmo: 1500
  },
  {
    slot: 4,
    name: 'VLS Cell Group Alpha (Land-Attack Kalibr / ASM)',
    mountType: 'VLS',
    allowedCategories: ['land-attack cruise missile', 'anti-ship missile', 'SAM'],
    allowedWeapons: ['kalibr', 'ship_cruise_missile', 'ship_land_attack', 'p800_oniks', 'kh_35', 'sm_2'],
    defaultWeaponId: 'kalibr',
    defaultAmmo: 8
  },
  {
    slot: 5,
    name: 'VLS / Deck Missile Cell Group Beta (Oniks / Kh-35)',
    mountType: 'VLS',
    allowedCategories: ['anti-ship missile', 'land-attack cruise missile', 'SAM'],
    allowedWeapons: ['p800_oniks', 'kh_35', 'ship_heavy_asm', 'ship_anti_ship', 'kalibr', 'sm_2'],
    defaultWeaponId: 'p800_oniks',
    defaultAmmo: 4
  },
  {
    slot: 6,
    name: 'VLS Fleet Air Defense SAM (SM-2 / Redut)',
    mountType: 'VLS',
    allowedCategories: ['SAM', 'anti-ship missile'],
    allowedWeapons: ['sm_2', 'ship_sam', 'p800_oniks', 'kh_35'],
    defaultWeaponId: 'sm_2',
    defaultAmmo: 16
  }
];

const SLOTS_SAM = [
  {
    slot: 1,
    name: 'Surface-to-Air Missile Canisters',
    mountType: 'turret',
    allowedCategories: ['SAM'],
    allowedWeapons: ['sam_interceptor_long', 'sam_missile_long', 'sam_interceptor_med', 'sam_missile_med', 'sam_interceptor_short', 'sam_missile_short'],
    defaultWeaponId: 'sam_interceptor_med',
    defaultAmmo: 4
  }
];

// Presets Builders
function getFighterPresets(isRussian) {
  const shortAam = isRussian ? 'r_73' : 'aim_9x';
  const medAam = isRussian ? 'r_77' : 'aim_120';
  const sarhAam = isRussian ? 'r_27' : 'aim_7';
  const arm = isRussian ? 'kh_31' : 'agm_88';
  const sdb = isRussian ? 'kab_500' : 'gbu_39';
  const lgb = isRussian ? 'kab_500' : 'gbu_12';
  const asm = isRussian ? 'kh_35' : 'harpoon';
  const agm = isRussian ? 'kh_59' : 'agm_65';
  const hvyBomb = isRussian ? 'fab_1500' : 'gbu_31';
  const genBomb = isRussian ? 'fab_500' : 'mk_82';

  return {
    air_superiority: {
      name: 'Air Superiority',
      nameFa: 'برتری هوایی',
      loadout: [
        { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
        { slot: 2, weaponId: shortAam, ammo: 2 },
        { slot: 3, weaponId: medAam, ammo: 2 },
        { slot: 4, weaponId: medAam, ammo: 2 },
        { slot: 5, weaponId: sarhAam, ammo: 2 },
        { slot: 6, weaponId: shortAam, ammo: 2 }
      ]
    },
    strike: {
      name: 'Strike',
      nameFa: 'حمله زمینی ضربتی',
      loadout: [
        { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
        { slot: 2, weaponId: shortAam, ammo: 2 },
        { slot: 3, weaponId: lgb, ammo: 2 },
        { slot: 4, weaponId: sdb, ammo: 2 },
        { slot: 5, weaponId: isRussian ? 'fab_500' : 'gbu_31', ammo: 1 },
        { slot: 6, weaponId: genBomb, ammo: 2 }
      ]
    },
    sead: {
      name: 'SEAD',
      nameFa: 'سرکوب پدافند هوایی',
      loadout: [
        { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
        { slot: 2, weaponId: shortAam, ammo: 2 },
        { slot: 3, weaponId: arm, ammo: 2 },
        { slot: 4, weaponId: sdb, ammo: 2 },
        { slot: 5, weaponId: isRussian ? 'kh_31' : 'agm_154', ammo: 1 },
        { slot: 6, weaponId: medAam, ammo: 2 }
      ]
    },
    anti_ship: {
      name: 'Anti-Ship',
      nameFa: 'تهاجم ضدکشتی',
      loadout: [
        { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
        { slot: 2, weaponId: shortAam, ammo: 2 },
        { slot: 3, weaponId: asm, ammo: 2 },
        { slot: 4, weaponId: agm, ammo: 2 },
        { slot: 5, weaponId: asm, ammo: 1 },
        { slot: 6, weaponId: medAam, ammo: 2 }
      ]
    },
    ferry: {
      name: 'Ferry',
      nameFa: 'انتقال و برد بلند',
      loadout: [
        { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
        { slot: 2, weaponId: shortAam, ammo: 2 },
        { slot: 3, weaponId: shortAam, ammo: 2 },
        { slot: 4, weaponId: genBomb, ammo: 1 },
        { slot: 5, weaponId: genBomb, ammo: 1 },
        { slot: 6, weaponId: shortAam, ammo: 1 }
      ]
    }
  };
}

function getBomberPresets(isRussian) {
  const hvy = isRussian ? 'fab_1500' : 'mk_84';
  const guided = isRussian ? 'kab_500' : 'gbu_31';
  const sdb = isRussian ? 'kab_500' : 'gbu_39';
  const cruise = isRussian ? 'kh_101' : 'agm_158';
  const gen = isRussian ? 'fab_500' : 'mk_82';

  return {
    air_superiority: {
      name: 'Air Superiority',
      nameFa: 'حمله به پایگاه‌های هوایی',
      loadout: [
        { slot: 1, weaponId: guided, ammo: 2 },
        { slot: 2, weaponId: sdb, ammo: 4 },
        { slot: 3, weaponId: cruise, ammo: 2 }
      ]
    },
    strike: {
      name: 'Strike',
      nameFa: 'بمباران استراتژیک سنگین',
      loadout: [
        { slot: 1, weaponId: hvy, ammo: 4 },
        { slot: 2, weaponId: gen, ammo: 8 },
        { slot: 3, weaponId: hvy, ammo: 2 }
      ]
    },
    sead: {
      name: 'SEAD',
      nameFa: 'سرکوب موشکی دورایستا',
      loadout: [
        { slot: 1, weaponId: cruise, ammo: 2 },
        { slot: 2, weaponId: sdb, ammo: 8 },
        { slot: 3, weaponId: cruise, ammo: 2 }
      ]
    },
    anti_ship: {
      name: 'Anti-Ship',
      nameFa: 'تهاجم دریایی دوربرد',
      loadout: [
        { slot: 1, weaponId: cruise, ammo: 4 },
        { slot: 2, weaponId: guided, ammo: 2 },
        { slot: 3, weaponId: cruise, ammo: 2 }
      ]
    },
    ferry: {
      name: 'Ferry',
      nameFa: 'پرواز بدون مهمات / ترانزیت',
      loadout: [
        { slot: 1, weaponId: gen, ammo: 2 },
        { slot: 2, weaponId: sdb, ammo: 2 },
        { slot: 3, weaponId: gen, ammo: 2 }
      ]
    }
  };
}

function getTankPresets() {
  return {
    air_superiority: {
      name: 'Air Superiority',
      nameFa: 'دوئل تانک (برتری زرهی)',
      loadout: [
        { slot: 1, weaponId: 'tank_ammo_ap', ammo: 1 },
        { slot: 2, weaponId: 'tank_ammo_heat', ammo: 1 },
        { slot: 3, weaponId: 'tank_ammo_atgm', ammo: 1 },
        { slot: 4, weaponId: 'tank_coax_mg', ammo: 250 }
      ]
    },
    strike: {
      name: 'Strike',
      nameFa: 'حمله به استحکامات',
      loadout: [
        { slot: 1, weaponId: 'tank_ammo_he', ammo: 1 },
        { slot: 2, weaponId: 'tank_ammo_heat', ammo: 1 },
        { slot: 3, weaponId: 'tank_ammo_smoke', ammo: 1 },
        { slot: 4, weaponId: 'tank_coax_mg', ammo: 250 }
      ]
    },
    sead: {
      name: 'SEAD',
      nameFa: 'نفوذ در سایه پرده دود',
      loadout: [
        { slot: 1, weaponId: 'tank_ammo_smoke', ammo: 1 },
        { slot: 2, weaponId: 'tank_ammo_ap', ammo: 1 },
        { slot: 3, weaponId: 'tank_ammo_atgm', ammo: 1 },
        { slot: 4, weaponId: 'tank_coax_mg', ammo: 250 }
      ]
    },
    anti_ship: {
      name: 'Anti-Ship',
      nameFa: 'دفاع ساحلی نفوذگر',
      loadout: [
        { slot: 1, weaponId: 'tank_ammo_atgm', ammo: 1 },
        { slot: 2, weaponId: 'tank_ammo_ap', ammo: 1 },
        { slot: 3, weaponId: 'tank_ammo_heat', ammo: 1 },
        { slot: 4, weaponId: 'tank_coax_mg', ammo: 250 }
      ]
    },
    ferry: {
      name: 'Ferry',
      nameFa: 'گشت سبک / رژه',
      loadout: [
        { slot: 1, weaponId: 'tank_ammo_ap', ammo: 1 },
        { slot: 2, weaponId: 'tank_ammo_smoke', ammo: 1 },
        { slot: 3, weaponId: 'tank_ammo_he', ammo: 1 },
        { slot: 4, weaponId: 'tank_coax_mg', ammo: 250 }
      ]
    }
  };
}

function getShipPresets(isRussian) {
  const cruise = isRussian ? 'kalibr' : 'tomahawk';
  const asm = isRussian ? 'p800_oniks' : 'harpoon';

  return {
    air_superiority: {
      name: 'Air Superiority',
      nameFa: 'اسکورت پدافند هوایی ناوگان',
      loadout: [
        { slot: 1, weaponId: 'naval_battery_127mm', ammo: 20 },
        { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
        { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 1500 },
        { slot: 4, weaponId: 'sm_2', ammo: 16 },
        { slot: 5, weaponId: asm, ammo: 4 },
        { slot: 6, weaponId: 'sm_2', ammo: 16 }
      ]
    },
    strike: {
      name: 'Strike',
      nameFa: 'بمباران ساحلی و کروز زمینی',
      loadout: [
        { slot: 1, weaponId: 'naval_battery_128mm_he', ammo: 20 },
        { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
        { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 1500 },
        { slot: 4, weaponId: cruise, ammo: 8 },
        { slot: 5, weaponId: asm, ammo: 4 },
        { slot: 6, weaponId: 'sm_2', ammo: 16 }
      ]
    },
    sead: {
      name: 'SEAD',
      nameFa: 'سرکوب رادارهای ساحلی',
      loadout: [
        { slot: 1, weaponId: 'naval_battery_127mm', ammo: 20 },
        { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
        { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 1500 },
        { slot: 4, weaponId: cruise, ammo: 8 },
        { slot: 5, weaponId: cruise, ammo: 8 },
        { slot: 6, weaponId: 'sm_2', ammo: 16 }
      ]
    },
    anti_ship: {
      name: 'Anti-Ship',
      nameFa: 'تهاجم به ناوگروه دشمن',
      loadout: [
        { slot: 1, weaponId: 'naval_battery_128mm_ap', ammo: 20 },
        { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
        { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 1500 },
        { slot: 4, weaponId: asm, ammo: 4 },
        { slot: 5, weaponId: asm, ammo: 4 },
        { slot: 6, weaponId: 'sm_2', ammo: 16 }
      ]
    },
    ferry: {
      name: 'Ferry',
      nameFa: 'گشت دریایی امن',
      loadout: [
        { slot: 1, weaponId: 'naval_battery_127mm', ammo: 20 },
        { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
        { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 1500 },
        { slot: 4, weaponId: asm, ammo: 4 },
        { slot: 5, weaponId: 'sm_2', ammo: 16 },
        { slot: 6, weaponId: asm, ammo: 4 }
      ]
    }
  };
}

function getSamPresets(isLongRange) {
  const primaryMissile = isLongRange ? 'sam_interceptor_long' : 'sam_interceptor_med';

  return {
    air_superiority: {
      name: 'Air Superiority',
      nameFa: 'رهگیری راهبردی ارتفاع بالا',
      loadout: [
        { slot: 1, weaponId: primaryMissile, ammo: 4 }
      ]
    },
    strike: {
      name: 'Strike',
      nameFa: 'پوشش پدافندی نقطه حساس',
      loadout: [
        { slot: 1, weaponId: 'sam_interceptor_med', ammo: 4 }
      ]
    },
    sead: {
      name: 'SEAD',
      nameFa: 'دفاع نقطه‌ای و کمین هوایی',
      loadout: [
        { slot: 1, weaponId: 'sam_interceptor_short', ammo: 8 }
      ]
    },
    anti_ship: {
      name: 'Anti-Ship',
      nameFa: 'چتر پدافند ساحلی',
      loadout: [
        { slot: 1, weaponId: primaryMissile, ammo: 4 }
      ]
    },
    ferry: {
      name: 'Ferry',
      nameFa: 'حرکت ستونی / ترانزیت',
      loadout: [
        { slot: 1, weaponId: 'sam_interceptor_med', ammo: 4 }
      ]
    }
  };
}

// Apply to all units in units.json
for (const [id, u] of Object.entries(units)) {
  const isRussian = (u.country === 'Russia' || u.faction === 'russia' || id.includes('su-') || id.includes('mig-') || id.includes('tu-') || id.includes('t-') || id.includes('s-400') || id.includes('kirov') || id.includes('slava') || id.includes('pantsir'));
  const isAirDefense = (u.baseClass === 'sam_long' || u.baseClass === 'sam_medium' || id.includes('sam') || id.includes('s-400') || id.includes('patriot') || id.includes('pantsir') || id.includes('avenger') || id.includes('shorad'));
  const baseClass = isAirDefense ? (id.includes('long') || id.includes('s-400') ? 'sam_long' : 'sam_medium') : (u.baseClass || (u.domain === 'air' ? (u.cruiseAltitude >= 90 ? 'bomber' : 'fighter') : (u.domain === 'sea' ? 'ship' : 'tank')));

  if (baseClass === 'fighter' || (u.domain === 'air' && u.cruiseAltitude < 90)) {
    u.loadoutSlots = isRussian ? JSON.parse(JSON.stringify(SLOTS_FIGHTER_RUS)) : JSON.parse(JSON.stringify(SLOTS_FIGHTER_USA));
    u.presets = getFighterPresets(isRussian);
  } else if (baseClass === 'bomber' || (u.domain === 'air' && u.cruiseAltitude >= 90)) {
    u.loadoutSlots = isRussian ? JSON.parse(JSON.stringify(SLOTS_BOMBER_RUS)) : JSON.parse(JSON.stringify(SLOTS_BOMBER_USA));
    u.presets = getBomberPresets(isRussian);
  } else if (isAirDefense) {
    const isLong = (baseClass === 'sam_long' || id.includes('s-400') || id.includes('long'));
    u.loadoutSlots = JSON.parse(JSON.stringify(SLOTS_SAM));
    u.presets = getSamPresets(isLong);
  } else if (baseClass === 'ship' || u.domain === 'sea') {
    u.loadoutSlots = isRussian ? JSON.parse(JSON.stringify(SLOTS_SHIP_RUS)) : JSON.parse(JSON.stringify(SLOTS_SHIP_USA));
    u.presets = getShipPresets(isRussian);
    u.maxPayloadWeight = Math.max(u.maxPayloadWeight || 0, 75000);
  } else if (baseClass === 'tank' || u.domain === 'land') {
    u.loadoutSlots = JSON.parse(JSON.stringify(SLOTS_TANK));
    u.presets = getTankPresets();
  }
}

fs.writeFileSync(unitsPath, JSON.stringify(data, null, 2), 'utf8');
console.log('Successfully updated units.json with loadoutSlots and presets across all', Object.keys(units).length, 'units!');
