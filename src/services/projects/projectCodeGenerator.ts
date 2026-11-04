export async function generateNextProjectCode(
  adminDb: FirebaseFirestore.Firestore,
  company_code: string
): Promise<string> {
  try {
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('Projects')
      .orderBy('project_code', 'desc')
      .limit(1)
      .get();

    if (snap.empty) {
      return 'PJ-0001';
    }

    const latest = snap.docs[0].data()?.project_code;
    if (typeof latest === 'string' && /^PJ-\d{4,}$/.test(latest)) {
      const numPart = parseInt(latest.replace('PJ-', ''), 10);
      if (!isNaN(numPart)) {
        const nextNum = numPart + 1;
        return `PJ-${String(nextNum).padStart(4, '0')}`;
      }
    }

    // fallback with count
    const countSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('Projects')
      .count()
      .get();
    const count = countSnap.data().count + 1;
    return `PJ-${String(count).padStart(4, '0')}`;
  } catch {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `PJ-${randomSuffix}`;
  }
}
