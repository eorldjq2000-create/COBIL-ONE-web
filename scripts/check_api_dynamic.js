const fs = require('fs');
const path = require('path');

const apiDir = path.join(__dirname, '../src/app/api');

function scanApiRoutes(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      scanApiRoutes(filePath, fileList);
    } else if (file === 'route.ts' || file === 'route.js') {
      fileList.push(filePath);
    }
  }
  return fileList;
}

const routes = scanApiRoutes(apiDir);
console.log(`Total API route files: ${routes.length}`);

let updatedCount = 0;

for (const routePath of routes) {
  let content = fs.readFileSync(routePath, 'utf8');
  if (!content.includes("dynamic = 'force-dynamic'") && !content.includes('dynamic = "force-dynamic"')) {
    // 최상단 import 아래에 export const dynamic = 'force-dynamic'; 주입
    if (content.includes('import ')) {
      const lines = content.split('\n');
      let lastImportIndex = 0;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('import ')) {
          lastImportIndex = i;
        }
      }
      lines.splice(lastImportIndex + 1, 0, "\nexport const dynamic = 'force-dynamic';");
      fs.writeFileSync(routePath, lines.join('\n'), 'utf8');
      updatedCount++;
    }
  }
}

console.log(`Injected 'force-dynamic' into ${updatedCount} API routes.`);
