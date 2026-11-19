import fs from 'fs';

const raw = fs.readFileSync('eslint_report.json', 'utf8');
const data = JSON.parse(raw);
const errors = [];

for (const file of data) {
  for (const msg of file.messages) {
    if (msg.severity === 2) {
      errors.push({
        file: file.filePath.replace(/\\/g, '/').split('IronHorizon/')[1] || file.filePath,
        line: msg.line,
        ruleId: msg.ruleId,
        message: msg.message
      });
    }
  }
}

console.log('Total ESLint errors in src/:', errors.length);
for (const err of errors) {
  console.log(`[${err.file}:${err.line}] ${err.message} (${err.ruleId})`);
}
