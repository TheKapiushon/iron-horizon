import fs from 'fs';
const files = fs.readdirSync('scripts');
console.log('Capture/screenshot scripts:', files.filter(f => f.includes('screenshot') || f.includes('capture') || f.includes('browser') || f.includes('cdp')));
