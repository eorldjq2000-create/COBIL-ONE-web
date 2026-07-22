const cp = require('child_process');
cp.execSync('git config user.email eorldjq2000@gmail.com');
cp.execSync('git add .');
cp.execSync('git commit -m "fix: adjust TopNav padding when sidebar is collapsed to prevent hamburger menu overlap"');
cp.execSync('git push origin main');
console.log('pushed to git');
