export async function isParcelIssueEnabled(db: any): Promise<boolean> {
  if (!db) return false;
  try {
    const snap = await db.collection('System_Config').doc('MasterAPIs').get();
    if (!snap || !snap.exists) return true;
    const data = snap.data();
    if (data?.kill_switches?.parcel_issue === false) return false;
    return true;
  } catch {
    return false;
  }
}

export async function readParcelKillSwitchInTx(tx: any, db: any): Promise<boolean> {
  if (!tx || !db) return false;
  try {
    const ref = db.collection('System_Config').doc('MasterAPIs');
    const snap = await tx.get(ref);
    if (!snap || !snap.exists) return true;
    const data = snap.data();
    if (data?.kill_switches?.parcel_issue === false) return false;
    return true;
  } catch {
    return false;
  }
}
