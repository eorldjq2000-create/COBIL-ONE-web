import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const MAX_WARNINGS = 220; // 래칫: 늘리지 말고 줄일 때만 낮춘다 (11-11 flat 측정치)

const maxArg = process.argv.slice(2).find((a) => a.startsWith('--max='));
const max = maxArg ? parseInt(maxArg.slice(6), 10) : MAX_WARNINGS;

const res = spawnSync('npx eslint . -f json', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
  env: { ...process.env, ESLINT_USE_FLAT_CONFIG: 'true' },
});

if (res.error || !res.stdout) {
  console.error((res.stderr || res.error?.message || '').split('\n').slice(0, 20).join('\n'));
  process.exit(2);
}

let reports;
try {
  const raw = res.stdout.charCodeAt(0) === 0xfeff ? res.stdout.slice(1) : res.stdout;
  reports = JSON.parse(raw);
} catch {
  console.error((res.stderr || res.stdout || '').split('\n').slice(0, 20).join('\n'));
  process.exit(2);
}

let errors = 0;
let warnings = 0;
const fileCounts = [];

for (const r of reports) {
  const ec = r.errorCount || 0;
  const wc = r.warningCount || 0;
  errors += ec;
  warnings += wc;
  if (ec > 0 || wc > 0) {
    fileCounts.push({ file: path.relative(rootDir, r.filePath), count: ec + wc });
  }
}

console.log(`[lint-flat] errors=${errors} warnings=${warnings} max=${max}`);

if (errors > 0 || warnings > max) {
  fileCounts.sort((a, b) => b.count - a.count);
  for (const item of fileCounts.slice(0, 10)) {
    console.error(`  ${item.file}: ${item.count}`);
  }
  process.exit(1);
}

process.exit(0);
