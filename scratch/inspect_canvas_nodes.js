const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

console.log('TOTAL CANVAS NODES:', canvasData.nodes.length);
canvasData.nodes.forEach((n, idx) => {
  const firstLine = (n.text || '').split('\n')[0] || n.file || 'NO_TITLE';
  console.log(`Node [${idx}] ID: ${n.id} | Title: ${firstLine}`);
});
