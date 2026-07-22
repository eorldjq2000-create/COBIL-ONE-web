const fs = require('fs');
const violations = [
'src/app/hr/evaluation/components/Feedback4AModal.tsx',
'src/app/hr/recruiting/components/JobCreationModal.tsx',
'src/app/hr/recruiting/components/SarExtractionModal.tsx',
'src/app/sales/[[...slug]]/page.tsx',
'src/components/CommandPalette.tsx',
'src/components/common/DetailWidgets.tsx',
'src/components/common/Pagination.tsx',
'src/components/dashboard/ExpiringItemsAlerts.tsx',
'src/components/dashboard/LowStockAlerts.tsx',
'src/components/dashboard/widgets/AuditLogWidget.tsx',
'src/components/dashboard/widgets/HeaderWidget.tsx',
'src/components/dashboard/widgets/RelationWidget.tsx',
'src/components/Footer.tsx',
'src/components/hr/AttendanceTab.tsx',
'src/components/hr/PayrollTab.tsx',
'src/components/hr/StaffCardModal.tsx',
'src/components/inventory/AddItemForm.tsx',
'src/components/inventory/MasterItemForm.tsx',
'src/components/inventory/MasterItemTable.tsx',
'src/components/inventory/MoveItemsModal.tsx',
'src/components/ModuleGuardModal.tsx',
'src/components/PayrollSettingsModal.tsx',
'src/components/production/EquipmentCard.tsx',
'src/components/production/MrpTable.tsx',
'src/components/production/WorkOrderKanban.tsx',
'src/components/QuotationTemplate.tsx',
'src/components/sales/CollectionFormModal.tsx',
'src/components/sales/frames/SalesCollectionsFrame.tsx',
'src/components/sales/OrderApprovalsTab.tsx',
'src/components/sales/SalesTab.tsx',
'src/components/SCM/PurchaseOrderForm.tsx',
'src/components/SCM/PurchaseOrderTable.tsx',
'src/components/SCM/SalesOrderForm.tsx',
'src/components/SCM/SalesOrderTable.tsx'
];

for (const file of violations) {
  let content = fs.readFileSync(file, 'utf-8');
  content = '"use client";\n\n' + content;
  fs.writeFileSync(file, content);
}
console.log('Injected use client to ' + violations.length + ' files');
