const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain';

let noLinkCount = 0;
const noLinkFiles = [];

function checkLinks(dir) {
    if (!fs.existsSync(dir)) return;
    if (dir.includes('.obsidian') || dir.includes('.git') || dir.includes('node_modules')) return;
    
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            checkLinks(fullPath);
        } else if (fullPath.endsWith('.md')) {
            const content = fs.readFileSync(fullPath, 'utf8');
            if (!content.includes('[[00. COBIL 마스터 허브')) {
                noLinkCount++;
                noLinkFiles.push(fullPath);
            }
        }
    }
}

checkLinks(targetDir);
console.log(`Found ${noLinkCount} files without the master hub link.`);
if(noLinkCount > 0) {
    console.log('First 10 files:', noLinkFiles.slice(0, 10));
}
