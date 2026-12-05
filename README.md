https://bryanwoo988.github.io/Memocab/

📖 Memocab — 免费英文单词/句子记录 App | A free word & sentence notebook

市面上同类 App 大多要收费，这个完全免费，没有订阅、没有广告。
Most apps like this charge you — this one is completely free, no subscription, no ads.

✅ 随手记 / Type & save — 打字存下你学到的单词或句子 / log any word or sentence you’re learning
✅ 查字典 / Look it up — 一键跳转剑桥词典查完整解释 / one tap jumps to the Cambridge Dictionary entry
✅ 归档整理 / Archive — 记熟的词可以收进归档，还能自己建文件夹分类 / move words you’ve mastered into folders you name yourself
✅ 导出备份 / Export — 一键导出 Excel 或 CSV，资料自己保管 / export to Excel or CSV anytime, your data stays with you
✅ Google 登录 + 云端同步 / Google sign-in & cloud sync — 换手机也找得回来 / your words follow you to a new phone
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
