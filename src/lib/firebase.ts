/**
 * Optional Google sign-in via Firebase Authentication.
 *
 * Firebase is loaded lazily (only when the student clicks "Continue with Google")
 * and only used to obtain a Google ID token. The server verifies the token and
 * issues its own session; no well-being data is sent to Firebase.
 */
import firebaseConfig from '../../firebase-applet-config.json';

export async function getGoogleIdToken(): Promise<string> {
  const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup, signOut }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ]);
  const app = getApps()[0] || initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const result = await signInWithPopup(auth, new GoogleAuthProvider());
  const token = await result.user.getIdToken();
  // The app keeps its own session; sign out of Firebase straight away.
  await signOut(auth).catch(() => undefined);
  return token;
}
