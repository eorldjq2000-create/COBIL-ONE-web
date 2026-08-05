const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

const targets = ['3df86a8731f0ab86', '7864d9cd9e2b287a', 'b9e296b688637edf', 'fd1b5983a6518664'];

targets.forEach(id => {
  const node = canvasData.nodes.find(n => n.id === id);
  console.log(`=== NODE ${id} ===`);
  if (node) {
    console.log(node.text.slice(0, 500));
  } else {
    console.log('NOT FOUND');
  }
  console.log('\n----------------------------------------\n');
});
