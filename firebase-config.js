// Firebase project settings for Time Ledger.
// These values are public by design (they only identify the project);
// who can read or change data is decided by firestore.rules.
// Until the project is created this stays null and the homepage shows a "being set up" notice.
export const firebaseConfig = null;

// Accounts that can open the admin page. Firestore rules enforce the same list.
export const ADMIN_EMAILS = ['anej.korsic@gmail.com'];
