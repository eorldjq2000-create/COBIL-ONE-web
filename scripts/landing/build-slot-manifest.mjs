import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');
const landingDir = path.join(rootDir, 'public/landing');
const targetFile = path.join(rootDir, 'src/data/landing/slotManifest.generated.ts');

if (!fs.existsSync(landingDir)) {
  fs.mkdirSync(landingDir, { recursive: true });
}

const entries = fs.readdirSync(landingDir, { withFileTypes: true });
const presentFiles = {};

for (const entry of entries) {
  if (entry.isFile() && entry.name !== '.gitkeep') {
    const webPath = `/landing/${entry.name}`;
    presentFiles[webPath] = true;
  }
}

const lines = [
  '// Auto-generated slot manifest. Fallbacks are rendered if files are missing.',
  `export const PRESENT_SLOT_FILES: Record<string, boolean> = ${JSON.stringify(presentFiles, null, 2)};`,
  '',
  'export function isSlotFilePresent(path?: string): boolean {',
  '  if (!path) return false;',
  '  return Boolean(PRESENT_SLOT_FILES[path]);',
  '}',
  '',
];

fs.writeFileSync(targetFile, lines.join('\n'), 'utf8');
console.log(`[build-slot-manifest] Generated ${targetFile} with ${Object.keys(presentFiles).length} file(s).`);
