import { GameState } from '../src/core/gameState.js';
import { EnemyAI } from '../src/ai/enemyAI.js';

async function testBaseBehaviors() {
  console.log('--- TESTING BASE AI BEHAVIORS ---');

  const gameState = new GameState();
  const enemyAI = new EnemyAI();

  // Test 1: Effectiveness Target Picking
  console.log('1. Testing target effectiveness selection...');
  enemyAI.startNewMatch({ personalityId: 'aggressive', difficultyId: 'hard', compositionId: 'standard_trio' }, gameState);

  const units = gameState.getUnits();
  const enemyFighter = units.find(u => u.team === 'enemy' && u.type === 'fighter');
  const enemyTank = units.find(u => u.team === 'enemy' && u.type === 'tank');
  const enemyShip = units.find(u => u.team === 'enemy' && u.type === 'ship');

  const playerUnits = units.filter(u => u.team === 'player');

  const fighterTarget = enemyAI._selectBestTarget(enemyFighter, playerUnits);
  const tankTarget = enemyAI._selectBestTarget(enemyTank, playerUnits);
  const shipTarget = enemyAI._selectBestTarget(enemyShip, playerUnits);

  console.log(`Enemy Fighter targets: ${fighterTarget.type} (multiplier: ${enemyFighter.getDamageMultiplierAgainst(fighterTarget)})`);
  console.log(`Enemy Tank targets:    ${tankTarget.type} (multiplier: ${enemyTank.getDamageMultiplierAgainst(tankTarget)})`);
  console.log(`Enemy Ship targets:    ${shipTarget.type} (multiplier: ${enemyShip.getDamageMultiplierAgainst(shipTarget)})`);

  if (fighterTarget.type !== 'tank') throw new Error('Fighter should target Tank (effective against tank)');
  if (tankTarget.type !== 'ship') throw new Error('Tank should target Ship (effective against ship)');
  if (shipTarget.type !== 'fighter') throw new Error('Ship should target Fighter (effective against fighter)');
  console.log('Target effectiveness verification: PASSED.');

  // Test 2: Retreat behavior when HP is low
  console.log('\n2. Testing retreat behavior on low health...');
  enemyTank.health = enemyTank.maxHp * 0.05; // 5% HP, below aggressive threshold 0.10
  enemyAI.update(0.6, gameState);

  console.log(`Enemy Tank AI State: ${enemyTank.aiState}`);
  console.log(`Enemy Tank target position:`, enemyTank.targetPosition);

  if (enemyTank.aiState !== 'retreating') throw new Error('Tank should enter retreating state on low health');
  if (!enemyTank.targetPosition) throw new Error('Tank should have retreat destination assigned');
  console.log('Retreat verification: PASSED.');

  console.log('\nALL BASE BEHAVIOR TESTS PASSED!');
}

testBaseBehaviors().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
