import { preview_start } from 'mcp__Claude_Browser__preview_start';
import { preview_stop } from 'mcp__Claude_Browser__preview_stop';

import { preview_start } from 'mcp__Claude_Browser__preview_start';
import { preview_stop } from 'mcp__Claude_Browser__preview_stop';

import * as fs from 'fs';
import * as path from 'path';

const configPath = path.join(__dirname, '.claude', 'launch.json');

if (fs.existsSync(configPath)) {
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const serverName = config.configurations[0]?.name;
    if (serverName) {
      preview_start({ name: serverName });
    } else {
      console.log('No server name found in launch.json');
    }
  } catch (e) {
    console.error('Error reading launch.json:', e.message);
  }
} else {
  console.log('No launch.json found. Creating one...');
  // Create a basic launch.json
  const launchConfig = {
    "version": "0.0.1",
    "configurations": [
      {
        "name": "iron-horizon",
        "runtimeExecutable": "npx",
        "runtimeArgs": ["vite", "dev"],
        "port": 5173
      }
    ]
  };

  fs.writeFileSync(configPath, JSON.stringify(launchConfig, null, 2));
  console.log('Created launch.json. Now starting dev server...');
  preview_start({ name: 'iron-horizon' });
}