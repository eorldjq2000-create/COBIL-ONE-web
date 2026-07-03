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
    throw new Error("No admin credentials found in .env.local!");
  }
} else {
  app = getApps()[0];
}

const db = getFirestore(app);

async function cleanupOldRootCollections() {
  const collectionsToDelete = [
    "Messenger",
    "Inventory_Lists",
    "Inventory_Transactions",
    "Orders",
    "Clients",
    "Events",
    "Notices",
    "Lists"
  ];

  console.log("Starting cleanup of old root collections...");

  for (const colName of collectionsToDelete) {
    console.log(`Deleting collection: ${colName}...`);
    try {
      const colRef = db.collection(colName);
      // recursiveDelete will delete the collection and all its subcollections!
      await db.recursiveDelete(colRef);
      console.log(`✅ Successfully deleted collection: ${colName}`);
    } catch (e) {
      console.error(`❌ Error deleting collection ${colName}:`, e);
    }
  }

  console.log("Cleanup finished.");
}

cleanupOldRootCollections().catch(err => {
  console.error("Script failed:", err);
  process.exit(1);
});
