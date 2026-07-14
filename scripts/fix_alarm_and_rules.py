import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\sales\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Make the smart alarm only visible on the 'order' tab
# The code currently looks like:
#         {/* 공통 스마트 알림 패널 (모든 탭에서 노출) */}
#         {inventoryAlarms.length > 0 && (
#           <div className="bg-red-50 dark:bg-red-950/20 rounded-xl p-6 border border-red-100 dark:border-red-900 mb-6">
#             ...
#           </div>
#         )}

if "{/* 공통 스마트 알림 패널 (모든 탭에서 노출) */}" in content:
    new_code = """        {/* 공통 스마트 알림 패널 (주문 탭에서만 노출) */}
        {activeTab === 'order' && inventoryAlarms.length > 0 && ("""
    content = content.replace("{/* 공통 스마트 알림 패널 (모든 탭에서 노출) */}\n        {inventoryAlarms.length > 0 && (", new_code)
    # Also handle CRLF
    content = content.replace("{/* 공통 스마트 알림 패널 (모든 탭에서 노출) */}\r\n        {inventoryAlarms.length > 0 && (", new_code)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed sales page to hide alarm on other tabs")

# Now fix firestore.rules
rules_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\firestore.rules"

with open(rules_path, "r", encoding="utf-8") as f:
    rules_content = f.read()

# Replace InventoryTransactions with Inventory_Transactions
if "match /InventoryTransactions/{docId}" in rules_content:
    rules_content = rules_content.replace("match /InventoryTransactions/{docId}", "match /Inventory_Transactions/{docId}")

with open(rules_path, "w", encoding="utf-8") as f:
    f.write(rules_content)

print("Fixed firestore.rules to use Inventory_Transactions")
