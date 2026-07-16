import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\PayStubViewer.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Modify the filtering logic to prioritize UID matching, and fallback to name matching.
old_filter = """        // Filter by employee name locally, trimming spaces just in case
        const targetName = (payroll.employee_name || '').trim();
        const monthRecords = records.filter(r => {
          const empName = (r.employee_name || r.user_name || r.name || '').trim();
          return empName === targetName;
        });"""

new_filter = """        // Filter by employee uid if available, otherwise fallback to name matching
        const targetUid = payroll.employee_uid;
        const targetName = (payroll.employee_name || '').trim();
        const monthRecords = records.filter(r => {
          if (targetUid && r.uid) {
            return r.uid === targetUid;
          }
          const empName = (r.employee_name || r.user_name || r.name || '').trim();
          return empName === targetName;
        });"""

content = content.replace(old_filter, new_filter)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated PayStubViewer.tsx")
