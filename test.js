const fs = require('fs');
const { getAdminDb } = require('./src/lib/firebase-admin');

async function check() {
  const adminDb = getAdminDb();
  const doc = await adminDb.collection('system_config').doc('global_apis').get();
  console.log(doc.data());
}
check();
