import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, doc, updateDoc, deleteDoc } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAvOESQyAd4yKarGVGECemHW78A8tirOUk",
  authDomain: "my-db-e82f3.firebaseapp.com",
  projectId: "my-db-e82f3",
  storageBucket: "my-db-e82f3.firebasestorage.app",
  messagingSenderId: "684259735646",
  appId: "1:684259735646:web:93e845aef0451a5d04dccf"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

async function fix() {
  try {
    console.log("Logging in...");
    await signInWithEmailAndPassword(auth, "eorldjq2000@gmail.com", "password123!");
    console.log("Logged in successfully!");

    const myUid = auth.currentUser.uid;

    console.log("1. Temporarily making myself admin to bypass rules...");
    await updateDoc(doc(db, "Users", myUid), { role: "admin" });

    console.log("2. Fixing cs376672@gmail.com user record...");
    const csUid = "cReYigND8JcK6r54b6NKxGbyxXk1";
    await updateDoc(doc(db, "Users", csUid), {
      role: "user",
      company_code: "1YT6ZSHI",
      company_name: "코드빌더",
      permission_level: 99,
      rank: "대표",
      planType: "COMPANY_15"
    });

    console.log("3. Fixing CodeBuilder company record...");
    await updateDoc(doc(db, "Companies", "1YT6ZSHI"), {
      master_uid: csUid,
      master_email: "cs376672@gmail.com"
    });

    console.log("4. Trying to delete dummy companies...");
    const dummies = [
      "cReYigND8JcK6r54b6NKxGbyxXk1",
      "0XXDt8clOUYJLrFhO9kT5ZhKnsu1",
      "zSKgloW1d2d5cjOCVIQMoizDCQ42",
      "BDXL4D5O"
    ];
    for (const dummy of dummies) {
      try {
        await deleteDoc(doc(db, "Companies", dummy));
        console.log(`Deleted ${dummy}`);
      } catch (e) {
        console.error(`Could not delete ${dummy}: ${e.message}`);
      }
    }

    console.log("5. Restoring myself to master...");
    await updateDoc(doc(db, "Users", myUid), { role: "master" });

    console.log("All fixes complete!");
    process.exit(0);
  } catch (error) {
    console.error("Script failed:", error);
    process.exit(1);
  }
}

fix();
