import { Unit, getQuatAxes } from '../src/core/unit.js';

const u = new Unit({
  id: 'f15_test',
  type: 'fighter',
  domain: 'air',
  x: 0, y: 100, z: 0,
  heading: 0,
  speed: 35
});
u.sensorWarmupTime = 0;
u.directCommand = {
  keyW: true,
  throttle: 1,
  hasHeadingCommand: true,
  desiredHeading: 0,
  camYaw: 0,
  relativeAngle: 0
};

console.log('--- TICKING WITH W HELD ---');
for (let i = 0; i < 30; i++) {
  u._updateFighterDirectPhysics(0.05, null);
  const axes = getQuatAxes(u.quaternion);
  const flightPathAngle = Math.atan2(u.velocity.y, Math.hypot(u.velocity.x, u.velocity.z)) * 180 / Math.PI;
  const pitchAttitude = u.pitch * 180 / Math.PI;
  const fwdY = axes.fwd.y;
  console.log(`t=${(i*0.05).toFixed(2)}s | speed=${u.speed.toFixed(1)} | Y=${u.position.y.toFixed(2)} | pitchAtt=${pitchAttitude.toFixed(2)}° | flightPath=${flightPathAngle.toFixed(2)}° | AoA=${u.aoaDeg.toFixed(2)}° | fwdY=${fwdY.toFixed(3)} | throttle=${u.throttlePercent}%`);
}
