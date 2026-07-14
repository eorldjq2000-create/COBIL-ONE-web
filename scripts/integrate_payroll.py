import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Imports
if "PayrollSettingsModal" not in content:
    imports = """import StaffManagement from '@/components/StaffManagement';
import PayrollSettingsModal, { PayrollSettings, defaultPayrollSettings } from '@/components/PayrollSettingsModal';
import PayStubViewer from '@/components/PayStubViewer';
import { doc, getDoc, setDoc } from 'firebase/firestore';"""
    content = content.replace("import StaffManagement from '@/components/StaffManagement';", imports)

# 2. States
if "const [showPayrollSettings, setShowPayrollSettings]" not in content:
    states = """  const [showPayrollSettings, setShowPayrollSettings] = useState(false);
  const [showPayStubViewer, setShowPayStubViewer] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<any>(null);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(defaultPayrollSettings);"""
    
    # Insert after `const [showLeaveForm, setShowLeaveForm] = useState(false);`
    content = content.replace("const [showLeaveForm, setShowLeaveForm] = useState(false);", "const [showLeaveForm, setShowLeaveForm] = useState(false);\n" + states)

# 3. Load Settings
load_settings = """  // Load Settings
  useEffect(() => {
    if (!appUser?.company_code) return;
    const loadSettings = async () => {
      try {
        const d = await getDoc(doc(db, 'Companies', appUser.company_code, 'Settings', 'Payroll'));
        if (d.exists()) {
          setPayrollSettings({ ...defaultPayrollSettings, ...d.data() });
        }
      } catch (e) {}
    };
    loadSettings();
  }, [appUser?.company_code]);"""

if "// Load Settings" not in content:
    # Insert before loadAll()
    content = content.replace("  const loadAll = useCallback(async () => {", load_settings + "\n\n  const loadAll = useCallback(async () => {")

# 4. Auto Calculation Function
# Instead of replacing onChange, we can use a helper inside the component
helper = """  const calculateDeduction = (base: number, bonus: number) => {
    const total = base + bonus;
    const pension = Math.floor(total * (payrollSettings.nationalPension / 100) / 10) * 10;
    const health = Math.floor(total * (payrollSettings.healthInsurance / 100) / 10) * 10;
    const longTermCare = Math.floor(health * (payrollSettings.longTermCare / 100) / 10) * 10;
    const employment = Math.floor(total * (payrollSettings.employmentInsurance / 100) / 10) * 10;
    const incomeTax = Math.floor(total * (payrollSettings.incomeTaxRate / 100) / 10) * 10;
    const localTax = Math.floor(incomeTax * (payrollSettings.localTaxRate / 100) / 10) * 10;
    return pension + health + longTermCare + employment + incomeTax + localTax;
  };"""

if "const calculateDeduction" not in content:
    content = content.replace("  const handlePayroll = async", helper + "\n\n  const handlePayroll = async")

# 5. Change Payroll Form Inputs to trigger auto calc
# Specifically, we need to replace the mapping of inputs.
# The original code maps over an array of fields. 
old_map = """                  {[
                    { label: '직원명 *', key: 'employee_name', placeholder: '예: 홍길동', type: 'text' },
                    { label: '귀속 년월', key: 'month', placeholder: '', type: 'month' },
                    { label: '기본급(원) *', key: 'base_salary', placeholder: '예: 3000000', type: 'number' },
                    { label: '상여금(원)', key: 'bonus', placeholder: '예: 300000', type: 'number' },
                    { label: '공제액(원)', key: 'deduction', placeholder: '예: 350000', type: 'number' },
                  ].map(f => (
                    <div key={f.key}>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{f.label}</label>
                      <input type={f.type} required={f.label.includes('*')} placeholder={f.placeholder} value={(payrollForm as any)[f.key]}
                        onChange={e => setPayrollForm(p => ({ ...p, [f.key]: e.target.value }))}
                        className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                    </div>
                  ))}"""

new_map = """                  {[
                    { label: '직원명 *', key: 'employee_name', placeholder: '예: 홍길동', type: 'text' },
                    { label: '귀속 년월', key: 'month', placeholder: '', type: 'month' },
                    { label: '기본급(원) *', key: 'base_salary', placeholder: '예: 3000000', type: 'number' },
                    { label: '상여금(원)', key: 'bonus', placeholder: '예: 300000', type: 'number' },
                    { label: '공제액(원)', key: 'deduction', placeholder: '예: 자동 계산 (수정 가능)', type: 'number' },
                  ].map(f => (
                    <div key={f.key}>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{f.label}</label>
                      <input type={f.type} required={f.label.includes('*')} placeholder={f.placeholder} value={(payrollForm as any)[f.key]}
                        onChange={e => {
                          const val = e.target.value;
                          setPayrollForm(p => {
                            const newP = { ...p, [f.key]: val };
                            if (f.key === 'base_salary' || f.key === 'bonus') {
                              const base = Number(newP.base_salary || 0);
                              const bonus = Number(newP.bonus || 0);
                              newP.deduction = calculateDeduction(base, bonus).toString();
                            }
                            return newP;
                          });
                        }}
                        className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                    </div>
                  ))}"""

content = content.replace(old_map, new_map)

# 6. Add Settings Button
old_payroll_btn = """{tab === 'payroll' && canViewAllPayroll && <button onClick={() => setShowPayrollForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />급여 등록</button>}"""
new_payroll_btn = """{tab === 'payroll' && canViewAllPayroll && (
                <>
                  <button onClick={() => setShowPayrollSettings(true)} className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-sm font-medium">
                    ⚙️ 급여 설정
                  </button>
                  <button onClick={() => setShowPayrollForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" />급여 등록</button>
                </>
              )}"""

if "⚙️ 급여 설정" not in content:
    content = content.replace(old_payroll_btn, new_payroll_btn)

# 7. Add View Stub button
old_status_btn = """                                      <td className="px-4 py-2 text-center">
                                        {canViewAllPayroll
                                          ? <button onClick={() => handleTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>
                                          : <span className={`px-2 py-0.5 rounded-full text-[11px] ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</span>
                                        }
                                      </td>"""
new_status_btn = """                                      <td className="px-4 py-2 flex items-center justify-center gap-2">
                                        <button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">
                                          명세서
                                        </button>
                                        {canViewAllPayroll
                                          ? <button onClick={() => handleTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>
                                          : <span className={`px-2 py-0.5 rounded-full text-[11px] ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</span>
                                        }
                                      </td>"""

if "명세서" not in content:
    content = content.replace(old_status_btn, new_status_btn)

# 8. Render Modals at the bottom
modals = """      {/* Modals for Settings and Stub Viewer */}
      <PayrollSettingsModal 
        companyCode={appUser?.company_code || ''}
        isOpen={showPayrollSettings}
        onClose={() => setShowPayrollSettings(false)}
        onSaved={setPayrollSettings}
      />
      <PayStubViewer
        payroll={selectedPayroll}
        settings={payrollSettings}
        isOpen={showPayStubViewer}
        onClose={() => setShowPayStubViewer(false)}
        companyName={appUser?.company_name || '우리회사'}
      />
    </div>
  );
}

export default function HRPage() {"""

if "PayStubViewer" not in content.split("export default function HRPage()")[0]:
    content = content.replace("    </div>\n  );\n}\n\nexport default function HRPage() {", modals)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated hr/page.tsx with Settings and Viewer")
