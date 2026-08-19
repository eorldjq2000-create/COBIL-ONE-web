import fs from 'fs';
import path from 'path';

function getAllFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
  const files = fs.readdirSync(dirPath);

  files.forEach(function(file) {
    const fullPath = path.join(dirPath, file);
    if (fs.statSync(fullPath).isDirectory()) {
      arrayOfFiles = getAllFiles(fullPath, arrayOfFiles);
    } else {
      if (file === 'route.ts') {
        arrayOfFiles.push(fullPath);
      }
    }
  });

  return arrayOfFiles;
}

const apiDir = path.join(process.cwd(), 'src', 'app', 'api');
const routes = getAllFiles(apiDir);

let totalFilesChecked = 0;
let modifiedCount = 0;

for (const filePath of routes) {
  totalFilesChecked++;
  const content = fs.readFileSync(filePath, 'utf8');

  // Regex matching exact catch block returning 500
  // e.g. catch (error: any) { return NextResponse.json({ error: error.message || '...' }, { status: 500 }); }
  const catch500Regex = /catch\s*\(([^)]+)\)\s*\{\s*(?:console\.error\([^)]*\);\s*)?return\s+NextResponse\.json\(\s*\{[\s\S]*?(?:error|message|details):\s*(?:error|err|e)\??\.(?:message|stack|code)[\s\S]*?\}\s*,\s*\{\s*status:\s*500\s*\}\s*\);\s*\}/g;

  if (catch500Regex.test(content)) {
    const updatedContent = content.replace(catch500Regex, (match, errParam) => {
      const paramName = errParam.split(':')[0].trim();
      return `catch (${errParam}) {\n    return apiError(${paramName});\n  }`;
    });

    let finalContent = updatedContent;
    if (!finalContent.includes('apiError(') && !finalContent.includes('apiErrorResponse')) {
      finalContent = `import { apiError } from '@/lib/apiErrorResponse';\n` + finalContent;
    }

    fs.writeFileSync(filePath, finalContent, 'utf8');
    modifiedCount++;
  }
}

console.log(`Checked ${totalFilesChecked} route files. Safely updated ${modifiedCount} single-statement catch 500 blocks.`);
