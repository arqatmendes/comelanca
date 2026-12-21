/* Configuração pública do Firebase (não é segredo: a proteção vem do login e das regras do Firestore) */
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDdD40MfJFpgBf6rlV5zx4jKgxJJnDeKKM',
  authDomain: 'lembranca-a460e.firebaseapp.com',
  projectId: 'lembranca-a460e',
  storageBucket: 'lembranca-a460e.firebasestorage.app',
  messagingSenderId: '157439903037',
  appId: '1:157439903037:web:7b3fc5f303a9b5f9c37154'
};

/* Endereço do conector (Cloudflare): envia os lembretes diários para o iPhone */
window.LEMBRANCA_API = 'https://lembranca-mcp.arq-atmendes.workers.dev';
try { if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('lembranca:api')) window.LEMBRANCA_API = localStorage.getItem('lembranca:api'); } catch (e) { /* ok */ }
