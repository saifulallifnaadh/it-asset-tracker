import { initializeApp } from "firebase/app";
import {
  initializeAuth,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  signOut,
  connectAuthEmulator,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  query,
  where,
  getDocsFromServer,
  getDocFromServer,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";

let auth, db;
export async function initialize() {
  const config = TEST_EMULATORS
    ? { projectId: "demo-tracker", apiKey: "demo-key" }
    : await (await fetch("/__/firebase/init.json")).json();
  const app = initializeApp(config);
  auth = initializeAuth(app, { persistence: browserSessionPersistence });
  db = getFirestore(app);
  if (TEST_EMULATORS) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  await auth.authStateReady();
  return !!auth.currentUser;
}
export async function login(email, password) {
  try {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch {
    throw Error("Sign-in failed. Check your email, password and connection.");
  }
}
export function logout() {
  return signOut(auth);
}
export async function inventory() {
  const account = auth.currentUser;
  if (!account) throw Error("Please sign in.");
  const profile = (
    await getDocFromServer(doc(db, "users", account.uid))
  ).data();
  if (!profile?.active || !["Admin", "IT_Staff"].includes(profile.role)) {
    await logout();
    throw Error("Ask your administrator to enable staff access.");
  }
  const snapshot = await getDocsFromServer(
    query(collection(db, "assets"), where("archived_at", "==", null)),
  );
  return {
    user: { username: account.email, role: profile.role },
    data: snapshot.docs
      .map((d) => ({ ...d.data(), id: d.id }))
      .sort((a, b) => b.created_at.toMillis() - a.created_at.toMillis()),
  };
}
export function archiveAsset(id) {
  return updateDoc(doc(db, "assets", id), { archived_at: serverTimestamp() });
}
export function inventoryToday() {
  return new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
  });
}
export async function saveAsset(id, fields) {
  const values = Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, v.trim()]),
  );
  if (values.status === "Active" && values.expiry_date < inventoryToday())
    throw Error("Active assets need an expiry date of today or later.");
  const key = values.asset_number.toLowerCase();
  if (!/^[a-z0-9][a-z0-9_. -]{0,99}$/.test(key) || !values.user_owned)
    throw Error("Check the asset number and assigned person.");
  const asset = id ? doc(db, "assets", id) : doc(collection(db, "assets"));
  await runTransaction(db, async (tx) => {
    const oldKey = id
      ? (await tx.get(asset)).data().asset_number.toLowerCase()
      : null;
    if (oldKey !== key) {
      const tag = doc(db, "tags", key);
      if ((await tx.get(tag)).exists())
        throw Error("Asset number already registered.");
      tx.set(tag, { asset: asset.id });
      if (oldKey) tx.delete(doc(db, "tags", oldKey));
    }
    if (id) tx.update(asset, values);
    else
      tx.set(asset, {
        ...values,
        created_at: serverTimestamp(),
        archived_at: null,
      });
  });
}
