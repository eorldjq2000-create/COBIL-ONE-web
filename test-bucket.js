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
const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
console.log('Bucket config:', bucketName);

let actualBucketName = bucketName;
if (bucketName && bucketName.includes('.firebasestorage.app')) {
  actualBucketName = bucketName.replace('.firebasestorage.app', '.appspot.com');
}

console.log('Testing with bucket:', actualBucketName);

const bucket = adminStorage.bucket(actualBucketName);
bucket.getFiles({ maxResults: 1 })
  .then(res => {
    console.log('Successfully connected to bucket!', res[0].map(f => f.name));
  })
  .catch(err => {
    console.error('Bucket connection failed:', err.message);
  });
