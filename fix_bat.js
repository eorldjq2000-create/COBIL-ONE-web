const fs = require('fs');

const content = `\uFEFF@echo off
chcp 65001 >nul
title COBIL ONE Auto Deploy
echo ==============================================
echo COBIL ONE Auto Deploy Script (MY-DB and COBIL-admin)
echo ==============================================
echo.

set EMAIL=eorldjq2000@gmail.com
set NAME=eorldjq2000

echo [1/2] Deploying MY-DB...
cd /d "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB"
git config user.email %EMAIL%
git config user.name %NAME%
git add .
git commit --allow-empty -m "Auto deploy from OneClick Script"
git push origin HEAD:main
echo.
echo MY-DB push completed!
echo ----------------------------------------------
echo.

echo [2/2] Deploying COBIL-admin...
cd /d "C:\\Users\\cs376\\안티그래비티\\코빌원\\COBIL-admin"
git config user.email %EMAIL%
git config user.name %NAME%
git add .
git commit --allow-empty -m "Auto deploy from OneClick Script"
git push origin HEAD:main
echo.
echo COBIL-admin push completed!
echo ----------------------------------------------
echo.

echo ==============================================
echo All code pushed successfully.
echo Vercel build will start shortly.
echo.
pause >nul
`;

fs.writeFileSync('C:/Users/cs376/OneDrive/바탕 화면/코빌원_원클릭_자동배포.bat', content, 'utf8');
