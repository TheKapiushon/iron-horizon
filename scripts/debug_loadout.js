import { LoadoutManager } from '../src/core/loadoutManager.js';

for (const u of ['tank', 'm1a2_abrams', 't-90m', 'fighter', 'f-35', 'b-52', 'arleigh_burke_destroyer', 'patriot', 's-400']) {
  const def = LoadoutManager.getDefaultLoadout(u);
  const val = LoadoutManager.validateLoadout(u, def);
  console.log(u, 'Valid:', val.valid, 'Weight:', val.totalWeight, '/', val.maxWeight, val.errors);
}
