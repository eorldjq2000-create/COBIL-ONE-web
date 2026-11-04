const { initializeApp } = require('firebase/app');
const { getAuth, signInAnonymously } = require('firebase/auth');

const firebaseConfig = {
  apiKey: "AIzaSyAvOESQyAd4yKarGVGECemHW78A8tirOUk",
  authDomain: "my-db-e82f3.firebaseapp.com",
  projectId: "my-db-e82f3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

signInAnonymously(auth)
  .then(() => console.log('✅ Auth success: API Key is VALID'))
  .catch(e => {
    console.error('❌ Auth Error:', e.code);
    console.error(e.message);
  });
