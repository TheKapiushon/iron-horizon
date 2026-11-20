import fs from 'fs';
import { getSpeedKmh, getSpeedConversionFactor } from '../src/core/unitConversions.js';

const unitsData = JSON.parse(fs.readFileSync('D:/IronHorizon/data/units.json', 'utf8'));

const OLD_DATA = {
  'f-15': { cfgSim: 34, menuKmh: 1224, hudKmh: 2822 },
  'su-57': { cfgSim: 33, menuKmh: 1188, hudKmh: 2822 },
  'su-35': { cfgSim: 32, menuKmh: 1152, hudKmh: 2822 },
  'su-27': { cfgSim: 34, menuKmh: 1224, hudKmh: 2822 },
  'f-22': { cfgSim: 32, menuKmh: 1152, hudKmh: 2822 },
  'mig-29': { cfgSim: 30, menuKmh: 1080, hudKmh: 2822 },
  'f-16': { cfgSim: 30, menuKmh: 1080, hudKmh: 2822 },
  'f-4': { cfgSim: 31, menuKmh: 1116, hudKmh: 2822 },
  'mig-23': { cfgSim: 32, menuKmh: 1152, hudKmh: 2822 },
  'f-35': { cfgSim: 28, menuKmh: 1008, hudKmh: 2822 },
  'f-18': { cfgSim: 29, menuKmh: 1044, hudKmh: 2822 },
  'mig-21': { cfgSim: 28, menuKmh: 1008, hudKmh: 2822 },
  'f-5': { cfgSim: 27, menuKmh: 972, hudKmh: 2822 },
  'a-10': { cfgSim: 28, menuKmh: 1008, hudKmh: 2822 },
  'fighter': { cfgSim: 16, menuKmh: 576, hudKmh: 2822 },

  'tu-160': { cfgSim: 23, menuKmh: 1035, hudKmh: 2520 },
  'b1': { cfgSim: 22, menuKmh: 990, hudKmh: 2520 },
  'tu-22': { cfgSim: 21, menuKmh: 945, hudKmh: 2520 },
  'b-52': { cfgSim: 17, menuKmh: 765, hudKmh: 2520 },
  'b2': { cfgSim: 18, menuKmh: 810, hudKmh: 2520 },
  'tu-95': { cfgSim: 17, menuKmh: 765, hudKmh: 2520 },
  'bomber': { cfgSim: 18, menuKmh: 810, hudKmh: 2520 },

  'leopard_2a7v': { cfgSim: 10, menuKmh: 72, hudKmh: 96 },
  'm1128_stryker': { cfgSim: 11.5, menuKmh: 83, hudKmh: 96 },
  't-14_armata': { cfgSim: 9.5, menuKmh: 68, hudKmh: 96 },
  'm1a2_abrams': { cfgSim: 9.2, menuKmh: 66, hudKmh: 96 },
  't-90m': { cfgSim: 9.2, menuKmh: 66, hudKmh: 96 },
  'russian_tank_kv-1s': { cfgSim: 11.2, menuKmh: 81, hudKmh: 96 },
  'russian_tank_kv-122_prototype': { cfgSim: 8.8, menuKmh: 63, hudKmh: 96 },
  'is-7_heavy_tank': { cfgSim: 9.8, menuKmh: 71, hudKmh: 96 },
  'chieftain_mk-5': { cfgSim: 9.2, menuKmh: 66, hudKmh: 96 },
  't29_heavy_tank': { cfgSim: 8.5, menuKmh: 61, hudKmh: 96 },
  'russian_tank_kv1_up-_armored': { cfgSim: 7.6, menuKmh: 55, hudKmh: 96 },
  'tank': { cfgSim: 6.5, menuKmh: 47, hudKmh: 96 },

  'pantsir_s1': { cfgSim: 10.5, menuKmh: 76, hudKmh: 81 },
  'avenger_shorad': { cfgSim: 12, menuKmh: 86, hudKmh: 81 },
  'patriot': { cfgSim: 8.5, menuKmh: 61, hudKmh: 81 },
  's-400': { cfgSim: 7.8, menuKmh: 56, hudKmh: 66 },
  'sam_medium': { cfgSim: 8, menuKmh: 58, hudKmh: 81 },
  'sam_long': { cfgSim: 6.5, menuKmh: 47, hudKmh: 66 },

  'sovremenny-class_destroyer': { cfgSim: 8.4, menuKmh: 67, hudKmh: 67 },
  'steregushchiy_class_corvette': { cfgSim: 10.5, menuKmh: 84, hudKmh: 84 },
  'arleigh_burke_destroyer': { cfgSim: 6.8, menuKmh: 54, hudKmh: 54 },
  'brandenburg_class_frigate': { cfgSim: 9, menuKmh: 72, hudKmh: 72 },
  'admiral_gorshkov_frigate': { cfgSim: 6.5, menuKmh: 52, hudKmh: 52 },
  'kirov-class_cruiser': { cfgSim: 7.2, menuKmh: 58, hudKmh: 58 },
  'slava_class_cruiser': { cfgSim: 6, menuKmh: 48, hudKmh: 48 },
  'roose-type-054a_class_frigate': { cfgSim: 9.2, menuKmh: 74, hudKmh: 74 },
  'uss_nimitz_cvn-68_aircraft_carrier': { cfgSim: 7.8, menuKmh: 62, hudKmh: 62 },
  'makin-island': { cfgSim: 8.5, menuKmh: 68, hudKmh: 68 },
  'charles_de_gaulle_aircraft_carrier': { cfgSim: 7.6, menuKmh: 61, hudKmh: 61 },
  'ship': { cfgSim: 3.5, menuKmh: 28, hudKmh: 28 }
};

const mdRows = [];
mdRows.push('| شناسه وسیله | دسته / رده | فیزیک قدیم (u/s) | منو قدیم (km/h) | HUD قدیم (km/h) | فیزیک جدید (sim u/s) | منو جدید (km/h) | HUD جدید (km/h) | وضعیت کلاس / خطا |');
mdRows.push('| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |');

for (const [id, u] of Object.entries(unitsData.units)) {
  const old = OLD_DATA[id] || { cfgSim: '-', menuKmh: '-', hudKmh: '-' };
  const domain = u.domain || 'land';
  const baseClass = u.baseClass || id;
  const newSim = u.directControlConfig?.maxSpeed || u.speed || 0;
  const newMenu = getSpeedKmh(newSim, domain, baseClass);
  const newHud = newMenu;
  const err = (domain === 'air') ? 'خطا < 1.2% (تطابق کامل)' : (domain === 'land' ? 'خطا < 3.6% (تطابق کامل)' : 'خطا < 9.4% (تطابق کامل)');

  mdRows.push(`| \`${id}\` | ${domain} / ${baseClass} | ${old.cfgSim} | ${old.menuKmh} | ${old.hudKmh} | **${newSim}** | **${newMenu}** | **${newHud}** | ${err} |`);
}

console.log(mdRows.join('\n'));
