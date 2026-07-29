const fs = require('fs');

const todoPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_스케줄러\\다음작업일정.md';
const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_스케줄러\\작업완료목록.md';

if (fs.existsSync(todoPath)) {
  let todoContent = fs.readFileSync(todoPath, 'utf8');
  let doneContent = fs.existsSync(donePath) ? fs.readFileSync(donePath, 'utf8') : '';

  const taskKeyword = "스마트 영업 수주";
  if (todoContent.includes(taskKeyword)) {
    const lines = todoContent.split('\\n');
    const remainingLines = lines.filter(line => !line.includes(taskKeyword));
    fs.writeFileSync(todoPath, remainingLines.join('\\n'), 'utf8');
    
    if (!doneContent.includes(taskKeyword)) {
      fs.writeFileSync(donePath, doneContent + "\\n- [x] 스마트 영업 수주 모듈(/sales) 숏츠 뷰 전면 개편 완료 (2026-07-20)", 'utf8');
    }
    console.log('Task state synced.');
  } else {
    console.log('Task keyword not found in todo. Adding to done anyway.');
    if (!doneContent.includes(taskKeyword)) {
      fs.writeFileSync(donePath, doneContent + "\\n- [x] 스마트 영업 수주 모듈(/sales) 숏츠 뷰 전면 개편 완료 (2026-07-20)", 'utf8');
      console.log('Task state synced (added to done).');
    }
  }
}
