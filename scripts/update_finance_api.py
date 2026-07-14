import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\api\finance\journal-entries\route.ts"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

bulk_logic = """
    const body = await req.json();

    if (Array.isArray(body)) {
      // Bulk insert
      const batch = db.batch();
      const newIds: string[] = [];
      body.forEach((entry) => {
        const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
        batch.set(newEntryRef, {
          ...entry,
          created_at: FieldValue.serverTimestamp(),
          created_by: uid,
          creator_name: userData.name || (userData as any).user_name || '관리자'
        });
        newIds.push(newEntryRef.id);
      });
      await batch.commit();
      return NextResponse.json({ success: true, count: newIds.length, ids: newIds });
    } else {
      // Single insert
      const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
      
      await newEntryRef.set({
        ...body,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        creator_name: userData.name || (userData as any).user_name || '관리자'
      });

      return NextResponse.json({ success: true, id: newEntryRef.id });
    }
"""

content = re.sub(
    r'const body = await req\.json\(\);.*?return NextResponse\.json\(\{ success: true, id: newEntryRef\.id \}\);',
    bulk_logic.strip(),
    content,
    flags=re.DOTALL
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Updated finance API for bulk insert.")
