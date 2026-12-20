// import { auth, db } from "./firebase.js";
// import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
// import {
//   doc, getDoc, getDocs, setDoc, collection, query, where, serverTimestamp
// } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
// import { applyBranding } from "./branding.js";

// const byId = (id) => document.getElementById(id);

// // ---------- Page elements ----------
// const schoolNameEl = byId("school-name");
// const schoolLogo = byId("school-logo");
// const logoutBtn = byId("logout-btn");
// const teacherPhoto = byId("teacher-photo");
// const teacherNameEl = byId("teacher-name");
// const todayDateEl = byId("today-date");
// const checkinMessage = byId("checkin-message");
// const approvalNotice = byId("approval-notice");
// const windowNotice = byId("window-notice");
// const windowNoticeText = byId("window-notice-text");
// const windowCountdown = byId("window-countdown");
// const connectionStatus = byId("connection-status");
// const locationStatus = byId("location-status");
// const phoneTimeEl = byId("phone-time");
// const offlineNotice = byId("offline-notice");
// const checkinForm = byId("checkin-form");
// const checkinSchoolId = byId("checkin-school-id");
// const checkinBtn = byId("checkin-btn");
// const scanBox = byId("qr-scan-box");
// const startScanBtn = byId("start-scan-btn");
// const stopScanBtn = byId("stop-scan-btn");
// const scanMessage = byId("qr-scan-message");
// const lastCheckinEl = byId("last-checkin");
// const syncCountEl = byId("sync-count");

// // ---------- Settings used when the principal has not saved any yet ----------
// const DEFAULTS = {
//   startTime: "08:00",
//   graceMinutes: 10,
//   windowOpen: "06:30",
//   windowClose: "09:00",
//   allowedDistance: 100
// };

// const PLACEHOLDER = '<span id="qr-scan-placeholder">The camera will show here</span>';

// // ---------- What the page knows ----------
// let uid = null;
// let schoolId = null;
// let school = null;     // schoolName, status, qrHash, settings
// let teacher = null;    // name, status, photoURL
// let myCheckins = [];   // this teacher's earlier check-ins: date and phoneTime
// let position = null;
// let locationError = "";
// let qrVerified = false;
// let loaded = false;
// let busy = false;
// let scanning = false;
// let stream = null;
// let lastScanAt = 0;

// // ---------- Small helpers ----------
// const pad = (n) => String(n).padStart(2, "0");

// const dateString = (d) =>
//   `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// const todayString = () => dateString(new Date());

// const clock = (date) =>
//   date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

// const clockWithSeconds = (date) =>
//   date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

// const formatDistance = (metres) =>
//   metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;

// // A time like "08:30" on today's date
// const timeOnDay = (hhmm) => {
//   const [h, m] = hhmm.split(":").map(Number);
//   const d = new Date();
//   d.setHours(h, m, 0, 0);
//   return d;
// };

// const setting = (key) => {
//   const saved = school && school.settings ? school.settings[key] : undefined;
//   return saved ?? DEFAULTS[key];
// };

// const countdownText = (ms) => {
//   const s = Math.max(0, Math.floor(ms / 1000));
//   return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
// };

// const withTimeout = (promise, ms) =>
//   Promise.race([
//     promise,
//     new Promise((_, reject) =>
//       setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "timeout" })), ms)
//     )
//   ]);

// const toHex = (bytes) =>
//   Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

// const sha256 = async (text) => {
//   const data = new TextEncoder().encode(text);
//   const hash = await crypto.subtle.digest("SHA-256", data);
//   return toHex(new Uint8Array(hash));
// };

// const showCheckinMessage = (text, type) => {
//   checkinMessage.textContent = text;
//   checkinMessage.className = `message ${type}`;
// };

// const showScanMessage = (text, type) => {
//   scanMessage.textContent = text;
//   scanMessage.className = `message ${type}`;
// };

// // ---------- Check-in window and lateness ----------
// const windowState = () => {
//   const now = new Date();
//   const open = timeOnDay(setting("windowOpen"));
//   const close = timeOnDay(setting("windowClose"));
//   if (now < open) return { state: "early", target: open };
//   if (now >= close) return { state: "closed", target: null };
//   return { state: "open", target: close };
// };

// const isLate = (now) => {
//   const limit = timeOnDay(setting("startTime")).getTime() + setting("graceMinutes") * 60000;
//   return now.getTime() > limit;
// };

// // ---------- Location ----------
// const distanceMetres = (lat1, lng1, lat2, lng2) => {
//   const R = 6371000;
//   const rad = (d) => (d * Math.PI) / 180;
//   const dLat = rad(lat2 - lat1);
//   const dLng = rad(lng2 - lng1);
//   const a =
//     Math.sin(dLat / 2) ** 2 +
//     Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
//   return 2 * R * Math.asin(Math.sqrt(a));
// };

// const hasSchoolLocation = () =>
//   typeof setting("latitude") === "number" && typeof setting("longitude") === "number";

// const distanceToSchool = () =>
//   position && hasSchoolLocation()
//     ? distanceMetres(position.lat, position.lng, setting("latitude"), setting("longitude"))
//     : null;

