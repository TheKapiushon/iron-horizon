import fs from 'fs';

const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));

for (const m of data.maps) {
  console.log(`\n=================== MAP: ${m.id} (${m.name}) ===================`);
  console.log(`Scale: ${m.scale}, SeaLevel: ${m.seaLevel}, Bounds: r=${m.playableBounds?.radius}, ceiling=${m.playableBounds?.flightCeiling}`);
  console.log(`Weather Defaults:`, m.weatherDefaults || m.defaultWeather || 'N/A');
  console.log(`AI Nav Points:`, m.aiWaypoints ? m.aiWaypoints.length : (m.navGrid ? 'Grid' : 'N/A'));

  const pb = m.bases?.player;
  const eb = m.bases?.enemy;

  console.log(`Player Bases:`);
  console.log(`  - Airfield: pos=(${pb?.airfield?.position?.x}, ${pb?.airfield?.position?.y}, ${pb?.airfield?.position?.z})`);
  console.log(`    Runway: len=${pb?.airfield?.runway?.length}, heading=${pb?.airfield?.runway?.heading}`);
  console.log(`    AirSpawn: alt=${pb?.airfield?.airSpawn?.altitude}, spd=${pb?.airfield?.airSpawn?.speed}`);
  console.log(`  - Ground: pos=(${pb?.ground?.position?.x}, ${pb?.ground?.position?.y}, ${pb?.ground?.position?.z})`);
  console.log(`  - Naval: pos=(${pb?.naval?.position?.x}, ${pb?.naval?.position?.y}, ${pb?.naval?.position?.z})`);

  console.log(`Enemy Bases:`);
  console.log(`  - Airfield: pos=(${eb?.airfield?.position?.x}, ${eb?.airfield?.position?.y}, ${eb?.airfield?.position?.z})`);
  console.log(`  - Ground: pos=(${eb?.ground?.position?.x}, ${eb?.ground?.position?.y}, ${eb?.ground?.position?.z})`);
  console.log(`  - Naval: pos=(${eb?.naval?.position?.x}, ${eb?.naval?.position?.y}, ${eb?.naval?.position?.z})`);

  console.log(`Structures: Player=${pb?.airfield?.structures?.length + pb?.ground?.structures?.length + pb?.naval?.structures?.length}, Enemy=${eb?.airfield?.structures?.length + eb?.ground?.structures?.length + eb?.naval?.structures?.length}`);
}
