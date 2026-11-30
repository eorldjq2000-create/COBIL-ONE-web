import fs from 'node:fs';
import path from 'node:path';
import { exec, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const rootDir = path.resolve(__dirname, '../../');
export const TARGET_TEST_EXT_REGEX = /\.(test|spec)\.(ts|tsx)$/;
export const VITEST_CONFIGS = [
  'vitest.config.mts', 'vitest.ui.config.mts', 'vitest.pg.config.mts',
  'vitest.rules.config.mts', 'vitest.storage-rules.config.mts', 'vitest.lot-emu.config.mts',
  'vitest.ratelimit-emu.config.mts', 'apps/admin/vitest.config.mts',
  'apps/admin/vitest.auth-ui.config.mts', 'tests/shell/vitest.config.mts',
  'apps/license-server/vitest.config.mts',
];
export const PLAYWRIGHT_CONFIG = 'playwright.config.ts';

export function normalizePath(p, baseDir) {
  if (!p) return '';
  let norm = p.split('\\').join('/');
  if (baseDir) {
    const baseNorm = baseDir.split('\\').join('/');
    if (norm.toLowerCase().startsWith(baseNorm.toLowerCase() + '/')) {
      norm = norm.slice(baseNorm.length + 1);
    }
  }
  return /^[a-zA-Z]:\//.test(norm) ? norm[0].toLowerCase() + norm.slice(1) : norm;
}

export function isTargetTestFile(filePath) {
  if (!filePath) return false;
  let norm = filePath.split('\\').join('/');
  if (norm.startsWith('./')) norm = norm.slice(2);
  if (norm.startsWith('.agents/')) return false;
  if (norm.includes('/node_modules/') || norm.startsWith('node_modules/')) return false;
  return TARGET_TEST_EXT_REGEX.test(norm);
}

export function findUncollected(allTestFiles, collectedFiles, baseDir) {
  const collectedSet = new Set(collectedFiles.map(f => normalizePath(f, baseDir).toLowerCase()));
  return allTestFiles
    .filter(f => isTargetTestFile(f))
    .filter(f => !collectedSet.has(normalizePath(f, baseDir).toLowerCase()));
}

export function judge(uncollected, baseline) {
  const baselineList = Array.isArray(baseline)
    ? baseline : (baseline?.files || baseline?.uncollectedFiles || []);
  const baselineSet = new Set(baselineList.map(f => normalizePath(f).toLowerCase()));
  const uncollectedSet = new Set(uncollected.map(f => normalizePath(f).toLowerCase()));

  const newUncollected = uncollected.filter(f => !baselineSet.has(normalizePath(f).toLowerCase()));
  const removedBaseline = baselineList.filter(f => !uncollectedSet.has(normalizePath(f).toLowerCase()));
  const passed = newUncollected.length === 0;
  const canLower = removedBaseline.length > 0;

  let message = '';
  if (!passed) {
    message = `[Test Collection] FAIL: 새 미수집 파일 ${newUncollected.length}개 발견:\n  - ${newUncollected.join('\n  - ')}`;
  } else {
    message = `[Test Collection] PASS: 미수집 ${uncollected.length}개(기준선 ${baselineList.length}개)`;
    if (canLower) {
      message += `\n[Test Collection] INFO: 기준선에서 빼라: ${removedBaseline.length}개 파일이 수집/삭제되어 기준선을 낮출 수 있습니다:\n  - ${removedBaseline.join('\n  - ')}`;
    }
  }

  return { passed, canLower, newUncollected, removedBaseline, uncollectedCount: uncollected.length, baselineCount: baselineList.length, message };
}

export function getGitTestFiles(cwd = rootDir) {
  const stdout = execSync('git ls-files', { cwd, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  return stdout.split(/\r?\n/).map(l => l.trim()).filter(Boolean).filter(isTargetTestFile).map(f => f.split('\\').join('/'));
}

export async function runVitestList(config, cwd = rootDir) {
  let runCwd = cwd;
  let runConfig = config;
  if (config.startsWith('apps/admin/')) {
    runCwd = path.join(cwd, 'apps/admin');
    runConfig = path.relative('apps/admin', config);
  }
  return new Promise((resolve, reject) => {
    exec(`npx vitest list --filesOnly --json -c ${runConfig}`, { cwd: runCwd, maxBuffer: 50 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error) return reject(new Error(`[Vitest List Error] Config: ${config}\n${stderr || error.message}`));
      try {
        const parsed = JSON.parse(stdout);
        resolve(Array.isArray(parsed) ? parsed.map(item => path.relative(cwd, item.file).split(path.sep).join('/')) : []);
      } catch (err) {
        reject(new Error(`[Vitest List Parse Error] Config: ${config}\n${err.message}`));
      }
    });
  });
}

export async function runPlaywrightList(config = PLAYWRIGHT_CONFIG, cwd = rootDir, allGitFiles = []) {
  return new Promise((resolve) => {
    exec(`npx playwright test --list --reporter=json -c ${config}`, { cwd, maxBuffer: 50 * 1024 * 1024, encoding: 'utf8' }, (error, stdout) => {
      if (error) {
        const fallback = allGitFiles.filter(f => normalizePath(f).startsWith('tests/e2e/') && /\.spec\.ts$/.test(f));
        return resolve({ files: fallback, fallbackUsed: true, error: error.message });
      }
      try {
        const parsed = JSON.parse(stdout);
        const fileSet = new Set();
        const extractFiles = (suite) => {
          if (!suite) return;
          if (suite.file) fileSet.add(path.relative(cwd, suite.file).split(path.sep).join('/'));
          if (Array.isArray(suite.suites)) suite.suites.forEach(extractFiles);
          if (Array.isArray(suite.specs)) suite.specs.forEach(s => { if (s.file) fileSet.add(path.relative(cwd, s.file).split(path.sep).join('/')); });
        };
        if (parsed.suites) parsed.suites.forEach(extractFiles);
        resolve({ files: Array.from(fileSet), fallbackUsed: false });
      } catch {
        const fallback = allGitFiles.filter(f => normalizePath(f).startsWith('tests/e2e/') && /\.spec\.ts$/.test(f));
        resolve({ files: fallback, fallbackUsed: true });
      }
    });
  });
}

export function loadBaseline(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(content);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.files)) return parsed.files;
  if (Array.isArray(parsed.uncollectedFiles)) return parsed.uncollectedFiles;
  return [];
}