// const insideArea = () => {
//   const d = distanceToSchool();
//   return d !== null && d <= setting("allowedDistance");
// };

// const startLocation = () => {
//   if (!hasSchoolLocation()) return;
//   if (!("geolocation" in navigator)) {
//     locationError = "Location is not available";
//     return;
//   }
//   navigator.geolocation.watchPosition(
//     (pos) => {
//       position = { lat: pos.coords.latitude, lng: pos.coords.longitude };
//       locationError = "";
//       render();
//     },
//     (err) => {
//       locationError = err.code === 1 ? "Location is turned off for this page" : "Could not find your location";
//       render();
//     },
//     { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
//   );
// };

// // ---------- Check-ins waiting to be sent (saved on this phone) ----------
// const queueKey = () => `pendingCheckins_${uid}`;

// const readQueue = () => {
//   try {
//     const list = JSON.parse(localStorage.getItem(queueKey()) || "[]");
//     return Array.isArray(list) ? list : [];
//   } catch {
//     return [];
//   }
// };

// const writeQueue = (list) => {
//   try {
//     localStorage.setItem(queueKey(), JSON.stringify(list));
//   } catch (err) {
//     console.error(err);
//   }
// };

// const checkinRef = (record) =>
//   doc(db, "schools", schoolId, "checkins", `${uid}_${record.date}`);

// const saveRecord = (record) =>
//   setDoc(checkinRef(record), { ...record, serverTime: serverTimestamp() });

// const flushQueue = async () => {
//   if (!navigator.onLine || !schoolId) return;

//   const list = readQueue();
//   const remaining = [];
//   let stopped = false;

//   for (const record of list) {
//     if (stopped) {
//       remaining.push(record);
//       continue;
//     }
//     try {
//       await withTimeout(saveRecord(record), 10000);
//       myCheckins.push({ date: record.date, phoneTime: record.phoneTime });
//     } catch (err) {
//       if (err.code === "permission-denied") {
//         // Already saved, or not allowed. Sending it again would not help, so drop it.
//         continue;
//       }
//       remaining.push(record);
//       stopped = true;
//     }
//   }

//   writeQueue(remaining);
// };

// // ---------- Loading from the database (with a copy kept on the phone) ----------
// const cacheKey = () => `attendCache_${uid}`;

// const pickSchool = (s) => ({
//   schoolName: s.schoolName,
//   status: s.status ?? "active",
//   qrHash: s.qrHash ?? "",
//   settings: s.settings ?? {}
// });

// const pickTeacher = (t) =>
//   t ? { name: t.name, status: t.status, photoURL: t.photoURL || "" } : null;

// const readCache = () => {
//   try {
//     return JSON.parse(localStorage.getItem(cacheKey()) || "null");
//   } catch {
//     return null;
//   }
// };

// const writeCache = (data) => {
//   try {
//     localStorage.setItem(cacheKey(), JSON.stringify(data));
//   } catch (err) {
//     console.error(err);
//   }
// };

// const fetchMyCheckins = async () => {
//   const snap = await getDocs(
//     query(collection(db, "schools", schoolId, "checkins"), where("teacherId", "==", uid))
//   );
//   return snap.docs.map((d) => ({ date: d.data().date, phoneTime: d.data().phoneTime }));
// };

// const loadFromServer = async () => {
//   const userSnap = await getDoc(doc(db, "users", uid));
//   if (!userSnap.exists()) return { redirect: "index.html" };

//   const { role, schoolId: sid } = userSnap.data();
//   if (role === "superadmin") return { redirect: "admin.html" };
//   if (role === "admin") return { redirect: "dashboard.html" };
//   if (role !== "teacher") return { redirect: "index.html" };

//   schoolId = sid;
//   const [schoolSnap, teacherSnap, checkins] = await Promise.all([
//     getDoc(doc(db, "schools", sid)),
//     getDoc(doc(db, "schools", sid, "teachers", uid)),
//     fetchMyCheckins()
//   ]);

//   return {
//     schoolId: sid,
//     school: schoolSnap.exists() ? pickSchool(schoolSnap.data()) : null,
//     teacher: teacherSnap.exists() ? pickTeacher(teacherSnap.data()) : null,
//     checkins: checkins
//   };
// };

// // ---------- Why check-in may not be possible right now ----------
// const blockReason = () => {
//   if (!school) {
//     return { label: "Cannot check in", message: "Your school could not be found. Please contact your principal." };
//   }
//   if (!teacher) {
//     return { label: "Cannot check in", message: "Your account could not be found. Please contact your principal." };
//   }
//   if (teacher.status !== "active") {
//     return { label: "Waiting for approval", message: "Your principal has not approved you yet." };
//   }
//   if (school.status === "suspended") {
//     return { label: "School suspended", message: "Your school is suspended. Please contact your principal." };
//   }
//   if (checkedInToday()) {
//     return { label: "You are checked in", message: "You have already checked in today." };
//   }
//   const w = windowState();
//   if (w.state === "early") {
//     return { label: "Check-in has not opened", message: "Check-in has not opened yet." };
//   }
//   if (w.state === "closed") {
//     return { label: "Check-in is closed", message: "Check-in is closed for today." };
//   }
//   return null;
// };

