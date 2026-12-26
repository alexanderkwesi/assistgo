/* Set API to your backend URL, for example https://api.example.com
/* Set API to your backend URL, for example https://api.example.com
   Leave it empty to run in browser-only demo mode. */
const API='https://assistgo.onrender.com';/* set to your FastAPI URL, for example https://api.example.com. Empty = demo mode in this browser */

/* Meetings use WebRTC. Add a TURN server here if people on strict networks cannot connect. */
const ICE=[{urls:'stun:stun.l.google.com:19302'}];

// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCh2gQsKT64Cf38uYIEvIupYdDMuJf3P5s",
  authDomain: "assistgo-dcfe6.firebaseapp.com",
  projectId: "assistgo-dcfe6",
  storageBucket: "assistgo-dcfe6.firebasestorage.app",
  messagingSenderId: "927856447498",
  appId: "1:927856447498:web:4bb72f0a231319b466cff3",
  measurementId: "G-XVPDXDPWMX"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