export async function collectAll(cwd = rootDir) {
  const allGitFiles = getGitTestFiles(cwd);
  const vitestPromises = VITEST_CONFIGS.map(c => runVitestList(c, cwd));
  const playwrightPromise = runPlaywrightList(PLAYWRIGHT_CONFIG, cwd, allGitFiles);
  const [vitestResults, playwrightResult] = await Promise.all([Promise.all(vitestPromises), playwrightPromise]);

  const collectedFiles = new Set();
  for (const list of vitestResults) { for (const f of list) collectedFiles.add(f); }
  for (const f of playwrightResult.files) { collectedFiles.add(f); }
  const uncollected = findUncollected(allGitFiles, Array.from(collectedFiles), cwd);

  return { allGitFiles, collectedFiles: Array.from(collectedFiles), uncollected, playwrightFallback: playwrightResult.fallbackUsed };
}

export async function run() {
  const baselinePath = process.env.TEST_COLLECTION_BASELINE_PATH || path.join(__dirname, 'test-collection-baseline.json');
  const baseline = loadBaseline(baselinePath);
  const { uncollected } = await collectAll(rootDir);
  const result = judge(uncollected, baseline);

  if (!result.passed) {
    console.error(result.message);
    process.exit(1);
  }
  console.log(result.message);
  process.exit(0);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  run().catch(err => {
    console.error(`[Test Collection] ERROR: ${err.message}`);
    process.exit(1);
  });
}