// const checkedInToday = () => {
//   const today = todayString();
//   return myCheckins.some((c) => c.date === today) || readQueue().some((c) => c.date === today);
// };

// // ---------- Drawing the page ----------
// const showLastCheckin = () => {
//   const all = [...myCheckins, ...readQueue()].filter((c) => typeof c.phoneTime === "number");
//   if (all.length === 0) {
//     lastCheckinEl.textContent = "No check-in yet";
//     return;
//   }
//   const last = all.reduce((a, b) => (b.phoneTime > a.phoneTime ? b : a));
//   const d = new Date(last.phoneTime);
//   const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
//   lastCheckinEl.textContent = `${day}, ${clock(d)}`;
// };

// const refreshButton = () => {
//   const block = blockReason();
//   let label = "Check me in";
//   let disabled = false;

//   if (block) {
//     label = block.label;
//     disabled = true;
//   } else if (!qrVerified && !insideArea()) {
//     disabled = true;
//     if (!hasSchoolLocation()) label = "Scan the QR code to check in";
//     else if (locationError) label = "Location is off: scan the QR code";
//     else if (!position) label = "Finding your location...";
//     else label = "Not in school area: scan the QR code";
//   }

//   checkinBtn.textContent = label;
//   checkinBtn.disabled = disabled || busy;
// };

// const render = () => {
//   if (!loaded) return;

//   const now = new Date();
//   const hour = now.getHours();
//   const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
//   if (teacher) teacherNameEl.textContent = `${greeting}, ${teacher.name}`;
//   todayDateEl.textContent = now.toLocaleDateString("en-GB", {
//     weekday: "long", day: "numeric", month: "long", year: "numeric"
//   });

//   // Connection
//   const online = navigator.onLine;
//   connectionStatus.textContent = online ? "Online" : "Offline";
//   connectionStatus.className = `status-value ${online ? "ok" : "bad"}`;
//   offlineNotice.classList.toggle("hidden", online);

//   // Location
//   let text;
//   let cls;
//   if (!hasSchoolLocation()) {
//     text = "School location not set";
//     cls = "warn";
//   } else if (locationError) {
//     text = locationError;
//     cls = "bad";
//   } else if (!position) {
//     text = "Finding your location...";
//     cls = "warn";
//   } else if (insideArea()) {
//     text = "Inside the school area";
//     cls = "ok";
//   } else {
//     text = `Not in the school area (${formatDistance(distanceToSchool())} away)`;
//     cls = "bad";
//   }
//   locationStatus.textContent = text;
//   locationStatus.className = `status-value ${cls}`;

//   // Check-in window
//   const w = windowState();
//   if (w.state === "open") {
//     windowNotice.className = "window-notice open";
//     windowNoticeText.textContent = `Check-in is open until ${clock(w.target)}`;
//     windowCountdown.textContent = countdownText(w.target - now);
//   } else if (w.state === "early") {
//     windowNotice.className = "window-notice closed";
//     windowNoticeText.textContent = `Check-in opens at ${clock(w.target)}`;
//     windowCountdown.textContent = countdownText(w.target - now);
//   } else {
//     windowNotice.className = "window-notice closed";
//     windowNoticeText.textContent = "Check-in is closed for today";
//     windowCountdown.textContent = "";
//   }

//   approvalNotice.classList.toggle("hidden", !teacher || teacher.status === "active");
//   syncCountEl.textContent = readQueue().length;
//   refreshButton();
// };

// // ---------- Checking in ----------
// const runCheckIn = async () => {
//   const block = blockReason();
//   if (block) {
//     showCheckinMessage(block.message, "error");
//     return;
//   }
//   if (!qrVerified && !insideArea()) {
//     showCheckinMessage("You are outside the school area. Scan the school QR code to check in.", "error");
//     return;
//   }

//   busy = true;
//   refreshButton();

//   const now = new Date();
//   const record = {
//     teacherId: uid,
//     date: dateString(now),
//     phoneTime: now.getTime(),
//     status: isLate(now) ? "late" : "on-time"
//   };

//   try {
//     if (!navigator.onLine) {
//       throw Object.assign(new Error("offline"), { code: "offline" });
//     }
//     await withTimeout(saveRecord(record), 10000);
//     myCheckins.push({ date: record.date, phoneTime: record.phoneTime });
//     showCheckinMessage(
//       record.status === "late"
//         ? "You are checked in, but you are marked late."
//         : "You are checked in. Have a good day.",
//       "success"
//     );
//   } catch (err) {
//     if (err.code === "permission-denied") {
//       showCheckinMessage(
//         "Could not check you in. Your principal may not have approved you, or your school is suspended.",
//         "error"
//       );
//     } else if (["offline", "timeout", "unavailable"].includes(err.code)) {
//       writeQueue([...readQueue(), record]);
//       showCheckinMessage(
//         "You are offline. Your check-in is saved and will be sent when you are back online.",
//         "info"
//       );
//     } else {
//       console.error(err);
//       showCheckinMessage("Something went wrong. Please try again.", "error");
//     }
//   }

//   showLastCheckin();
// };

