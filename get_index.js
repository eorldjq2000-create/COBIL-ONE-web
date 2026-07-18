const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
require('dotenv').config({ path: '.env.local' });

if (!getApps().length) {
  const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');
  initializeApp({
    credential: cert({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: privateKey,
    })
  });
}

const db = getFirestore();

async function getLinks() {
  console.log("Generating links...");
  
  try {
    await db.collectionGroup("InventoryReservations")
      .where("status", "==", "RESERVED")
      .where("created_at", "<", new Date().toISOString())
      .limit(1)
      .get();
  } catch (e) {
    console.log("Link 1:", e.message);
  }

  try {
    await db.collectionGroup("TransactionalOutbox")
      .where("status", "==", "PENDING")
      .limit(1)
      .get();
  } catch (e) {
    console.log("Link 2:", e.message);
  }

  try {
    await db.collectionGroup("Applications")
      .where("created_at", "<", new Date().toISOString())
      .limit(1)
      .get();
  } catch (e) {
    console.log("Link 3:", e.message);
  }
}

getLinks();
