const fs = require('fs');
const path = require('path');

function getRouteFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getRouteFiles(fullPath));
    } else if (file === 'route.ts') {
      results.push(fullPath);
    }
  });
  return results;
}

const routes = getRouteFiles(path.join(process.cwd(), 'src', 'app', 'api'));
let count = 0;

routes.forEach(filePath => {
  let content = fs.readFileSync(filePath, 'utf8');

  // We look for catch blocks returning { status: 500 } without any other status code
  // Example pattern:
  // } catch (error: any) {
  //   return NextResponse.json({ error: error.message || '...' }, { status: 500 });
  // }
  
  const regex = /catch\s*\(([^)]+)\)\s*\{([^}]*return\s+NextResponse\.json\(\s*\{[^}]*\}\s*,\s*\{\s*status:\s*500\s*\}\s*\);?[\s\n]*)\}/g;
  
  let modified = false;
  const newContent = content.replace(regex, (match, errVar, body) => {
    // Only replace if body does NOT contain other statuses like status: 400, status: 401, etc.
    const statusMatches = body.match(/status:\s*\d+/g) || [];
    const non500 = statusMatches.some(s => !s.includes('500'));
    if (non500) {
      return match;
    }

    const cleanErrVar = errVar.split(':')[0].trim();
    modified = true;
    return `catch (${cleanErrVar}: any) {\n    return apiError(${cleanErrVar});\n  }`;
  });

  if (modified) {
    let finalContent = newContent;
    if (!finalContent.includes("import { apiError }")) {
      finalContent = "import { apiError } from '@/lib/apiErrorResponse';\n" + finalContent;
    }
    fs.writeFileSync(filePath, finalContent, 'utf8');
    count++;
    console.log('[MASKED]:', path.relative(process.cwd(), filePath));
  }
});

console.log('Safely replaced apiError in', count, 'files.');