// const doCheckIn = async () => {
//   if (busy) return;
//   try {
//     await runCheckIn();
//   } finally {
//     qrVerified = false;
//     busy = false;
//     render();
//   }
// };

// checkinForm.addEventListener("submit", (e) => {
//   e.preventDefault();
//   doCheckIn();
// });

// // ---------- QR scanning ----------
// const stopScan = () => {
//   scanning = false;
//   if (stream) {
//     stream.getTracks().forEach((track) => track.stop());
//     stream = null;
//   }
//   scanBox.innerHTML = PLACEHOLDER;
//   startScanBtn.classList.remove("hidden");
//   stopScanBtn.classList.add("hidden");
// };

// const handleScan = async (text) => {
//   const parts = text.split("|");

//   if (parts.length !== 3 || parts[0] !== "ATTEND") {
//     showScanMessage("That is not a school attendance QR code. Please try again.", "error");
//     return;
//   }
//   if (parts[1] !== schoolId) {
//     showScanMessage("That QR code is not from your school. Please try again.", "error");
//     return;
//   }

//   let hash = "";
//   try {
//     hash = await sha256(parts[2]);
//   } catch {
//     showScanMessage("QR scanning needs a secure (https) connection.", "error");
//     return;
//   }

//   if (!school.qrHash || hash !== school.qrHash) {
//     showScanMessage("This QR code is old. Ask your principal for the new one.", "error");
//     return;
//   }

//   qrVerified = true;
//   stopScan();
//   showScanMessage("QR code accepted.", "success");
//   await doCheckIn();
// };

// const scanLoop = (jsQR, video, canvas, ctx) => {
//   const tick = async () => {
//     if (!scanning) return;

//     if (video.readyState === video.HAVE_ENOUGH_DATA && Date.now() - lastScanAt > 1500) {
//       const scale = Math.min(1, 480 / video.videoWidth);
//       canvas.width = Math.round(video.videoWidth * scale);
//       canvas.height = Math.round(video.videoHeight * scale);
//       ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
//       const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
//       const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });

//       if (found && found.data) {
//         lastScanAt = Date.now();
//         await handleScan(found.data);
//       }
//     }

//     if (scanning) requestAnimationFrame(tick);
//   };
//   requestAnimationFrame(tick);
// };

// const startScan = async () => {
//   scanMessage.classList.add("hidden");

//   if (!teacher || teacher.status !== "active") {
//     showScanMessage("Your principal has not approved you yet.", "error");
//     return;
//   }

//   try {
//     const module = await import("https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm");
//     const jsQR = module.default;

//     stream = await navigator.mediaDevices.getUserMedia({
//       video: { facingMode: "environment" },
//       audio: false
//     });

//     const video = document.createElement("video");
//     video.setAttribute("playsinline", "true");
//     video.muted = true;
//     video.srcObject = stream;
//     scanBox.innerHTML = "";
//     scanBox.appendChild(video);
//     await video.play();

//     const canvas = document.createElement("canvas");
//     const ctx = canvas.getContext("2d", { willReadFrequently: true });

//     scanning = true;
//     startScanBtn.classList.add("hidden");
//     stopScanBtn.classList.remove("hidden");
//     scanLoop(jsQR, video, canvas, ctx);
//   } catch (err) {
//     console.error(err);
//     stopScan();
//     showScanMessage(
//       "Could not open the camera. Allow camera access, make sure the page uses https, and try again.",
//       "error"
//     );
//   }
// };

// startScanBtn.addEventListener("click", startScan);
// stopScanBtn.addEventListener("click", stopScan);
// window.addEventListener("pagehide", stopScan);

// // ---------- Starting the page ----------
// const applyData = (data) => {
//   schoolId = data.schoolId;
//   school = data.school;
//   teacher = data.teacher;
//   myCheckins = data.checkins || [];

//   checkinSchoolId.value = schoolId;
//   if (school) {
//     schoolNameEl.textContent = school.schoolName;
//     applyBranding(school.settings, schoolLogo);
//   }

//   if (teacher && typeof teacher.photoURL === "string" && teacher.photoURL.startsWith("https://")) {
//     teacherPhoto.innerHTML = "";
//     const img = document.createElement("img");
//     img.src = teacher.photoURL;
//     img.alt = "";
//     teacherPhoto.appendChild(img);
//   }
// };

// const start = async () => {
//   let data = null;

//   try {
//     data = await loadFromServer();
//     if (data.redirect) {
//       window.location.href = data.redirect;
//       return;
//     }
//     writeCache(data);
//   } catch (err) {
//     console.error(err);
//     data = readCache();
//   }

//   if (!data) {
//     showCheckinMessage("Could not load your details. Check your connection and refresh the page.", "error");
//     return;
//   }

//   applyData(data);
//   loaded = true;
//   showLastCheckin();
//   render();
//   startLocation();

//   if (!teacher) {
//     showCheckinMessage("Your account could not be found. Please contact your principal.", "error");
//   }

//   await flushQueue();
//   showLastCheckin();
//   render();
// };

// window.addEventListener("online", async () => {
//   await flushQueue();
//   try {
//     myCheckins = await fetchMyCheckins();
//   } catch (err) {
//     console.error(err);
//   }
//   showLastCheckin();
//   render();
// });

