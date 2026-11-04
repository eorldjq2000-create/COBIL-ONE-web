const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json'); // We don't have this! Let's use dotenv and admin sdk with the project credentials. Wait, how did firebase-admin work in next.js? It uses process.env.FIREBASE_PROJECT_ID etc!
