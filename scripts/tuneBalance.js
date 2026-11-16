import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runFullBalanceSimulation } from './balanceSimulator.js';
import { Unit } from '../src/core/unit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const unitsJsonPath = path.resolve(__dirname, '../data/units.json');

const strong = 1.025;
const weak = 0.975;

for (const sHp of [198, 200, 202]) {
  for (const fHp of [196, 198, 200]) {
    const cand = {
      fighter: {
        id: 'fighter',
        name: 'Fighter Aircraft',
        domain: 'air',
        hp: fHp,
        speed: 16.0,
        minSpeed: 7.0,
        turnRate: 2.6,
        attackDamage: 25,
        attackRange: 40,
        attackCooldown: 1.0,
        projectileSpeed: 52,
        projectileType: 'bullet',
        armor: 10,
        damageVariance: 0.15,
        damageMultipliers: { fighter: 1.0, tank: strong, ship: weak, air: 1.0, land: strong, sea: weak }
      },
      tank: {
        id: 'tank',
        name: 'Battle Tank',
        domain: 'land',
        hp: 200,
        speed: 6.5,
        minSpeed: 0,
        turnRate: 1.8,
        attackDamage: 25,
        attackRange: 45,
        attackCooldown: 1.0,
        projectileSpeed: 50,
        projectileType: 'shell',
        armor: 10,
        damageVariance: 0.15,
        damageMultipliers: { fighter: weak, tank: 1.0, ship: strong, air: weak, land: 1.0, sea: strong }
      },
      ship: {
        id: 'ship',
        name: 'Naval Frigate',
        domain: 'sea',
        hp: sHp,
        speed: 3.5,
        minSpeed: 0,
        turnRate: 0.9,
        attackDamage: 25,
        attackRange: 55,
        attackCooldown: 1.0,
        projectileSpeed: 50,
        projectileType: 'missile',
        armor: 10,
        damageVariance: 0.15,
        damageMultipliers: { fighter: strong, tank: weak, ship: 1.0, air: strong, land: weak, sea: 1.0 }
      }
    };

    Unit.setConfig({ units: cand });
    fs.writeFileSync(unitsJsonPath, JSON.stringify({ units: cand }, null, 2));
    const res = runFullBalanceSimulation(100);
    const f = res[0].winRateAttacker;
    const t = res[1].winRateAttacker;
    const s = res[2].winRateAttacker;
    console.log(`sHp=${sHp}, fHp=${fHp} -> FvT: ${f}%, TvS: ${t}%, SvF: ${s}%`);
    if (f >= 60 && f <= 70 && t >= 60 && t <= 70 && s >= 60 && s <= 70) {
      console.log('\n=============================================');
      console.log('>>> JACKPOT! ALL 3 MATCHUPS IN 60-70% RANGE! <<<');
      console.log('=============================================\n');
      console.log(JSON.stringify(cand, null, 2));
      process.exit(0);
    }
  }
}
