import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update payrollForm state
content = content.replace(
    "const [payrollForm, setPayrollForm] = useState({ employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });",
    "const [payrollForm, setPayrollForm] = useState({ employee_uid: '', employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });"
)

content = content.replace(
    "setPayrollForm({ employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });",
    "setPayrollForm({ employee_uid: '', employee_name: '', base_salary: '', bonus: '', deduction: '', month: new Date().toISOString().slice(0, 7), memo: '' });"
)

# 2. Update addDoc for Payrolls
content = content.replace(
    "employee_name: payrollForm.employee_name, month: payrollForm.month,",
    "employee_uid: payrollForm.employee_uid, employee_name: payrollForm.employee_name, month: payrollForm.month,"
)

# 3. Update the form fields to use select for employee
# The current form rendering maps over an array of fields. We need to split it so the first field is a select.
old_form_part = """                  {[{ label: '직원명 *', key: 'employee_name', placeholder: '예: 홍길동', type: 'text' },
                  { label: '기본급 *', key: 'base_salary', placeholder: '기본급 입력', type: 'number' },
                  { label: '상여/수당', key: 'bonus', placeholder: '상여금 입력', type: 'number' },
                  { label: '공제합계 (원)', key: 'deduction', placeholder: '예: 350000', type: 'number' },
                  ].map(f => ("""

if old_form_part not in content:
    # try flexible matching
    import re
    form_pattern = re.compile(r"\{\[\{ label: '직원명 \*'.*?\]\.map\(f => \(", re.DOTALL)
    match = form_pattern.search(content)
    if match:
        old_form_part = match.group(0)

new_form_part = """                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">직원명 *</label>
                    <select 
                      required 
                      value={payrollForm.employee_uid} 
                      onChange={e => {
                        const selectedStaff = allStaff.find(s => s.uid === e.target.value);
                        setPayrollForm(p => ({ 
                          ...p, 
                          employee_uid: e.target.value, 
                          employee_name: selectedStaff ? (selectedStaff.user_name || selectedStaff.name) : '' 
                        }));
                      }}
                      className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900"
                    >
                      <option value="">직원 선택</option>
                      {allStaff.filter(s => s.role !== 'master').map(s => (
                        <option key={s.uid} value={s.uid}>{s.user_name || s.name}</option>
                      ))}
                    </select>
                  </div>
                  {[{ label: '기본급 *', key: 'base_salary', placeholder: '기본급 입력', type: 'number' },
                  { label: '상여/수당', key: 'bonus', placeholder: '상여금 입력', type: 'number' },
                  { label: '공제합계 (원)', key: 'deduction', placeholder: '예: 350000', type: 'number' },
                  ].map(f => ("""

content = content.replace(old_form_part, new_form_part)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated hr/page.tsx")
