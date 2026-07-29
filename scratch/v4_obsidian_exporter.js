const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const roles = ['test', 'config', 'ai-agent', 'database', 'backend-api', 'backend-core', 'frontend', 'script', 'document'];

function determineRole(filePath, existingCategory) {
    if (existingCategory && roles.includes(existingCategory)) return existingCategory;
    
    const lowerPath = filePath.toLowerCase();
    for (const role of roles) {
        if (lowerPath.includes(role)) return role;
    }
    
    if (lowerPath.includes('skills')) return 'ai-agent';
    
    return 'document';
}

function processFile(filePath) {
    if (!fs.existsSync(filePath)) return;
    if (!filePath.endsWith('.md')) return;

    const stat = fs.statSync(filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    
    const parsed = matter(content);
    const data = parsed.data || {};
    
    // 1. Role Classification
    const role = determineRole(filePath, data.category);
    
    // 2. Metadata Merge
    data.title = data.title || path.basename(filePath, '.md');
    data.date = data.date || stat.birthtime.toISOString();
    data.category = role;
    data.project = data.project || 'COBIL-ONE';
    
    // 3. Tags & Fallback
    let tags = data.tags || [];
    if (!Array.isArray(tags)) tags = [tags];
    
    if (!tags.includes(role)) tags.push(role);
    
    // sanitized fallback
    const parentFolder = path.basename(path.dirname(filePath)).replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
    const fallbackTag = `role/${parentFolder}`;
    if (!tags.includes(fallbackTag) && parentFolder) {
        tags.push(fallbackTag);
    }
    
    data.tags = [...new Set(tags)];
    
    // Write back
    const newContent = matter.stringify(parsed.content, data);
    fs.writeFileSync(filePath, newContent);
    console.log('Processed:', filePath);
}

function processFolder(dirPath) {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            processFolder(fullPath);
        } else {
            processFile(fullPath);
        }
    }
}

// 1. Process specific files
const filesToProcess = [
    'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\00. 시스템 및 동기화 가이드.md',
    'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md',
    'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md',
    'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\01_시스템_모듈\\\\창고_모듈.md'
];

filesToProcess.forEach(processFile);

// 2. Process Skills backup folder
processFolder('C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\도움되는것들\\\\AI_글로벌_스킬_백업');
