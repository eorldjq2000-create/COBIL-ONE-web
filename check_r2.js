const { getAdminDb } = require('./src/lib/firebase-admin');
const adminDb = getAdminDb();
async function check() {
  const snapshot = await adminDb.collectionGroup('JournalEntries').orderBy('created_at', 'desc').limit(5).get();
  snapshot.forEach(doc => {
    console.log(doc.id, '=>', doc.data().r2_object_key, doc.data().created_at);
  });
}
check().catch(console.error);
