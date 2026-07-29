const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain';
const backlinkText = '\\n\\n🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]';

let injectedCount = 0;

function injectBacklinksGlobally(dir) {
    if (!fs.existsSync(dir)) return;
    
    // Skip internal folders
    if (dir.includes('.obsidian') || dir.includes('.git') || dir.includes('node_modules')) return;
    
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
            injectBacklinksGlobally(fullPath);
        } else if (fullPath.endsWith('.md')) {
            const content = fs.readFileSync(fullPath, 'utf8');
            
            if (!content.includes('🔗 **Related**:')) {
                fs.appendFileSync(fullPath, backlinkText);
                console.log(`Fixed Orphan: ${fullPath}`);
                injectedCount++;
            }
        }
    }
}

console.log('Scanning ALL nodes for orphans...');
injectBacklinksGlobally(targetDir);
console.log(`Scan complete. Fixed ${injectedCount} orphaned nodes.`);