// window.addEventListener("offline", render);
// setInterval(render, 1000);

// const updateClock = () => {
//   const text = clockWithSeconds(new Date());
//   if (phoneTimeEl.textContent !== text) phoneTimeEl.textContent = text;
// };
// updateClock();
// setInterval(updateClock, 250);

// onAuthStateChanged(auth, (user) => {
//   if (!user) {
//     window.location.href = "index.html";
//     return;
//   }
//   uid = user.uid;
//   start();
// });

// logoutBtn.addEventListener("click", async () => {
//   await signOut(auth);
//   window.location.href = "index.html";
// });

import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding, isClosedDate } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const teacherPhoto = byId("teacher-photo");
const teacherNameEl = byId("teacher-name");
const todayDateEl = byId("today-date");
const checkinMessage = byId("checkin-message");
const approvalNotice = byId("approval-notice");
const windowNotice = byId("window-notice");
const windowNoticeText = byId("window-notice-text");
const windowCountdown = byId("window-countdown");
const connectionStatus = byId("connection-status");
const locationStatus = byId("location-status");
const phoneTimeEl = byId("phone-time");
const offlineNotice = byId("offline-notice");
const checkinForm = byId("checkin-form");
const checkinSchoolId = byId("checkin-school-id");
const checkinBtn = byId("checkin-btn");
const scanBox = byId("qr-scan-box");
const startScanBtn = byId("start-scan-btn");
const stopScanBtn = byId("stop-scan-btn");
const scanMessage = byId("qr-scan-message");
const lastCheckinEl = byId("last-checkin");
const syncCountEl = byId("sync-count");

// ---------- Settings used when the principal has not saved any yet ----------
const DEFAULTS = {
  startTime: "08:00",
  graceMinutes: 10,
  windowOpen: "06:30",
  windowClose: "09:00",
  allowedDistance: 100
};

const PLACEHOLDER = '<span id="qr-scan-placeholder">The camera will show here</span>';

// ---------- What the page knows ----------
let uid = null;
let schoolId = null;
let school = null;     // schoolName, status, qrHash, settings
let teacher = null;    // name, status, photoURL
let myCheckins = [];   // this teacher's earlier check-ins: date and phoneTime
let position = null;
let locationError = "";
let qrVerified = false;
let loaded = false;
let busy = false;
let scanning = false;
let stream = null;
let lastScanAt = 0;

// ---------- Small helpers ----------
const pad = (n) => String(n).padStart(2, "0");

const dateString = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const todayString = () => dateString(new Date());

const clock = (date) =>
  date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const clockWithSeconds = (date) =>
  date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

const formatDistance = (metres) =>
  metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;

// A time like "08:30" on today's date
const timeOnDay = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};

const setting = (key) => {
  const saved = school && school.settings ? school.settings[key] : undefined;
  return saved ?? DEFAULTS[key];
};

const countdownText = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "timeout" })), ms)
    )
  ]);

const toHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

const sha256 = async (text) => {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(hash));
};

const showCheckinMessage = (text, type) => {
  checkinMessage.textContent = text;
  checkinMessage.className = `message ${type}`;
};

const showScanMessage = (text, type) => {
  scanMessage.textContent = text;
  scanMessage.className = `message ${type}`;
};

// ---------- Check-in window and lateness ----------
const windowState = () => {
  const now = new Date();
  const open = timeOnDay(setting("windowOpen"));
  const close = timeOnDay(setting("windowClose"));
  if (now < open) return { state: "early", target: open };
  if (now >= close) return { state: "closed", target: null };
  return { state: "open", target: close };
};

const isLate = (now) => {
  const limit = timeOnDay(setting("startTime")).getTime() + setting("graceMinutes") * 60000;
  return now.getTime() > limit;
};

// ---------- Location ----------
const distanceMetres = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

const hasSchoolLocation = () =>
  typeof setting("latitude") === "number" && typeof setting("longitude") === "number";

const distanceToSchool = () =>
  position && hasSchoolLocation()
    ? distanceMetres(position.lat, position.lng, setting("latitude"), setting("longitude"))
    : null;

const insideArea = () => {
  const d = distanceToSchool();
  return d !== null && d <= setting("allowedDistance");
};

