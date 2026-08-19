import fs from 'fs';
import path from 'path';

function getAllFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
  if (!fs.existsSync(dirPath)) return arrayOfFiles;
  const files = fs.readdirSync(dirPath);

  files.forEach(function(file) {
    const fullPath = path.join(dirPath, file);
    if (fs.statSync(fullPath).isDirectory()) {
      arrayOfFiles = getAllFiles(fullPath, arrayOfFiles);
    } else {
      if (file.endsWith('.ts') || file.endsWith('.tsx')) {
        arrayOfFiles.push(fullPath);
      }
    }
  });

  return arrayOfFiles;
}

const dirs = [
  path.join(process.cwd(), 'src', 'app', 'api'),
  path.join(process.cwd(), 'src', 'lib')
];

let rawFetches: { file: string; line: number; code: string }[] = [];

for (const dir of dirs) {
  const files = getAllFiles(dir);
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      if (line.includes('fetch(') && !line.includes('fetchWithTimeout') && !line.includes('export function fetchWithTimeout') && !line.includes('//')) {
        rawFetches.push({ file: path.relative(process.cwd(), filePath), line: idx + 1, code: line.trim() });
      }
    });
  }
}

console.log('Total raw fetch calls found:', rawFetches.length);
rawFetches.forEach(f => console.log(`${f.file}:${f.line} -> ${f.code}`));
