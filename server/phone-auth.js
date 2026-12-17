import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let firebaseApp;

function getFirebaseApp() {
  if (firebaseApp) return firebaseApp;
  const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (!encoded) return null;
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is not valid base64-encoded JSON');
  }
  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('Firebase service account is missing required fields');
  }
  firebaseApp = getApps().length
    ? getApp()
    : initializeApp({ credential: cert(serviceAccount) });
  return firebaseApp;
}

export async function requirePhoneAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([A-Za-z0-9._-]+)$/);
  if (!match) return res.status(401).json({ error: 'Phone verification is required. Please sign in first.' });

  try {
    const app = getFirebaseApp();
    if (!app) return res.status(503).json({ error: 'Secure sign-in is not configured on this server yet.' });
    const decoded = await getAuth(app).verifyIdToken(match[1], true);
    if (decoded.firebase?.sign_in_provider !== 'phone' || typeof decoded.phone_number !== 'string') {
      return res.status(403).json({ error: 'A verified mobile-number sign-in is required.' });
    }
    req.auth = { uid: decoded.uid, phoneNumber: decoded.phone_number };
    return next();
  } catch {
    return res.status(401).json({ error: 'Your sign-in has expired or is invalid. Please sign in again.' });
  }
}


// Admin APIs require an explicit Firebase custom claim set by a trusted operator.
export async function requireAdminAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([A-Za-z0-9._-]+)$/);
  if (!match) return res.status(401).json({ error: 'Administrator sign-in is required.' });
  try {
    const app = getFirebaseApp();
    if (!app) return res.status(503).json({ error: 'Secure sign-in is not configured on this server yet.' });
    const decoded = await getAuth(app).verifyIdToken(match[1], true);
    if (decoded.admin !== true) return res.status(403).json({ error: 'Administrator permission is required.' });
    req.auth = { uid: decoded.uid, phoneNumber: decoded.phone_number || null, admin: true };
    return next();
  } catch {
    return res.status(401).json({ error: 'Administrator sign-in has expired or is invalid.' });
  }
}
