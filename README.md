https://bryanwoo988.github.io/Memocab/

📖 Memocab — 免费英文单词/句子记录 App | A free word & sentence notebook

市面上同类 App 大多要收费，这个完全免费，没有订阅、没有广告。
Most apps like this charge you — this one is completely free, no subscription, no ads.

✅ 随手记 / Type & save — 打字存下你学到的单词或句子 / log any word or sentence you’re learning
✅ 查字典 / Look it up — 一键跳转剑桥词典查完整解释 / one tap jumps to the Cambridge Dictionary entry
✅ 归档整理 / Archive — 记熟的词可以收进归档，还能自己建文件夹分类 / move words you’ve mastered into folders you name yourself
✅ 导出备份 / Export — 一键导出 Excel 或 CSV，资料自己保管 / export to Excel or CSV anytime, your data stays with you
✅ Google 登录 + 云端同步 / Google sign-in & cloud sync — 换手机也找得回来 / your words follow you to a new phone
✅ 复习提醒 / Reminders — 自己设时间，到点推播通知（有词要复习、今天还没记新词）/ push notifications at the times you choose
✅ 深浅色 + 8 套配色 / Light, dark & 8 colour looks — 设置里随时换 / pick one in Settings
✅ 间隔复习、发音朗读、三语切换 / spaced repetition, pronunciation, 3 languages

不用下载安装，网页版直接加到手机主屏幕即可使用：
No install needed — just add it to your home screen:

📲 iOS (Safari)：

	1.	用 Safari 打开链接 / Open the link in Safari
	2.	点击底部分享按钮 ⬆️ / Tap the Share button
	3.	选「加入主屏幕」/ Tap “Add to Home Screen”
	4.	点击「添加」/ Tap “Add”

🤖 Android (Chrome)：

	1.	用 Chrome 打开链接 / Open the link in Chrome
	2.	点击右上角「⋮」菜单 / Tap the ⋮ menu (top-right)
	3.	选「添加到主屏幕」，或直接按浏览器跳出的安装提示 / Tap “Add to Home screen”, or follow Chrome’s install prompt if it appears
	4.	点击「添加」或「安装」/ Tap “Add” or “Install”


---

## 开启 Google 登录 + 云端同步（免费，约 10 分钟）

不设置也能用：`config.js` 保持 `null`，资料只存在这台装置（和以前一样）。
想用 Google 登录、换手机也找得回来，照下面做一次：

1. 打开 https://console.firebase.google.com → **添加项目**，名字例如 `memocab`（不用开 Google Analytics）。免费的 Spark 方案就够。
2. 项目首页点 **</>（Web）** 新增 Web 应用 → 复制显示的 `firebaseConfig`，贴进 `config.js`：
   ```js
   window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "memocab-xxxxx.firebaseapp.com", projectId: "memocab-xxxxx", ... };
   ```
3. 左侧 **Authentication** → 开始使用 → **Sign-in method** → 启用 **Google**。
4. 同一页 **Settings → 已获授权的网域（Authorized domains）** → 新增 `bryanwoo988.github.io`。
5. 左侧 **Firestore Database** → 创建数据库（选「正式版模式」，地区选 asia-southeast1 新加坡）→ **规则（Rules）** 标签 → 把 `firestore.rules` 的内容整个贴上 → 发布。
6. 把改好的 `config.js` 推上 GitHub。手机上重开 App，就会看到登录页。

### 资料怎么存
- 手机上的资料（IndexedDB）还是正本，离线照常能用；登录后每条词同步到 Firestore 的 `users/<你的账号>/entries/`。
- 两台装置都改过同一条，取最后修改的那份。
- 第一次登录时，这台装置上已有的词会自动上传、合并，不会重复。
- 文件夹和复习间隔也跟着账号走。
- 退出登录不会删掉手机上的资料。

---

## 开启复习提醒（推播通知）

提醒是由云端在你设定的时间发出的（每分钟检查一次），所以要先完成上面的 Google 登录设置，
而且 Firebase 项目要是 **Blaze 方案**（只有自己用的话，用量都在免费额度内）。

需要在自己电脑上装好 Node.js 和 Firebase CLI（`npm install -g firebase-tools`，然后 `firebase login`）。

1. 在这个资料夹里选好项目：
   ```bash
   firebase use --add          # 选你的 memocab 项目
   cd functions && npm install && cd ..
   ```
2. 产生一组推播金钥（VAPID）：
   ```bash
   npx web-push generate-vapid-keys
   ```
   - **Public Key**：贴进 `config.js` 的 `window.VAPID_PUBLIC_KEY = "..."`，
     也建立 `functions/.env`，内容一行：`VAPID_PUBLIC_KEY=那一串`（公开金钥，可以推上 GitHub）。
   - **Private Key**：存成云端的秘密设定（不要放进任何档案）：
     ```bash
     firebase functions:secrets:set VAPID_PRIVATE_KEY     # 贴上 Private Key
     ```
3. 部署云端提醒和安全规则：
   ```bash
   firebase deploy --only functions,firestore:rules
   ```
4. 把 `config.js`、`functions/.env` 推上 GitHub。

### 在手机上开启
- **iPhone / iPad**（iOS 16.4 以上）：一定要先 Safari → 分享 → **加入主屏幕**，从主屏幕的图示打开 Memocab。
- 设置 → 提醒 → 这台装置的通知 → **开启** → 允许通知。
- 「新增提醒」可以设：
  - **复习提醒**：几点、哪几天；可选「有词要复习时才提醒」或「每次都提醒」。通知会写有几个词等你复习，点开直接进复习。
  - **记新词提醒**：几点、哪几天；如果那天还没记过新词才提醒，点开直接进输入框。
- 「发送测试通知」可以马上确认这台装置收得到。
- 提醒设定跟着 Google 账号走；每台装置要各自按一次「开启」。
