import re
import os

base_dir = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src"

# 1. Fix toast in finance/journal-entries/page.tsx
fe_file = os.path.join(base_dir, "app", "finance", "journal-entries", "page.tsx")
if os.path.exists(fe_file):
    with open(fe_file, "r", encoding="utf-8") as f:
        content = f.read()
    if "import { toast }" not in content:
        content = "import { toast } from 'sonner';\n" + content
        with open(fe_file, "w", encoding="utf-8") as f:
            f.write(content)

# 2. Fix getDocs in transactions/page.tsx
tx_file = os.path.join(base_dir, "app", "transactions", "page.tsx")
if os.path.exists(tx_file):
    with open(tx_file, "r", encoding="utf-8") as f:
        content = f.read()
    if "getDocs" not in content[:500] and "firebase/firestore" in content[:500]:
        content = content.replace(
            "collection, query, where, orderBy, onSnapshot",
            "collection, query, where, orderBy, onSnapshot, getDocs"
        )
        # If replace failed because it's slightly different
        if "getDocs" not in content[:500]:
            content = content.replace("from 'firebase/firestore';", ", getDocs } from 'firebase/firestore';").replace("} ,", ",")
        with open(tx_file, "w", encoding="utf-8") as f:
            f.write(content)

print("Fixed other missing imports")
