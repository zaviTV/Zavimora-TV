
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDSAVNDTMmu_q85W_7NQYDdHkpHVVmG8u0",
  authDomain: "zavitv-8c7d5.firebaseapp.com",
  projectId: "zavitv-8c7d5",
  storageBucket: "zavitv-8c7d5.firebasestorage.app",
  messagingSenderId: "2556562789",
  appId: "1:2556562789:web:c97d66f3eda0f5b503a58c",
  measurementId: "G-4C407DG6JE"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
