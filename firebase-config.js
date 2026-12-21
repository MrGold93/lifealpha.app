// Firebase project settings for Time Ledger.
// These values are public by design (they only identify the project);
// who can read or change data is decided by firestore.rules.
export const firebaseConfig = {
  apiKey: "AIzaSyAbFTZu0LlRr7t89839nuiz8OsXonDKVQs",
  authDomain: "time-ledger-aa538.firebaseapp.com",
  projectId: "time-ledger-aa538",
  storageBucket: "time-ledger-aa538.firebasestorage.app",
  messagingSenderId: "934910567466",
  appId: "1:934910567466:web:18352065cb534cdfa78f53"
};

// Accounts that can open the admin page. Firestore rules enforce the same list.
export const ADMIN_EMAILS = ['anej.korsic@gmail.com'];
