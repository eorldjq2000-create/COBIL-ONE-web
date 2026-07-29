const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain';
const backlinkText = '\\n\\n🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]';

const now = Date.now();
const oneHourAgo = now - (2 * 60 * 60 * 1000); // 2 hours just to be safe

let injectedCount = 0;

function injectBacklinksGlobally(dir) {
    if (!fs.existsSync(dir)) return;
    
    // Skip .obsidian and .git
    if (dir.includes('.obsidian') || dir.includes('.git')) return;
    
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
            injectBacklinksGlobally(fullPath);
        } else if (fullPath.endsWith('.md')) {
            const stat = fs.statSync(fullPath);
            
            // Check if modified or created in the last 2 hours
            if (stat.mtimeMs >= oneHourAgo || stat.birthtimeMs >= oneHourAgo) {
                const content = fs.readFileSync(fullPath, 'utf8');
                
                if (!content.includes('🔗 **Related**:')) {
                    fs.appendFileSync(fullPath, backlinkText);
                    console.log(`Fixed Orphan: ${fullPath}`);
                    injectedCount++;
                }
            }
        }
    }
}

console.log('Scanning for orphaned nodes modified in the last 2 hours...');
injectBacklinksGlobally(targetDir);
console.log(`Scan complete. Fixed ${injectedCount} orphaned nodes.`);
