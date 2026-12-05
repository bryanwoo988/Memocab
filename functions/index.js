/* Memocab 的云端提醒
   - remindTick：每分钟跑一次，看谁的提醒时间到了，用 Web Push 发通知到他开启提醒的装置
   - pushTest：App 里按「发送测试通知」时，马上发一则到那台装置
   资料位置：
     users/{uid}                {reminders:[...], remind:true/false, tz, lang}
     users/{uid}/entries/{id}   词条（App 同步上来的）
     users/{uid}/devices/{id}   {sub: PushSubscription, on:true, label}
     users/{uid}/meta/remind    {提醒id: '2026-12-05@21:00'}  今天发过了没 */
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {onDocumentCreated} = require('firebase-functions/v2/firestore');
const {defineSecret, defineString} = require('firebase-functions/params');
const admin = require('firebase-admin');
const webpush = require('web-push');
const L = require('./logic');
const {tick, sendToDevices} = require('./remind');

admin.initializeApp();
const VAPID_PRIVATE_KEY = defineSecret('VAPID_PRIVATE_KEY');
const VAPID_PUBLIC_KEY = defineString('VAPID_PUBLIC_KEY');
const REGION = 'asia-southeast1';
const APP_URL = 'https://bryanwoo988.github.io/Memocab/';

function realSender() {
  const opts = {TTL: 3600, urgency: 'high',
    vapidDetails: {subject: APP_URL, publicKey: VAPID_PUBLIC_KEY.value(), privateKey: VAPID_PRIVATE_KEY.value()}};
  return (sub, payload) => webpush.sendNotification(sub, JSON.stringify(payload), opts);
}

exports.remindTick = onSchedule({schedule: 'every 1 minutes', region: REGION, secrets: [VAPID_PRIVATE_KEY], timeoutSeconds: 50, retryCount: 0},
  async () => { await tick(admin.firestore(), realSender(), new Date()); });

exports.pushTest = onDocumentCreated({document: 'users/{uid}/pushTests/{id}', region: REGION, secrets: [VAPID_PRIVATE_KEY]}, async ev => {
  const userRef = admin.firestore().collection('users').doc(ev.params.uid);
  const t = ev.data ? ev.data.data() : {};
  const m = L.msgs(t.lang).test;
  await sendToDevices(userRef, realSender(), {title: m.title, body: m.body, view: 'review', tag: 'memocab-test'}, t.device || null);
  if (ev.data) await ev.data.ref.delete().catch(() => {});
});

