const fs = require('fs');
const path = require('path');

function checkFile(filePath, limit, windowSecs, prefix) {
  let content = fs.readFileSync(filePath, 'utf8');
  if (content.includes('checkRateLimit')) {
    console.log(`[ALREADY HAS RATELIMIT] ${filePath}`);
    return;
  }

  console.log(`[ADDING RATELIMIT] ${filePath}`);
  if (!content.includes("import { checkRateLimit }")) {
    content = "import { checkRateLimit } from '@/lib/rateLimit';\n" + content;
  }

  // Find position to insert rate limit check inside POST / handler
  const handlerMatch = content.match(/export\s+async\s+function\s+(POST|GET|PUT|DELETE|PATCH)\s*\(/);
  if (handlerMatch) {
    const handlerPos = content.indexOf(handlerMatch[0]);
    const bracePos = content.indexOf('{', handlerPos);
    let tryPos = content.indexOf('try {', bracePos);
    let insertPos = bracePos + 1;
    if (tryPos !== -1 && tryPos - bracePos < 50) {
      insertPos = tryPos + 5;
    }

    const rateLimitCode = `
    const authHeader = request.headers.get("Authorization") || request.headers.get("authorization");
    const authUid = authHeader?.split("Bearer ")[1]?.slice(-10) || "anonymous";
    const rl = await checkRateLimit("${prefix}:" + authUid, ${limit}, ${windowSecs});
    if (!rl.success) {
      return NextResponse.json({ error: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." }, { status: 429 });
    }
`;
    content = content.slice(0, insertPos) + rateLimitCode + content.slice(insertPos);
    fs.writeFileSync(filePath, content, 'utf8');
  } else {
    console.error(`[COULD NOT FIND HANDLER] ${filePath}`);
  }
}

// 1. PortOne routes
function getFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getFiles(fullPath));
    } else if (file === 'route.ts') {
      results.push(fullPath);
    }
  });
  return results;
}

const portoneFiles = getFiles(path.join(process.cwd(), 'src', 'app', 'api', 'portone'));
portoneFiles.forEach(file => {
  checkFile(file, 10, 3600, 'portone');
});

// 2. OCR routes
const ocrFiles = [
  path.join(process.cwd(), 'src', 'app', 'api', 'external-apis', 'ocr', 'route.ts'),
  path.join(process.cwd(), 'src', 'app', 'api', 'crm', 'ocr', 'business-card', 'route.ts')
];
ocrFiles.forEach(file => {
  checkFile(file, 20, 3600, 'ocr');
});
