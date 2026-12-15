// Import the functions you need from the SDKs you need
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries



// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyA6lAYVOE41L-TzYKuoXyVDajDSLdH4zDc",
  authDomain: "attendance-checke.firebaseapp.com",
  projectId: "attendance-checke",
  storageBucket: "attendance-checke.firebasestorage.app",
  messagingSenderId: "728331771430",
  appId: "1:728331771430:web:4b027ed77916bb048990e7"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, auth, db, storage };