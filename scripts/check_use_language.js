const fs = require('fs');
const path = require('path');

function walkSync(dir, filelist = []) {
  fs.readdirSync(dir).forEach(file => {
    const dirFile = path.join(dir, file);
    try {
      filelist = fs.statSync(dirFile).isDirectory() ? walkSync(dirFile, filelist) : filelist.concat(dirFile);
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'EACCES') { }
    }
  });
  return filelist;
}

const files = walkSync('./src');
const tsxFiles = files.filter(f => f.endsWith('.tsx') || f.endsWith('.ts'));

const violations = [];
for (const file of tsxFiles) {
  const content = fs.readFileSync(file, 'utf-8');
  if (content.includes('useLanguage') && !content.includes('"use client"') && !content.includes("'use client'")) {
    violations.push(file);
  }
}

console.log('Server components using useLanguage:');
console.log(violations.join('\n'));
