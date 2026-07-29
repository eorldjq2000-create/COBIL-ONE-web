const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

function walkAndReplace(dir) {
  const files = fs.readdirSync(dir);
  let replaceCount = 0;
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (!fullPath.includes('.obsidian') && !fullPath.includes('.git')) {
        replaceCount += walkAndReplace(fullPath);
      }
    } else if (fullPath.endsWith('.md')) {
      const content = fs.readFileSync(fullPath, 'utf8');
      if (content.includes('[[마스터 허브]]')) {
        const newContent = content.replace(/\[\[마스터 허브\]\]/g, '[[00. COBIL 마스터 허브|마스터 허브]]');
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${fullPath}`);
        replaceCount++;
      }
    }
  }
  return replaceCount;
}

const total = walkAndReplace(targetDir);
console.log(`Total files updated: ${total}`);
