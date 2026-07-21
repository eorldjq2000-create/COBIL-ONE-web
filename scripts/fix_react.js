const fs = require('fs');
const path = require('path');

const files = [
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\warehouse\\TransactionsContent.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\sidebar\\WarehouseCreateModal.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\SCM\\PurchaseOrderTable.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\SCM\\SalesOrderTable.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\sales\\CollectionsTab.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\sales\\frames\\sub\\OrderList.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\app\\production\\[[...slug]]\\page.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\inventory\\TransferHistoryTable.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\approval\\ApprovalDocTable.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\production\\MrpTable.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\sales\\OrderApprovalsTab.tsx",
  "C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\src\\components\\warehouse\\ClientsContent.tsx"
];

for (const file of files) {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    if (content.includes('React.useEffect') && !content.includes('import React')) {
      content = 'import React from "react";\n' + content;
      fs.writeFileSync(file, content, 'utf8');
      console.log('Fixed ' + file);
    }
  }
}
