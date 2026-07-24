require('dotenv').config({ path: '.env.local' });
const { initializeApp, cert } = require('firebase-admin/app');
const { getStorage } = require('firebase-admin/storage');

const pkString = process.env.FIREBASE_PRIVATE_KEY;
const serviceAccount = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: pkString.replace(/\\n/g, '\n'),
};

const adminApp = initializeApp({
  credential: cert(serviceAccount),
});

const adminStorage = getStorage(adminApp);

adminStorage.getBuckets()
  .then(res => {
    console.log('Available buckets:', res[0].map(b => b.name));
  })
  .catch(err => {
    console.error('Failed to list buckets:', err.message);
  });
