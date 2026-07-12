import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\StaffManagement.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update useAuth to include currentViewBranchId
content = content.replace(
    "const { appUser } = useAuth();",
    "const { appUser, currentViewBranchId } = useAuth();"
)

# 2. Replace allBranchesInStaff logic
old_logic = """          {/* 직원 테이블 - 지점별 섹션 */}
          {(() => {
            // 지점 목록 계산: 이사/대표는 전체, 그 외는 본인 지점만
            const DEFAULT_BRANCH = '본사';
            const allBranchesInStaff = isDirectorOrAbove
              ? Array.from(new Set(staff.map(u => u.branch || DEFAULT_BRANCH)))
              : [appUser.branch || DEFAULT_BRANCH];
  
            // 없는 지점이 있으면 추가
            companyBranches.forEach(b => { if (!allBranchesInStaff.includes(b)) allBranchesInStaff.push(b); });
            if (!allBranchesInStaff.includes(DEFAULT_BRANCH)) allBranchesInStaff.unshift(DEFAULT_BRANCH);"""

new_logic = """          {/* 직원 테이블 - 지점별 섹션 */}
          {(() => {
            // 지점 목록 계산: 이사/대표는 전체, 그 외는 본인 지점만
            const DEFAULT_BRANCH = '본사';
            let allBranchesInStaff: string[] = [];
            
            if (isDirectorOrAbove) {
              if (currentViewBranchId) {
                // 사이드바에서 특정 지점을 선택한 경우 해당 지점만 표시
                allBranchesInStaff = [currentViewBranchId === 'HQ' ? DEFAULT_BRANCH : currentViewBranchId];
              } else {
                // 전 지점 통합 보기
                allBranchesInStaff = Array.from(new Set(staff.map(u => u.branch || DEFAULT_BRANCH)));
                companyBranches.forEach(b => { if (!allBranchesInStaff.includes(b)) allBranchesInStaff.push(b); });
                if (!allBranchesInStaff.includes(DEFAULT_BRANCH)) allBranchesInStaff.unshift(DEFAULT_BRANCH);
              }
            } else {
               allBranchesInStaff = [appUser.branch || DEFAULT_BRANCH];
            }"""

if old_logic in content:
    content = content.replace(old_logic, new_logic)
else:
    # If indentation is slightly different, try regex
    old_pattern = re.compile(r"\{\/\* 吏곸썝 ?뚯씠釉?- 吏€?먮퀎 ?뱀뀡 \*\/\}.*?if \(!allBranchesInStaff\.includes\(DEFAULT_BRANCH\)\) allBranchesInStaff\.unshift\(DEFAULT_BRANCH\);", re.DOTALL)
    
    # Just in case Korean characters are broken in regex, I'll match structurally
    old_pattern_fallback = re.compile(r"const DEFAULT_BRANCH = '본사';\s*const allBranchesInStaff = isDirectorOrAbove\s*\?\s*Array\.from\(new Set\(staff\.map\(u => u\.branch \|\| DEFAULT_BRANCH\)\)\)\s*:\s*\[appUser\.branch \|\| DEFAULT_BRANCH\];\s*companyBranches\.forEach\(b => \{ if \(!allBranchesInStaff\.includes\(b\)\) allBranchesInStaff\.push\(b\); \}\);\s*if \(!allBranchesInStaff\.includes\(DEFAULT_BRANCH\)\) allBranchesInStaff\.unshift\(DEFAULT_BRANCH\);")
    
    match = old_pattern_fallback.search(content)
    if match:
        replacement = """const DEFAULT_BRANCH = '본사';
            let allBranchesInStaff: string[] = [];
            
            if (isDirectorOrAbove) {
              if (currentViewBranchId) {
                allBranchesInStaff = [currentViewBranchId === 'HQ' ? DEFAULT_BRANCH : currentViewBranchId];
              } else {
                allBranchesInStaff = Array.from(new Set(staff.map(u => u.branch || DEFAULT_BRANCH)));
                companyBranches.forEach(b => { if (!allBranchesInStaff.includes(b)) allBranchesInStaff.push(b); });
                if (!allBranchesInStaff.includes(DEFAULT_BRANCH)) allBranchesInStaff.unshift(DEFAULT_BRANCH);
              }
            } else {
               allBranchesInStaff = [appUser.branch || DEFAULT_BRANCH];
            }"""
        content = content.replace(match.group(0), replacement)
    else:
        print("COULD NOT FIND LOGIC BLOCK TO REPLACE")

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated StaffManagement.tsx to respect currentViewBranchId")
