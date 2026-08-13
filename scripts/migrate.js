require('dotenv').config({ path: '.env.local' });
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

// Initialize Firebase Admin
let app;
if (getApps().length === 0) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;

  if (privateKey && clientEmail) {
    app = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      })
    });
  } else {
    // Rely on Application Default Credentials (ADC) or local emulator configuration
    console.log("No explicit service account keys found in environment. Initializing with default config.");
    app = initializeApp({
      projectId: projectId || 'demo-project'
    });
  }
} else {
  app = getApps()[0];
}

const db = getFirestore(app);

async function runMigration() {
  console.log("Starting Firestore Subcollection Migration...");
  
  // 1. Build listId -> companyCode map from Inventory_Lists
  const companyCodeMap = {};
  const inventoryListsSnap = await db.collection("Inventory_Lists").get();
  console.log(`Fetched ${inventoryListsSnap.size} Inventory_Lists to build mapping.`);
  inventoryListsSnap.forEach(doc => {
    const data = doc.data();
    if (data.company_code) {
      companyCodeMap[doc.id] = data.company_code;
    }
  });

  // Flat target collections (excluding Lists which has nested subcollections)
  const targetCollections = [
    "Messenger",
    "Inventory_Lists",
    "Inventory_Transactions",
    "Orders",
    "Clients",
    "Events",
    "Notices"
  ];

  const migrationStats = {};

  // Migrate flat collections
  for (const collectionName of targetCollections) {
    console.log(`\nMigrating collection: ${collectionName}...`);
    const snap = await db.collection(collectionName).get();
    let successCount = 0;
    let skipCount = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const company_code = data.company_code;

      if (!company_code) {
        console.warn(`[Warning] Document ${docSnap.id} in ${collectionName} has no company_code. Skipping.`);
        skipCount++;
        continue;
      }

      const targetRef = db.collection("Companies").doc(company_code).collection(collectionName).doc(docSnap.id);
      await targetRef.set(data);
      successCount++;
    }

    migrationStats[collectionName] = { total: snap.size, migrated: successCount, skipped: skipCount };
    console.log(`Migrated ${successCount}/${snap.size} documents for ${collectionName}. (Skipped: ${skipCount})`);
  }

  // Migrate Lists nested structure: Folders and Items
  console.log("\nMigrating Lists collection (Folders & Items)...");
  
  // Collect all list IDs to migrate
  const listIdsSet = new Set(Object.keys(companyCodeMap));
  try {
    const listDocsRefs = await db.collection("Lists").listDocuments();
    listDocsRefs.forEach(ref => listIdsSet.add(ref.id));
  } catch (e) {
    console.warn("Could not list document references under Lists. Relying on Inventory_Lists mapping.");
  }

  let totalFoldersMigrated = 0;
  let totalItemsMigrated = 0;
  let listSkipCount = 0;

  for (const listId of listIdsSet) {
    let company_code = companyCodeMap[listId];

    // If company_code not found in mapping, try to resolve it from the items inside
    if (!company_code) {
      const sampleItems = await db.collection("Lists").doc(listId).collection("Items").limit(5).get();
      for (const docSnap of sampleItems.docs) {
        if (docSnap.data().company_code) {
          company_code = docSnap.data().company_code;
          companyCodeMap[listId] = company_code;
          break;
        }
      }
    }

    if (!company_code) {
      console.warn(`[Warning] Could not resolve company_code for List ID: ${listId}. Skipping its nested folders and items.`);
      listSkipCount++;
      continue;
    }

    // Migrate Folders under Lists/{listId}/Folders
    const foldersSnap = await db.collection("Lists").doc(listId).collection("Folders").get();
    for (const folderDoc of foldersSnap.docs) {
      const folderData = folderDoc.data();
      // Ensure company_code is set in folderData
      if (!folderData.company_code) {
        folderData.company_code = company_code;
      }
      await db.collection("Companies").doc(company_code)
        .collection("Lists").doc(listId)
        .collection("Folders").doc(folderDoc.id)
        .set(folderData);
      totalFoldersMigrated++;
    }

    // Migrate Items under Lists/{listId}/Items
    const itemsSnap = await db.collection("Lists").doc(listId).collection("Items").get();
    for (const itemDoc of itemsSnap.docs) {
      const itemData = itemDoc.data();
      // Ensure company_code is set in itemData
      if (!itemData.company_code) {
        itemData.company_code = company_code;
      }
      await db.collection("Companies").doc(company_code)
        .collection("Lists").doc(listId)
        .collection("Items").doc(itemDoc.id)
        .set(itemData);
      totalItemsMigrated++;
    }
  }

  console.log(`\nLists migration completed:`);
  console.log(`- Folders migrated: ${totalFoldersMigrated}`);
  console.log(`- Items migrated: ${totalItemsMigrated}`);
  console.log(`- Lists skipped due to unresolved companyCode: ${listSkipCount}`);

  console.log("\n=== Migration Stats Summary ===");
  console.table(migrationStats);
  console.log("Migration script execution finished successfully.");
}

runMigration().catch(err => {
  console.error("Migration failed with error:", err);
  process.exit(1);
});