const startLocation = () => {
  if (!hasSchoolLocation()) return;
  if (!("geolocation" in navigator)) {
    locationError = "Location is not available";
    return;
  }
  navigator.geolocation.watchPosition(
    (pos) => {
      position = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      locationError = "";
      render();
    },
    (err) => {
      locationError = err.code === 1 ? "Location is turned off for this page" : "Could not find your location";
      render();
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
  );
};

// ---------- Check-ins waiting to be sent (saved on this phone) ----------
const queueKey = () => `pendingCheckins_${uid}`;

const readQueue = () => {
  try {
    const list = JSON.parse(localStorage.getItem(queueKey()) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const writeQueue = (list) => {
  try {
    localStorage.setItem(queueKey(), JSON.stringify(list));
  } catch (err) {
    console.error(err);
  }
};

const checkinRef = (record) =>
  doc(db, "schools", schoolId, "checkins", `${uid}_${record.date}`);

const saveRecord = (record) =>
  setDoc(checkinRef(record), { ...record, serverTime: serverTimestamp() });

// Clock-out adds the time to today's check-in
const saveClockOut = (record) =>
  updateDoc(checkinRef(record), {
    clockOutPhoneTime: record.phoneTime,
    clockOutServerTime: serverTimestamp()
  });

const markClockedOut = (date, time) => {
  const found = myCheckins.find((c) => c.date === date);
  if (found) found.clockOutPhoneTime = time;
};

const flushQueue = async () => {
  if (!navigator.onLine || !schoolId) return;

  const list = readQueue();
  const remaining = [];
  let stopped = false;

  for (const record of list) {
    if (stopped) {
      remaining.push(record);
      continue;
    }
    try {
      if (record.type === "out") {
        await withTimeout(saveClockOut(record), 10000);
        markClockedOut(record.date, record.phoneTime);
      } else {
        await withTimeout(saveRecord(record), 10000);
        myCheckins.push({ date: record.date, phoneTime: record.phoneTime, clockOutPhoneTime: null });
      }
    } catch (err) {
      if (err.code === "permission-denied" || err.code === "not-found") {
        // Already saved, or not allowed. Sending it again would not help, so drop it.
        continue;
      }
      remaining.push(record);
      stopped = true;
    }
  }

  writeQueue(remaining);
};

// ---------- Loading from the database (with a copy kept on the phone) ----------
const cacheKey = () => `attendCache_${uid}`;

const pickSchool = (s) => ({
  schoolName: s.schoolName,
  status: s.status ?? "active",
  qrHash: s.qrHash ?? "",
  settings: s.settings ?? {}
});

const pickTeacher = (t) =>
  t ? { name: t.name, status: t.status, photoURL: t.photoURL || "" } : null;

const readCache = () => {
  try {
    return JSON.parse(localStorage.getItem(cacheKey()) || "null");
  } catch {
    return null;
  }
};

const writeCache = (data) => {
  try {
    localStorage.setItem(cacheKey(), JSON.stringify(data));
  } catch (err) {
    console.error(err);
  }
};

const fetchMyCheckins = async () => {
  const snap = await getDocs(
    query(collection(db, "schools", schoolId, "checkins"), where("teacherId", "==", uid))
  );
  return snap.docs.map((d) => ({
    date: d.data().date,
    phoneTime: d.data().phoneTime,
    clockOutPhoneTime: d.data().clockOutPhoneTime ?? null
  }));
};

const loadFromServer = async () => {
  const userSnap = await getDoc(doc(db, "users", uid));
  if (!userSnap.exists()) return { redirect: "login.html" };

  const { role, schoolId: sid } = userSnap.data();
  if (role === "superadmin") return { redirect: "admin.html" };
  if (role === "admin") return { redirect: "dashboard.html" };
  if (role !== "teacher") return { redirect: "login.html" };

  schoolId = sid;
  const [schoolSnap, teacherSnap, checkins] = await Promise.all([
    getDoc(doc(db, "schools", sid)),
    getDoc(doc(db, "schools", sid, "teachers", uid)),
    fetchMyCheckins()
  ]);

  return {
    schoolId: sid,
    school: schoolSnap.exists() ? pickSchool(schoolSnap.data()) : null,
    teacher: teacherSnap.exists() ? pickTeacher(teacherSnap.data()) : null,
    checkins: checkins
  };
};

// ---------- Why check-in or clock-out may not be possible right now ----------
const checkedInToday = () => {
  const today = todayString();
  return (
    myCheckins.some((c) => c.date === today) ||
    readQueue().some((c) => c.date === today && c.type !== "out")
  );
};

const clockedOutToday = () => {
  const today = todayString();
  return (
    myCheckins.some((c) => c.date === today && c.clockOutPhoneTime) ||
    readQueue().some((c) => c.date === today && c.type === "out")
  );
};

// What the big button does right now: "in", "out", "done" or "closed"
const currentAction = () => {
  if (isClosedDate(new Date())) return "closed";
  if (!checkedInToday()) return "in";
  if (!clockedOutToday()) return "out";
  return "done";
};

const blockReason = () => {
  if (!school) {
    return { label: "Cannot check in", message: "Your school could not be found. Please contact your principal." };
  }
  if (!teacher) {
    return { label: "Cannot check in", message: "Your account could not be found. Please contact your principal." };
  }
  if (teacher.status !== "active") {
    return { label: "Waiting for approval", message: "Your principal has not approved you yet." };
  }
  if (school.status === "suspended") {
    return { label: "School suspended", message: "Your school is suspended. Please contact your principal." };
  }

  const action = currentAction();
  if (action === "closed") {
    return { label: "School is closed today", message: "School is closed today. There is no check-in on this day." };
  }
  if (action === "done") {
    return { label: "You are clocked out", message: "You have already checked in and clocked out today." };
  }
  if (action === "in") {
    const w = windowState();
    if (w.state === "early") {
      return { label: "Check-in has not opened", message: "Check-in has not opened yet." };
    }
    if (w.state === "closed") {
      return { label: "Check-in is closed", message: "Check-in is closed for today." };
    }
  }
  return null;
};

// ---------- Drawing the page ----------
const showLastCheckin = () => {
  const all = [...myCheckins, ...readQueue().filter((c) => c.type !== "out")].filter(
    (c) => typeof c.phoneTime === "number"
  );
  if (all.length === 0) {
    lastCheckinEl.textContent = "No check-in yet";
    return;
  }
  const last = all.reduce((a, b) => (b.phoneTime > a.phoneTime ? b : a));
  const d = new Date(last.phoneTime);
  const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  lastCheckinEl.textContent = `${day}, ${clock(d)}`;
};

const refreshButton = () => {
  const clockingOut = currentAction() === "out";
  const verb = clockingOut ? "clock out" : "check in";
  const block = blockReason();
  let label = clockingOut ? "Clock out" : "Check me in";
  let disabled = false;

  if (block) {
    label = block.label;
    disabled = true;
  } else if (!qrVerified && !insideArea()) {
    disabled = true;
    if (!hasSchoolLocation()) label = `Scan the QR code to ${verb}`;
    else if (locationError) label = "Location is off: scan the QR code";
    else if (!position) label = "Finding your location...";
    else label = "Not in school area: scan the QR code";
  }

  const title = checkinForm.querySelector(".card-title");
  const sub = checkinForm.querySelector(".card-sub");
  if (title) title.textContent = clockingOut ? "Clock out" : "Check in";
  if (sub) {
    sub.textContent = clockingOut
      ? "Tap the button when you are leaving school."
      : "Tap the button when you are at school.";
  }

  checkinBtn.textContent = label;
  checkinBtn.disabled = disabled || busy;
};

const render = () => {
  if (!loaded) return;

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  if (teacher) teacherNameEl.textContent = `${greeting}, ${teacher.name}`;
  todayDateEl.textContent = now.toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });

  // Connection
  const online = navigator.onLine;
  connectionStatus.textContent = online ? "Online" : "Offline";
  connectionStatus.className = `status-value ${online ? "ok" : "bad"}`;
  offlineNotice.classList.toggle("hidden", online);

  // Location
  let text;
  let cls;
  if (!hasSchoolLocation()) {
    text = "School location not set";
    cls = "warn";
  } else if (locationError) {
    text = locationError;
    cls = "bad";
  } else if (!position) {
    text = "Finding your location...";
    cls = "warn";
  } else if (insideArea()) {
    text = "Inside the school area";
    cls = "ok";
  } else {
    text = `Not in the school area (${formatDistance(distanceToSchool())} away)`;
    cls = "bad";
  }
  locationStatus.textContent = text;
  locationStatus.className = `status-value ${cls}`;

  // Check-in window
  const w = windowState();
  if (isClosedDate(now)) {
    windowNotice.className = "window-notice closed";
    windowNoticeText.textContent = "School is closed today";
    windowCountdown.textContent = "";
  } else if (w.state === "open") {
    windowNotice.className = "window-notice open";
    windowNoticeText.textContent = `Check-in is open until ${clock(w.target)}`;
    windowCountdown.textContent = countdownText(w.target - now);
  } else if (w.state === "early") {
    windowNotice.className = "window-notice closed";
    windowNoticeText.textContent = `Check-in opens at ${clock(w.target)}`;
    windowCountdown.textContent = countdownText(w.target - now);
  } else {
    windowNotice.className = "window-notice closed";
    windowNoticeText.textContent = "Check-in is closed for today";
    windowCountdown.textContent = "";
  }

  approvalNotice.classList.toggle("hidden", !teacher || teacher.status === "active");
  syncCountEl.textContent = readQueue().length;
  refreshButton();
};

// ---------- Checking in ----------
const runCheckIn = async () => {
  const block = blockReason();
  if (block) {
    showCheckinMessage(block.message, "error");
    return;
  }

  const clockingOut = currentAction() === "out";
  const verb = clockingOut ? "clock out" : "check in";
  if (!qrVerified && !insideArea()) {
    showCheckinMessage(`You are outside the school area. Scan the school QR code to ${verb}.`, "error");
    return;
  }

  busy = true;
  refreshButton();

  // A check-in that is still waiting on this phone must be sent first
  if (clockingOut && readQueue().length > 0) await flushQueue();

  const now = new Date();
  const record = clockingOut
    ? { type: "out", date: todayString(), phoneTime: now.getTime() }
    : {
        teacherId: uid,
        date: dateString(now),
        phoneTime: now.getTime(),
        status: isLate(now) ? "late" : "on-time"
      };

  try {
    if (!navigator.onLine) {
      throw Object.assign(new Error("offline"), { code: "offline" });
    }

    if (clockingOut) {
      await withTimeout(saveClockOut(record), 10000);
      markClockedOut(record.date, record.phoneTime);
      showCheckinMessage("You are clocked out. See you tomorrow.", "success");
    } else {
      await withTimeout(saveRecord(record), 10000);
      myCheckins.push({ date: record.date, phoneTime: record.phoneTime, clockOutPhoneTime: null });
      showCheckinMessage(
        record.status === "late"
          ? "You are checked in, but you are marked late."
          : "You are checked in. Have a good day.",
        "success"
      );
    }
  } catch (err) {
    if (err.code === "permission-denied") {
      showCheckinMessage(
        `Could not ${verb}. Your principal may not have approved you, or your school is suspended.`,
        "error"
      );
    } else if (["offline", "timeout", "unavailable"].includes(err.code)) {
      writeQueue([...readQueue(), record]);
      showCheckinMessage(
        `You are offline. Your ${clockingOut ? "clock-out" : "check-in"} is saved and will be sent when you are back online.`,
        "info"
      );
    } else {
      console.error(err);
      showCheckinMessage("Something went wrong. Please try again.", "error");
    }
  }

  showLastCheckin();
};

const doCheckIn = async () => {
  if (busy) return;
  try {
    await runCheckIn();
  } finally {
    qrVerified = false;
    busy = false;
    render();
  }
};

checkinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (currentAction() === "out" && !window.confirm("Clock out for today?")) return;
  doCheckIn();
});

