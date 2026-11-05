import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

function findDynamicRoutes(dir) {
  let routes = [];
  if (!fs.existsSync(dir)) return routes;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      routes = routes.concat(findDynamicRoutes(fullPath));
    } else if (entry.name === 'route.ts' && fullPath.includes('[')) {
      routes.push(fullPath);
    }
  }
  return routes;
}

const scanDirs = [
  path.join(rootDir, 'src/app/api'),
  path.join(rootDir, 'apps/admin/src/app/api'),
];

const allDynamicRoutes = scanDirs.flatMap(d => findDynamicRoutes(d));

const violations = [];

for (const fullPath of allDynamicRoutes) {
  const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
  const content = fs.readFileSync(fullPath, 'utf8');

  // Check for type/interface RouteContext with union
  if (/type\s+RouteContext\s*=\s*{[^}]*params\s*:[^}]*\|/.test(content) ||
      /interface\s+RouteContext\s*{[^}]*params\s*:[^}]*\|/.test(content)) {
    violations.push({
      path: relPath,
      method: 'CONTEXT',
      reason: 'UNION_PARAMS_TYPE',
    });
    continue;
  }

  const fnRegex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(\s*([^)]+)\)/g;
  let match;
  const seenMethods = new Set();

  while ((match = fnRegex.exec(content)) !== null) {
    const method = match[1];
    const signature = match[2];

    // Only inspect the first exported signature (the primary overload or function declaration)
    if (seenMethods.has(method)) {
      continue;
    }
    seenMethods.add(method);

    if (!signature.includes('params')) {
      continue;
    }

    // Check union in params
    if (signature.includes('|')) {
      violations.push({
        path: relPath,
        method,
        reason: 'UNION_PARAMS_TYPE',
        signature: signature.trim(),
      });
      continue;
    }

    const hasPromiseParams = /params\s*:\s*Promise</.test(signature) ||
      /context\s*:\s*(?:RouteContext|Promise<|{[^}]*params\s*:\s*Promise<)/.test(signature);

    if (!hasPromiseParams) {
      violations.push({
        path: relPath,
        method,
        reason: 'NON_PROMISE_PARAMS_TYPE',
        signature: signature.trim(),
      });
      continue;
    }

    if (!/await\s+(?:Promise\.resolve\()?(?:context\.)?params\b/.test(content)) {
      violations.push({
        path: relPath,
        method,
        reason: 'PARAMS_NOT_AWAITED',
      });
    }
  }
}

const baselinePath = path.join(__dirname, 'route-params-baseline.json');
let maxViolations = 0;
if (fs.existsSync(baselinePath)) {
  try {
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    maxViolations = baseline.maxViolations ?? 0;
  } catch (err) {
    console.error('[Route Params Guard] Failed to parse baseline.json:', err.message);
  }
}

if (violations.length > maxViolations) {
  console.error(`[Route Params Guard] FAILED: Violations count (${violations.length}) exceeds baseline limit (${maxViolations}):`);
  for (const v of violations) {
    console.error(`  - ${v.path} [${v.method || 'ALL'}]: ${v.reason} ${v.signature ? `(${v.signature})` : ''}`);
  }
  process.exit(1);
} else {
  console.log(`[Route Params Guard] PASSED: Found ${violations.length} violations across ${allDynamicRoutes.length} dynamic routes (within baseline ${maxViolations}).`);
  process.exit(0);
}
