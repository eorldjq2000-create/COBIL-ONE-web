require('dotenv').config({ path: '.env.local' });
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccount = require('../../my-db-e82f3-firebase-adminsdk-fbsvc-e66cd651fe.json');
let app;
if (getApps().length === 0) {
  app = initializeApp({ credential: cert(serviceAccount) });
} else {
  app = getApps()[0];
}

const db = getFirestore(app);

async function runMigration() {
  console.log("Starting branch_id Migration... Defaulting to 'HQ'");

  // 1. Migrate Users
  const usersSnap = await db.collection("Users").get();
  let userCount = 0;
  let userUpdates = 0;
  const userBatch = db.batch();
  usersSnap.forEach(doc => {
    userCount++;
    const data = doc.data();
    if (!data.branch_id) {
      userBatch.update(doc.ref, { branch_id: 'HQ' });
      userUpdates++;
    }
  });
  if (userUpdates > 0) await userBatch.commit();
  console.log(`Users: checked ${userCount}, updated ${userUpdates}`);

  // 2. Migrate Companies Subcollections
  const companiesSnap = await db.collection("Companies").get();
  const targetSubcollections = [
    "SalesOrders", "Orders", "BOM", "ProductionOrders", 
    "JournalEntries", "Inventory_Lists", "Inventory_Transactions",
    "Attendance", "Payrolls", "LeaveRequests", "Approvals",
    "Accounts", "Clients"
  ];

  for (const companyDoc of companiesSnap.docs) {
    const company_code = companyDoc.id;
    console.log(`\nMigrating company: ${company_code}`);

    for (const subcol of targetSubcollections) {
      const snap = await companyDoc.ref.collection(subcol).get();
      let updateCount = 0;
      let batches = [];
      let currentBatch = db.batch();
      let opCount = 0;

      for (const doc of snap.docs) {
        const data = doc.data();
        if (!data.branch_id) {
          currentBatch.update(doc.ref, { branch_id: 'HQ' });
          updateCount++;
          opCount++;

          if (opCount === 500) {
            batches.push(currentBatch);
            currentBatch = db.batch();
            opCount = 0;
          }
        }
      }
      
      if (opCount > 0) {
        batches.push(currentBatch);
      }

      for (const b of batches) {
        await b.commit();
      }

      console.log(`  - ${subcol}: checked ${snap.size}, updated ${updateCount}`);
    }
    
    // Lists/{listId}/Items subcollection (Inventory items)
    const listsSnap = await companyDoc.ref.collection("Lists").get();
    let itemCount = 0;
    for (const listDoc of listsSnap.docs) {
       const itemsSnap = await listDoc.ref.collection("Items").get();
       let ibatches = [];
       let icurrentBatch = db.batch();
       let iopCount = 0;
       
       for (const itemDoc of itemsSnap.docs) {
          if (!itemDoc.data().branch_id) {
             icurrentBatch.update(itemDoc.ref, { branch_id: 'HQ' });
             itemCount++;
             iopCount++;
             if(iopCount === 500) {
                 ibatches.push(icurrentBatch);
                 icurrentBatch = db.batch();
                 iopCount = 0;
             }
          }
       }
       if (iopCount > 0) ibatches.push(icurrentBatch);
       for(const b of ibatches) await b.commit();
    }
    console.log(`  - Lists/Items: updated ${itemCount} items`);
  }

  console.log("\nMigration completed successfully.");
}

runMigration().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});
