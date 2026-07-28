const fs = require('fs');
const path = require('path');

const walkSync = function(dir, filelist) {
  const files = fs.readdirSync(dir);
  filelist = filelist || [];
  files.forEach(function(file) {
    if (fs.statSync(path.join(dir, file)).isDirectory()) {
      if (file !== '.git' && file !== '.obsidian' && file !== 'node_modules') {
        filelist = walkSync(path.join(dir, file), filelist);
      }
    }
    else {
      if (file.endsWith('.md')) {
        filelist.push(path.join(dir, file));
      }
    }
  });
  return filelist;
};

const allMdFiles = walkSync('C:\\Users\\cs376\\안티그래비티\\second-brain');
const logs = allMdFiles.filter(f => f.includes('대화') || f.includes('기록') || f.includes('로그') || f.includes('log'));

console.log(logs.join('\n'));
