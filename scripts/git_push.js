const cp = require('child_process');
cp.execSync('git config user.email eorldjq2000@gmail.com');
cp.execSync('git add .');
cp.execSync('git commit -m "feat: apply useLanguage AST injection to 214 UI components"');
cp.execSync('git push origin main');
console.log('pushed to git');