// ---------- QR scanning ----------
const stopScan = () => {
  scanning = false;
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  scanBox.innerHTML = PLACEHOLDER;
  startScanBtn.classList.remove("hidden");
  stopScanBtn.classList.add("hidden");
};

const handleScan = async (text) => {
  const parts = text.split("|");

  if (parts.length !== 3 || parts[0] !== "ATTEND") {
    showScanMessage("That is not a school attendance QR code. Please try again.", "error");
    return;
  }
  if (parts[1] !== schoolId) {
    showScanMessage("That QR code is not from your school. Please try again.", "error");
    return;
  }

  let hash = "";
  try {
    hash = await sha256(parts[2]);
  } catch {
    showScanMessage("QR scanning needs a secure (https) connection.", "error");
    return;
  }

  if (!school.qrHash || hash !== school.qrHash) {
    showScanMessage("This QR code is old. Ask your principal for the new one.", "error");
    return;
  }

  qrVerified = true;
  stopScan();
  showScanMessage("QR code accepted.", "success");
  await doCheckIn();
};

const scanLoop = (jsQR, video, canvas, ctx) => {
  const tick = async () => {
    if (!scanning) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && Date.now() - lastScanAt > 1500) {
      const scale = Math.min(1, 480 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });

      if (found && found.data) {
        lastScanAt = Date.now();
        await handleScan(found.data);
      }
    }

    if (scanning) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const startScan = async () => {
  scanMessage.classList.add("hidden");

  if (!teacher || teacher.status !== "active") {
    showScanMessage("Your principal has not approved you yet.", "error");
    return;
  }

  try {
    const module = await import("https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm");
    const jsQR = module.default;

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });

    const video = document.createElement("video");
    video.setAttribute("playsinline", "true");
    video.muted = true;
    video.srcObject = stream;
    scanBox.innerHTML = "";
    scanBox.appendChild(video);
    await video.play();

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    scanning = true;
    startScanBtn.classList.add("hidden");
    stopScanBtn.classList.remove("hidden");
    scanLoop(jsQR, video, canvas, ctx);
  } catch (err) {
    console.error(err);
    stopScan();
    showScanMessage(
      "Could not open the camera. Allow camera access, make sure the page uses https, and try again.",
      "error"
    );
  }
};

