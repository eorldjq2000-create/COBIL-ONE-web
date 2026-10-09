import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function run() {
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!email || !rawKey) {
    console.log('자격증명 없음 — 실행 안 함');
    process.exit(2);
  }

  const key = rawKey.replace(/\\n/g, '\n');
  const app = getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: cert({
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'my-db-e82f3',
          clientEmail: email,
          privateKey: key,
        }),
      });

  const db = getFirestore(app);
  const companiesSnap = await db.collection('Companies').get();

  for (const compDoc of companiesSnap.docs) {
    const cc = compDoc.id;
    let countTracked = 0;
    let countFood = 0;
    let countAssigned = 0;
    let countMismatch = 0;

    const listsSnap = await db.collection('Companies').doc(cc).collection('Lists').get();
    for (const listDoc of listsSnap.docs) {
      const listId = listDoc.id;
      const itemsSnap = await db
        .collection('Companies')
        .doc(cc)
        .collection('Lists')
        .doc(listId)
        .collection('Items')
        .get();

      for (const itemDoc of itemsSnap.docs) {
        const it = itemDoc.data() || {};
        if (it.lot_tracked === true) countTracked += 1;
        if (it.is_food === true) countFood += 1;
        if (typeof it.lot_assigned_qty === 'number' && it.lot_assigned_qty > 0) countAssigned += 1;
        if (it.lot_counter_mismatch === true) countMismatch += 1;
      }
    }

    const lotsSnap = await db
      .collection('Companies')
      .doc(cc)
      .collection('InventoryLots')
      .where('lot_scheme', '==', 'V2')
      .get();
    const v2LotsCount = lotsSnap.docs.length;

    console.log(`[${cc}] lot_tracked: ${countTracked}, is_food: ${countFood}, lot_assigned_qty>0: ${countAssigned}, lot_counter_mismatch: ${countMismatch}, V2 LOTs: ${v2LotsCount}`);
  }
}

run();
