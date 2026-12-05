// ── 云端同步设置 / Cloud sync config ──────────────────────────────
// 留空 (null) = 只用本机模式：所有功能都能用，只是没有 Google 登录和云端同步。
// 把 Firebase 项目的 Web App 设置贴进来，就会开启 Google 登录 + 云端同步。（步骤见 README.md）
// Leave null for local-only mode. Paste your Firebase web config to enable
// Google sign-in and cloud sync. (See README.md)
window.FIREBASE_CONFIG = null;

/* 例 / Example:
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "memocab-xxxxx.firebaseapp.com",
  projectId: "memocab-xxxxx",
  storageBucket: "memocab-xxxxx.firebasestorage.app",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
*/
