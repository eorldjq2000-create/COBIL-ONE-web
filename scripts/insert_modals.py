import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# We need to insert the modals at the end of HRContent.
# Find "    </SubscriptionGuard>" which is the end of HRContent return statement
modals = """
      {/* Modals for Settings and Stub Viewer */}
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
    </SubscriptionGuard>"""

if "<PayrollSettingsModal" not in content:
    content = content.replace("    </SubscriptionGuard>", modals)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Inserted modals into HRContent")
