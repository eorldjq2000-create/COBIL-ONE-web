const admin = require('firebase-admin');
const { getApps } = require('firebase-admin/app');
const fs = require('fs');

if (!getApps().length) {
  const serviceAccount = JSON.parse(fs.readFileSync('C:\\Users\\cs376\\안티그래비티\\코빌원\\MY-DB\\serviceAccountKey.json', 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function check() {
  const users = await db.collection('Users').where('email', '==', 'eorldjq2000@gmail.com').get();
  let companyCode = 'MY-DB';
  if (!users.empty) {
    companyCode = users.docs[0].data().company_code;
  }

  console.log("Company Code:", companyCode);
  const snap = await db.collection('Companies').doc(companyCode).collection('Collections').get();
  console.log("Collections count:", snap.size);
  snap.forEach(doc => {
    console.log(doc.id, doc.data());
  });
}

check().catch(console.error);
