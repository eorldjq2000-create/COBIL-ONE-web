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

for (const routePath of routes) {
  let content = fs.readFileSync(routePath, 'utf8');

  // 1. 기존 dynamic 선언 모두 제거
  content = content.replace(/\n?export const dynamic = ['"][^'"]+['"];?/g, '');

  // 2. 파일 맨 앞 (혹은 최상단 주석 뒤) 에 깨끗하게 주입
  const cleanContent = `export const dynamic = 'force-dynamic';\n` + content.trimStart();

  fs.writeFileSync(routePath, cleanContent, 'utf8');
}

console.log(`Cleanly normalized 'force-dynamic' at top of all ${routes.length} API routes.`);
