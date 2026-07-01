import fs from 'fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';
import dotenv from 'dotenv';

dotenv.config({ path: 'g:/내 드라이브/안티그래비티/MY-DB/.env.local' });

const privateKey = process.env.FIREBASE_PRIVATE_KEY;
if (!privateKey) {
  console.error("No private key found in .env.local");
  process.exit(1);
}

const app = initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: privateKey.replace(/\\n/g, '\n'),
  }),
});

const rulesClient = getSecurityRules(app);
const rules = fs.readFileSync('g:/내 드라이브/안티그래비티/MY-DB/firestore.rules', 'utf8');

rulesClient.releaseFirestoreRulesetFromSource(rules)
  .then(() => {
    console.log("RULES DEPLOYED SUCCESSFULLY");
    process.exit(0);
  })
  .catch(err => {
    console.error("FAILED TO DEPLOY RULES:", err);
    process.exit(1);
  });
