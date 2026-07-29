const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

function walkAndConnect(dir) {
  const files = fs.readdirSync(dir);
  let updatedCount = 0;
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (!fullPath.includes('.obsidian') && !fullPath.includes('.git') && !fullPath.includes('node_modules')) {
        updatedCount += walkAndConnect(fullPath);
      }
    } else if (fullPath.endsWith('.md')) {
      const content = fs.readFileSync(fullPath, 'utf8');
      
      // If it doesn't have a link to the Master Hub at all
      if (!content.includes('[[00. COBIL 마스터 허브') && !content.includes('[[마스터 허브]]')) {
        const backlink = '\n\n🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]';
        fs.appendFileSync(fullPath, backlink, 'utf8');
        console.log(`Connected orphaned node: ${fullPath}`);
        updatedCount++;
      }
    }
  }
  return updatedCount;
}

const total = walkAndConnect(targetDir);
console.log(`Total orphaned files connected: ${total}`);
