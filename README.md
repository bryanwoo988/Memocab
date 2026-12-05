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

提醒由 **Cloudflare Workers**（免费方案）每分钟检查一次、在你设定的时间发出。
Firebase 继续用免费的 Spark 方案，不需要绑信用卡。全部在网页上操作，不用安装任何东西。
要先完成上面的 Google 登录设置。

**A. 从 Firebase 下载服务账号金钥**
1. Firebase 控制台 → ⚙️ **项目设置** → **服务账号（Service accounts）** → **生成新的私钥（Generate new private key）**。
2. 会下载一个 `.json` 文件。**这是密码**：不要放进这个仓库、不要贴到聊天里，等一下只贴进 Cloudflare。

**B. 在 Cloudflare 建立 Worker**
1. 到 https://dash.cloudflare.com 注册 / 登录（免费）。
2. 左侧 **Compute (Workers)** → **Workers & Pages** → **Create** → **Start with Hello World!**，
   名称填 `memocab-remind` → **Deploy**。
3. 点 **Edit code**，把编辑器里原本的内容全部删掉，换成本仓库 [`worker/memocab-remind.js`](worker/memocab-remind.js) 的全部内容 → **Deploy**。

**C. 设定两个秘密（Secrets）**

到这个 Worker 的 **Settings → Variables and Secrets → Add**，类型选 **Secret**：
1. 名称 `FIREBASE_SA`，值：用文字编辑器打开 A 下载的 `.json`，**整个内容**（从 `{` 到 `}`）复制贴上。
2. 名称 `VAPID_KEYS`，值：打开 Worker 的网址（例如 `https://memocab-remind.<你的名字>.workers.dev`），
   页面会帮你产生一组推播金钥，把那一整行复制贴上。

   贴好后再打开 Worker 网址，应该全部打勾；按「测试能不能读到 Firestore」确认连得上。

**D. 每分钟执行一次**

**Settings → Trigger Events（或 Triggers）→ Add → Cron Triggers**，填 `* * * * *` → 保存。

**E. 告诉 App 提醒服务在哪里**

把 Worker 网址页面最后显示的那一行放进 `config.js`，推上 GitHub：
```js
window.REMIND_URL = "https://memocab-remind.<你的名字>.workers.dev";
```

> 免费额度：Cloudflare 每天 10 万次请求（每分钟一次 = 1,440 次）；Firestore 每天 5 万次读取（平常每分钟只读 1 次）。都远低于上限。
>
> 要换推播金钥的话，在 Cloudflare 改掉 `VAPID_KEYS` 就好；App 下次打开会自动重新登记，每台装置不用重设。

### 在手机上开启
- **iPhone / iPad**（iOS 16.4 以上）：一定要先 Safari → 分享 → **加入主屏幕**，从主屏幕的图示打开 Memocab。
- 设置 → 提醒 → 这台装置的通知 → **开启** → 允许通知。
- 「新增提醒」可以设：
  - **复习提醒**：几点、哪几天；可选「有词要复习时才提醒」或「每次都提醒」。通知会写有几个词等你复习，点开直接进复习。
  - **记新词提醒**：几点、哪几天；如果那天还没记过新词才提醒，点开直接进输入框。
- 「发送测试通知」可以马上确认这台装置收得到。
- 提醒设定跟着 Google 账号走；每台装置要各自按一次「开启」。
