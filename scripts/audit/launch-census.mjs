import admin from 'firebase-admin';
import { pathToFileURL } from 'url';
import { computeCensus } from './launch-census-core.mjs';

async function runCensus() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
    });
  }
  const db = admin.firestore();

  const [usersSnap, companiesSnap, adminsSnap, branchCodesSnap] = await Promise.all([
    db.collection('Users').get(),
    db.collection('Companies').get(),
    db.collection('Admins').get(),
    db.collection('BranchCodes').get(),
  ]);

  const users = usersSnap.docs.map((doc) => doc.data());
  const companies = companiesSnap.docs.map((doc) => doc.data());
  const admins = adminsSnap.docs.map((doc) => doc.data());
  const branchCodes = branchCodesSnap.docs.map((doc) => doc.data());

  const result = computeCensus({ users, companies, admins, branchCodes });
  console.log(JSON.stringify(result));
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCensus().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

export { runCensus };
