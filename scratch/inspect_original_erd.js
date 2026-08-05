const fs = require('fs');
const origData = JSON.parse(fs.readFileSync('c:/Users/cs376/안티그래비티/코빌원/MY-DB/scratch/original_canvas.json', 'utf8'));

const erdNode = origData.nodes.find(n => n.id === '3df86a8731f0ab86');
if (erdNode) {
  console.log(erdNode.text);
}
