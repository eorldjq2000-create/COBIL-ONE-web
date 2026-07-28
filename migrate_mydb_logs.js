const fs = require('fs');
const path = require('path');

const brainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';
const sourceDir = path.join(brainPath, 'Works', 'COBIL', '코빌원', 'MY-DB', '대화기록_보관소');

if (fs.existsSync(sourceDir)) {
  const files = fs.readdirSync(sourceDir);
  for (const file of files) {
    if (file.endsWith('.md')) {
      const oldPath = path.join(sourceDir, file);
      const stat = fs.statSync(oldPath);
      const d = stat.birthtime; // Or mtime
      const year = d.getFullYear().toString();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      
      const targetDir = path.join(brainPath, 'Diary', year, month, day);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Format: YYYY-MM-DD_[프로젝트명]_기존파일명.md
      let newFileName = file;
      if (!newFileName.startsWith(`${year}-${month}-${day}`)) {
        newFileName = `${year}-${month}-${day}_[MY-DB]_` + file;
      }
      
      const newPath = path.join(targetDir, newFileName);
      fs.renameSync(oldPath, newPath);
      console.log(`Moved: ${file} -> ${newPath}`);
    }
  }
  
  try {
    fs.rmdirSync(sourceDir);
    console.log(`Removed directory: ${sourceDir}`);
  } catch (e) {
    console.log(`Could not remove source directory (might not be empty): ${e.message}`);
  }
} else {
  console.log(`Source directory not found: ${sourceDir}`);
}
