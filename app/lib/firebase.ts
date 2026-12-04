import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCDAR3U17r54SfkwZrs-ADT-Hvf9HTM0Fo",
  authDomain: "kuryetrendyol-1a990.firebaseapp.com",
  projectId: "kuryetrendyol-1a990",
  storageBucket: "kuryetrendyol-1a990.firebasestorage.app",
  messagingSenderId: "818027571949",
  appId: "1:818027571949:web:8fd4df54ffbb5d6f5e7ae4"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
