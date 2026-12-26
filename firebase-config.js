// Firebase project settings for LifeAlpha.
// These values are public by design (they only identify the project);
// who can read or change data is decided by firestore.rules.
//
// The site picks its project from the address it is opened at:
//   lifealpha.app / www.lifealpha.app            -> production (real accounts and data)
//   anything else (staging.lifealpha.app, tests)  -> staging   (test accounts and data only)
const PRODUCTION = {
  apiKey: "AIzaSyAbFTZu0LlRr7t89839nuiz8OsXonDKVQs",
  authDomain: "time-ledger-aa538.firebaseapp.com",
  projectId: "time-ledger-aa538",
  storageBucket: "time-ledger-aa538.firebasestorage.app",
  messagingSenderId: "934910567466",
  appId: "1:934910567466:web:18352065cb534cdfa78f53"
};

const STAGING = {
  apiKey: "AIzaSyCLxB9_q6d1_VwDApkx4SbpJY4ARK5_R8s",
  authDomain: "time-ledger-staging.firebaseapp.com",
  projectId: "time-ledger-staging",
  storageBucket: "time-ledger-staging.firebasestorage.app",
  messagingSenderId: "375876521892",
  appId: "1:375876521892:web:a88e92dedc2434e96a7b31"
};

const PRODUCTION_HOSTS = ['lifealpha.app', 'www.lifealpha.app'];
export const environment = PRODUCTION_HOSTS.includes(location.hostname) ? 'production' : 'staging';
export const firebaseConfig = environment === 'production' ? PRODUCTION : STAGING;

// Whether the switch for two-factor sign-in in Profile can be used. Only after the project has it: docs/handbook.md says how.
export const SECOND_STEP = { production: false, staging: false }[environment];

// The reCAPTCHA Enterprise site keys for App Check. Empty: App Check is off. docs/handbook.md says how to switch it on.
export const APP_CHECK_KEY = { production: '', staging: '' }[environment];

// Accounts that can open the admin page. Firestore rules enforce the same list.
export const ADMIN_EMAILS = ['anej.korsic@gmail.com'];
