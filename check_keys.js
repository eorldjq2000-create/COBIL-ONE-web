const { getAdminDb } = require('./src/lib/firebase-admin');
const adminDb = getAdminDb();
async function check() {
  const doc = await adminDb.collection('system_config').doc('global_apis').get();
  console.log('Upstage Key exists:', !!doc.data().upstage_key);
  console.log('OpenAI Key exists:', !!doc.data().openai_key);
  console.log('Active provider:', doc.data().active_ocr_provider);
}
check().catch(console.error);
