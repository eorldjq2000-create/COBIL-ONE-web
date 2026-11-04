const fs = require('fs');
const path = require('path');

const TARGET_COLLECTIONS = [
  "Messenger",
  "Inventory_Lists",
  "Lists",
  "Inventory_Transactions",
  "Orders",
  "Clients",
  "Events",
  "Notices"
];

function scanDirectory(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      if (file !== 'node_modules' && file !== '.next' && file !== '.git' && file !== '.agents') {
        scanDirectory(fullPath);
      }
    } else if (stat.isFile() && (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js') || file.endsWith('.jsx'))) {
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, index) => {
        TARGET_COLLECTIONS.forEach(col => {
          // Look for references like "Messenger", 'Messenger', or collection(..., "Messenger")
          const regex = new RegExp(`["']${col}["']`, 'g');
          if (regex.test(line)) {
            console.log(`${fullPath}:${index + 1}: ${line.trim()}`);
          }
        });
      });
    }
  }
}

console.log("Scanning src directory for collection references...");
scanDirectory(path.join(__dirname, 'src'));
console.log("Scan complete.");
