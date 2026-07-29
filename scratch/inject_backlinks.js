const fs = require('fs');
const path = require('path');

const targetDir = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\도움되는것들\\\\AI_글로벌_스킬_백업';
const backlinkText = '\\n\\n🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]';

function injectBacklinks(dir) {
    if (!fs.existsSync(dir)) return;
    
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
            injectBacklinks(fullPath);
        } else if (fullPath.endsWith('.md')) {
            const content = fs.readFileSync(fullPath, 'utf8');
            
            // Idempotency check: check if it already has the link or similar
            if (!content.includes('🔗 **Related**:')) {
                fs.appendFileSync(fullPath, backlinkText);
                console.log(`Injected backlink: ${fullPath}`);
            }
        }
    }
}

injectBacklinks(targetDir);
console.log('Backlink injection complete.');
