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

routes.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  if (content.includes('await fetch(') && !content.includes('fetchWithTimeout')) {
    console.log('Processing:', file);
    if (!content.includes('import { fetchWithTimeout }')) {
      content = "import { fetchWithTimeout } from '@/lib/fetchWithTimeout';\n" + content;
    }
    content = content.replace(/await\s+fetch\(/g, 'await fetchWithTimeout(');
    fs.writeFileSync(file, content, 'utf8');
    count++;
  }
});
console.log('Successfully updated', count, 'files with fetchWithTimeout.');