startScanBtn.addEventListener("click", startScan);
stopScanBtn.addEventListener("click", stopScan);
window.addEventListener("pagehide", stopScan);

// ---------- Starting the page ----------
const applyData = (data) => {
  schoolId = data.schoolId;
  school = data.school;
  teacher = data.teacher;
  myCheckins = data.checkins || [];

  checkinSchoolId.value = schoolId;
  if (school) {
    schoolNameEl.textContent = school.schoolName;
    applyBranding(school.settings, schoolLogo);
  }

  if (teacher && typeof teacher.photoURL === "string" && teacher.photoURL.startsWith("https://")) {
    teacherPhoto.innerHTML = "";
    const img = document.createElement("img");
    img.src = teacher.photoURL;
    img.alt = "";
    teacherPhoto.appendChild(img);
  }
};

const start = async () => {
  let data = null;

  try {
    data = await loadFromServer();
    if (data.redirect) {
      window.location.href = data.redirect;
      return;
    }
    writeCache(data);
  } catch (err) {
    console.error(err);
    data = readCache();
  }

  if (!data) {
    showCheckinMessage("Could not load your details. Check your connection and refresh the page.", "error");
    return;
  }

  applyData(data);
  loaded = true;
  showLastCheckin();
  render();
  startLocation();

  if (!teacher) {
    showCheckinMessage("Your account could not be found. Please contact your principal.", "error");
  }

  await flushQueue();
  showLastCheckin();
  render();
};

window.addEventListener("online", async () => {
  await flushQueue();
  try {
    myCheckins = await fetchMyCheckins();
  } catch (err) {
    console.error(err);
  }
  showLastCheckin();
  render();
});

window.addEventListener("offline", render);
setInterval(render, 1000);

// The phone time shows seconds and updates all the time, even before the page has loaded
const updateClock = () => {
  const text = clockWithSeconds(new Date());
  if (phoneTimeEl.textContent !== text) phoneTimeEl.textContent = text;
};
updateClock();
setInterval(updateClock, 250);

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }
  uid = user.uid;
  start();
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "login.html";
});