import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Replace the fetchBranches logic with onSnapshot
old_fetch = """    const fetchBranches = async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;

        const res = await fetch('/api/companies/branches-collection', {
          headers: { Authorization: `Bearer ${idToken}` }
        });
        if (!res.ok) throw new Error('Failed to fetch branches');
        
        const data = await res.json();
        if (data.branches) {
          setBranches(data.branches);
        }
      } catch (error) {
        console.error("Sidebar branches load error:", error);
      }
    };

    fetchBranches();"""

new_fetch = """    if (!companyCode) return;
    
    const branchesRef = collection(db, "Companies", companyCode, "Branches");
    const unsubscribe = onSnapshot(branchesRef, (snapshot) => {
      const branchesData = snapshot.docs.map(doc => ({
        id: doc.id,
        name: doc.data().name || doc.id
      }));
      setBranches(branchesData);
    });

    return () => unsubscribe();"""

# If the exact old_fetch string isn't found, try a regex replacement
if old_fetch in content:
    content = content.replace(old_fetch, new_fetch)
else:
    # Use regex to find and replace the fetchBranches block
    pattern = re.compile(r"const fetchBranches = async \(\) => \{.*?fetchBranches\(\);", re.DOTALL)
    content = pattern.sub(new_fetch, content)

# Fix duplicate dropdown options in Sidebar.tsx
# Replace: <option value="">전 지점 통합 보기</option>
# Replace: <option value="">본사 (지정 안함)</option>
# But wait, the filter already excludes '통합 보기', why is it duplicated?
# Ah! The branches fetched from `Companies/{companyCode}/Branches` don't have '통합 보기'. It's only if a user maliciously named a branch '전 지점 통합 보기'.
# The user's screenshot had "본사 (지정 안함)" and "본사 (지정 안함)" in the modal.
# This means the `<option value="">본사 (지정 안함)</option>` was hardcoded, AND there was another option coming from `branches` because maybe the filter didn't catch it, or maybe there's another hardcoded option?
# In Sidebar.tsx:
# <option value="">전 지점 통합 보기</option>
# <option value="HQ">본사 (HQ)</option>
# {branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && b.id !== 'HQ').map(...)}
# This code is already filtering! If the user sees duplicates, maybe they added a branch literally named "본사 (지정 안함)" or "본사 (HQ)"?
# No, in image 2: "전 지점 통합 보기" (from value=""), then "전 지점 통합 보기" (from where???).
# Let's check `currentViewBranchId` state. In AuthContext, `currentViewBranchId` defaults to `null`.
# Ah! If `branches` returned by API contains an array of strings instead of objects? No, it's an object `{id, name}`.

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated Sidebar branches fetch to onSnapshot.")
