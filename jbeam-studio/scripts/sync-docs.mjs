import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const studioRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(studioRoot, '..');

const canonicalHtml = path.join(repoRoot, 'docs', 'index.html');
const canonicalAssets = path.join(repoRoot, 'docs', 'assets');
const packagedDir = path.join(studioRoot, 'public', 'docs');
const packagedHtml = path.join(packagedDir, 'index.html');
const packagedAssets = path.join(packagedDir, 'assets');
const stalePackagedReadme = path.join(packagedDir, 'README.md');

if (!fs.existsSync(canonicalHtml)) {
  throw new Error(`Canonical docs file not found: ${canonicalHtml}`);
}

fs.mkdirSync(packagedDir, { recursive: true });
fs.copyFileSync(canonicalHtml, packagedHtml);

if (fs.existsSync(canonicalAssets)) {
  fs.cpSync(canonicalAssets, packagedAssets, { recursive: true, force: true });
}

if (fs.existsSync(stalePackagedReadme)) {
  fs.rmSync(stalePackagedReadme, { force: true });
}

console.log('Synced docs/index.html and docs/assets -> jbeam-studio/public/docs/');
