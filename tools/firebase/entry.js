// Só o que o app usa do Firebase; exposto em window.FB
export { initializeApp } from 'firebase/app';
export { getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, sendPasswordResetEmail, connectAuthEmulator } from 'firebase/auth';
export { initializeFirestore, persistentLocalCache, persistentSingleTabManager, memoryLocalCache, collection, doc, setDoc, deleteDoc,
  onSnapshot, writeBatch, serverTimestamp, connectFirestoreEmulator, waitForPendingWrites } from 'firebase/firestore';
