import fs from 'fs';
import path from 'path';
import { Linter } from 'eslint';
import globals from 'globals';

const linter = new Linter();

const config = {
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    globals: {
      ...globals.browser,
      ...globals.node,
      THREE: 'readonly'
    }
  },
  rules: {
    'no-undef': 'error'
  }
};

function getAllFiles(dir, ext = '.js') {
  let files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(getAllFiles(full, ext));
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      files.push(full);
    }
  }
  return files;
}

const files = getAllFiles('src');
console.log(`Auditing ${files.length} JavaScript files in src/ for undefined variables...`);

let totalErrors = 0;
const errorsByFile = {};

for (const f of files) {
  let code = fs.readFileSync(f, 'utf8');
  // Temporarily mask `assert { type: 'json' }` so espree parses standard ES
  code = code.replace(/assert\s*\{[^}]*\}/g, '/* assert { ... } */');

  const messages = linter.verify(code, config, { filename: f });
  const undefs = messages.filter(m => m.ruleId === 'no-undef');

  if (undefs.length > 0) {
    errorsByFile[f] = undefs;
    totalErrors += undefs.length;
    console.log(`\n❌ [${f}] (${undefs.length} errors):`);
    for (const m of undefs) {
      console.log(`   Line ${m.line}:${m.column} - ${m.message}`);
    }
  }
}

console.log(`\n========================================`);
console.log(`Total undefined variable errors across src/: ${totalErrors}`);
console.log(`========================================`);
