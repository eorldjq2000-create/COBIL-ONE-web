const fs = require('fs');
const path = 'C:/Users/cs376/OneDrive/바탕 화면/코빌원_원클릭_자동배포.bat';
const content = `\uFEFF@echo off\r
chcp 65001 >nul\r
title COBIL ONE Auto Deploy\r
echo ==============================================\r
echo COBIL ONE Auto Deploy Script (MY-DB and COBIL-admin)\r
echo ==============================================\r
echo.\r
\r
set EMAIL=eorldjq2000@gmail.com\r
set NAME=eorldjq2000\r
\r
echo [1/2] Deploying MY-DB...\r
cd /d "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB"\r
git config user.email %EMAIL%\r
git config user.name %NAME%\r
git add .\r
git commit --allow-empty -m "Auto deploy from OneClick Script"\r
git push origin HEAD:main\r
echo.\r
echo MY-DB push completed!\r
echo ----------------------------------------------\r
echo.\r
\r
echo [2/2] Deploying COBIL-admin...\r
cd /d "C:\\Users\\cs376\\안티그래비티\\코빌원\\COBIL-admin"\r
git config user.email %EMAIL%\r
git config user.name %NAME%\r
git add .\r
git commit --allow-empty -m "Auto deploy from OneClick Script"\r
git push origin HEAD:main\r
echo.\r
echo COBIL-admin push completed!\r
echo ----------------------------------------------\r
echo.\r
\r
echo ==============================================\r
echo All code pushed successfully.\r
echo Vercel build will start shortly.\r
echo.\r
pause >nul\r
`;

fs.writeFileSync(path, content, 'utf8');
