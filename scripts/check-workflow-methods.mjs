import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const WORKFLOW_PATH = path.resolve(process.cwd(), '.github/workflows/scheduled-jobs.yml');
const CRON_DIR = path.resolve(process.cwd(), 'src/app/api/cron');

function validateWorkflowMethods() {
  console.log('=== Checking Workflow Cron HTTP Methods ===');
  console.log(`Workflow: ${WORKFLOW_PATH}`);

  if (!fs.existsSync(WORKFLOW_PATH)) {
    console.error(`ERROR: Workflow file not found at ${WORKFLOW_PATH}`);
    process.exit(1);
  }

  const content = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  let doc;
  try {
    doc = yaml.load(content);
  } catch (e) {
    console.error(`ERROR: Failed to parse YAML: ${e.message}`);
    process.exit(1);
  }

  const steps = doc?.jobs?.cron?.steps || [];
  if (steps.length === 0) {
    console.error('ERROR: No steps found in doc.jobs.cron.steps');
    process.exit(1);
  }

  const curlRegex = /curl\s+[^\n]+/g;
  const urlRegex = /\/api\/cron\/([a-zA-Z0-9_-]+)/;
  const methodRegex = /(?:-X|--request)\s+([A-Z]+)/;

  const results = [];
  let hasFailure = false;

  for (const step of steps) {
    if (!step.run) continue;
    const lines = step.run.match(curlRegex) || [];
    for (const line of lines) {
      const urlMatch = line.match(urlRegex);
      if (!urlMatch) continue;

      const [_, endpoint] = urlMatch;
      const methodMatch = line.match(methodRegex);
      const curlMethod = methodMatch ? methodMatch[1] : 'GET';
      const routeFile = path.join(CRON_DIR, endpoint, 'route.ts');

      let exportedMethods = [];
      let fileExists = fs.existsSync(routeFile);

      if (fileExists) {
        const code = fs.readFileSync(routeFile, 'utf8');
        const fnRegex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\b/g;
        let m;
        while ((m = fnRegex.exec(code)) !== null) {
          exportedMethods.push(m[1]);
        }
      }

      const isMatch = fileExists && exportedMethods.includes(curlMethod);
      if (!isMatch) {
        hasFailure = true;
      }

      results.push({
        step: step.name || 'Unnamed Step',
        endpoint,
        curlMethod,
        routeFile: path.relative(process.cwd(), routeFile).replace(/\\/g, '/'),
        exportedMethods: exportedMethods.join(', ') || 'NONE',
        status: isMatch ? 'PASS' : 'FAIL',
      });
    }
  }

  console.log(`\nValidated ${results.length} curl calls in workflow:`);
  console.table(results);

  if (hasFailure) {
    console.error('\n❌ FAIL: Some workflow curl methods do not match route exports!');
    process.exit(1);
  }

  console.log('\n✅ PASS: All workflow curl methods match route exports.');
  process.exit(0);
}

validateWorkflowMethods();
