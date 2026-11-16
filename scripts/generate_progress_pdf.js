/**
 * Generates an executive PDF report and HTML printable view from PROGRESS.md
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const mdPath = 'D:\\IronHorizon\\PROGRESS.md';
const htmlPath = 'D:\\IronHorizon\\PROGRESS.html';
const pdfArtifactPath = path.join(ARTIFACT_DIR, 'Iron_Horizon_Progress_Report.pdf');
const pdfWorkspacePath = 'D:\\IronHorizon\\Iron_Horizon_Progress_Report.pdf';

const mdContent = fs.readFileSync(mdPath, 'utf8');

// Basic Markdown to HTML converter with tables, alerts, code blocks and headers
function convertMarkdownToHtml(md) {
  let html = md;

  // Escape HTML entities in code blocks first
  const codeBlocks = [];
  html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
    const placeholder = `___CODEBLOCK_${codeBlocks.length}___`;
    codeBlocks.push(code);
    return placeholder;
  });

  const inlineCodes = [];
  html = html.replace(/`([^`]+)`/g, (match, code) => {
    const placeholder = `___INLINECODE_${inlineCodes.length}___`;
    inlineCodes.push(code);
    return placeholder;
  });

  // Headers
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

  // Bold & Italic
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Blockquotes / Alerts
  html = html.replace(/^> \[!WARNING\] (.*$)/gim, '<div class="alert alert-warning"><strong>⚠️ WARNING:</strong> $1</div>');
  html = html.replace(/^> \[!NOTE\] (.*$)/gim, '<div class="alert alert-note"><strong>ℹ️ NOTE:</strong> $1</div>');
  html = html.replace(/^> (.*$)/gim, '<blockquote>$1</blockquote>');

  // Horizontal Rules
  html = html.replace(/^---$/gim, '<hr/>');

  // Tables
  const lines = html.split('\n');
  const newLines = [];
  let inTable = false;
  let tableHeader = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('|') && line.endsWith('|')) {
      if (!inTable) {
        inTable = true;
        tableHeader = true;
        newLines.push('<table>');
      }
      if (line.includes('---')) {
        tableHeader = false;
        continue;
      }
      const cells = line.split('|').slice(1, -1).map(c => c.trim());
      if (tableHeader) {
        newLines.push('<thead><tr>' + cells.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>');
      } else {
        newLines.push('<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>');
      }
    } else {
      if (inTable) {
        inTable = false;
        newLines.push('</tbody></table>');
      }
      newLines.push(lines[i]);
    }
  }
  if (inTable) {
    newLines.push('</tbody></table>');
  }
  html = newLines.join('\n');

  // Lists
  html = html.replace(/^\s*-\s+(.*$)/gim, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/gis, '<ul>$1</ul>');
  html = html.replace(/<\/ul>\s*<ul>/g, '');

  // Paragraphs
  html = html.replace(/^(?!<h|<ul|<li|<table|<tr|<td|<th|<blockquote|<div|<hr|___CODEBLOCK)(.+)$/gim, '<p>$1</p>');

  // Restore Inline Code
  inlineCodes.forEach((code, idx) => {
    const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(`___INLINECODE_${idx}___`, `<code>${escaped}</code>`);
  });

  // Restore Code Blocks
  codeBlocks.forEach((block, idx) => {
    const escaped = block.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(`___CODEBLOCK_${idx}___`, `<pre><code>${escaped}</code></pre>`);
  });

  return html;
}

const bodyHtml = convertMarkdownToHtml(mdContent);

const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Iron Horizon - Technical Progress & Audit Report</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 16mm 18mm 16mm;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.55;
      color: #1e293b;
      background: #ffffff;
      margin: 0;
      padding: 0;
    }
    h1 {
      font-size: 20pt;
      color: #0f172a;
      border-bottom: 2.5px solid #0284c7;
      padding-bottom: 6px;
      margin-top: 0;
      margin-bottom: 12px;
    }
    h2 {
      font-size: 14pt;
      color: #0369a1;
      border-bottom: 1.5px solid #e2e8f0;
      padding-bottom: 4px;
      margin-top: 22px;
      margin-bottom: 10px;
      page-break-after: avoid;
    }
    h3 {
      font-size: 12pt;
      color: #0f172a;
      margin-top: 14px;
      margin-bottom: 6px;
      page-break-after: avoid;
    }
    p {
      margin: 6px 0;
    }
    ul, ol {
      margin: 6px 0;
      padding-left: 22px;
    }
    li {
      margin-bottom: 4px;
    }
    code {
      font-family: "Consolas", "Courier New", monospace;
      font-size: 9.5pt;
      background: #f1f5f9;
      color: #0369a1;
      padding: 2px 5px;
      border-radius: 3px;
      border: 1px solid #e2e8f0;
    }
    pre {
      background: #0f172a;
      color: #f8fafc;
      padding: 12px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 9pt;
      line-height: 1.4;
      page-break-inside: avoid;
    }
    pre code {
      background: transparent;
      color: #f8fafc;
      padding: 0;
      border: none;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 9pt;
      page-break-inside: avoid;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      font-weight: 700;
      color: #0f172a;
    }
    tr:nth-child(even) td {
      background: #f8fafc;
    }
    hr {
      border: none;
      border-top: 1px solid #cbd5e1;
      margin: 18px 0;
    }
    .alert {
      padding: 10px 14px;
      border-radius: 6px;
      margin: 12px 0;
      font-size: 10pt;
      page-break-inside: avoid;
    }
    .alert-warning {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
    }
    .alert-note {
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      color: #0369a1;
    }
    .header-meta {
      font-size: 9.5pt;
      color: #64748b;
      margin-bottom: 16px;
    }
    .badge-pass {
      background: #dcfce7;
      color: #166534;
      font-weight: bold;
      padding: 2px 6px;
      border-radius: 3px;
      display: inline-block;
    }
    @media print {
      body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

fs.writeFileSync(htmlPath, fullHtml, 'utf8');
console.log(`[HTML Generated]: ${htmlPath} (${fs.statSync(htmlPath).size} bytes)`);

// Render to PDF via Chrome Headless
try {
  execFileSync(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--print-to-pdf=${pdfWorkspacePath}`,
    `file:///${htmlPath.replace(/\\/g, '/')}`
  ]);
  console.log(`[PDF Generated Workspace]: ${pdfWorkspacePath} (${fs.statSync(pdfWorkspacePath).size} bytes)`);

  // Copy to Artifact Directory
  fs.copyFileSync(pdfWorkspacePath, pdfArtifactPath);
  console.log(`[PDF Copied to Artifacts]: ${pdfArtifactPath} (${fs.statSync(pdfArtifactPath).size} bytes)`);
} catch (e) {
  console.error('Failed to generate PDF via Chrome:', e);
}
