import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, getDocs, addDoc, collection, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding } from "./branding.js";

const byId = (id) => document.getElementById(id);

const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const box = byId("feedback-message-box");
const form = byId("feedback-form");
const category = byId("feedback-category");
const messageInput = byId("feedback-message");
const counter = byId("feedback-count");
const sendBtn = byId("feedback-send-btn");
const list = byId("feedback-list");
const emptyText = byId("feedback-empty");

const LABELS = { bug: "Not working", payment: "Billing", question: "Question", idea: "Idea", other: "Other" };

let uid = null;
let schoolId = null;
let school = null;
let timer = null;

const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const showBox = (text, isError = false) => {
  box.textContent = text;
  box.classList.toggle("error", isError);
  box.classList.toggle("success", !isError);
  box.classList.remove("hidden");
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.add("hidden"), 6000);
};

const loadReports = async () => {
  try {
    const snap = await getDocs(query(collection(db, "feedback"), where("authorUid", "==", uid)));
    const items = snap.docs.map((d) => d.data());
    const time = (r) => (r.createdAt && r.createdAt.toDate ? r.createdAt.toDate().getTime() : Date.now());
    items.sort((a, b) => time(b) - time(a));

    list.innerHTML = items.map((r) => {
      const when = new Date(time(r)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      const resolved = r.status === "resolved";
      return `
        <li class="pending-row">
          <div class="teacher-info">
            <div class="teacher-name">${safe(LABELS[r.category] || "Other")} <span class="teacher-meta">${when}</span></div>
            <div class="teacher-meta" style="white-space: pre-wrap;">${safe(r.message)}</div>
          </div>
          <span class="badge ${resolved ? "active" : "invited"}">${resolved ? "Resolved" : "Sent"}</span>
        </li>`;
    }).join("");
    emptyText.classList.toggle("hidden", items.length > 0);
  } catch (err) {
    console.error(err);
  }
};

messageInput.addEventListener("input", () => {
  counter.textContent = messageInput.value.length;
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = messageInput.value.trim();

  if (message.length < 10) {
    showBox("Please write a little more so we can understand the problem.", true);
    return;
  }

  sendBtn.disabled = true;
  try {
    await addDoc(collection(db, "feedback"), {
      authorUid: uid,
      schoolId: schoolId,
      schoolName: school.schoolName,
      principalName: school.principalName,
      category: category.value,
      message: message,
      status: "new",
      createdAt: serverTimestamp()
    });
    messageInput.value = "";
    counter.textContent = "0";
    showBox("Your report was sent. Thank you.");
    await loadReports();
  } catch (err) {
    console.error(err);
    showBox("Could not send your report. Please try again.", true);
  } finally {
    sendBtn.disabled = false;
  }
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if (!userSnap.exists()) {
      window.location.href = "index.html";
      return;
    }
    const { role, schoolId: sid } = userSnap.data();
    if (role === "teacher") { window.location.href = "checkin.html"; return; }
    if (role === "superadmin") { window.location.href = "reports.html"; return; }
    if (role !== "admin") { window.location.href = "index.html"; return; }

    uid = user.uid;
    schoolId = sid;
    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (!schoolSnap.exists()) return;
    school = schoolSnap.data();
    schoolNameEl.textContent = school.schoolName;
    applyBranding(school.settings, schoolLogo);
    await loadReports();
  } catch (err) {
    console.error(err);
    showBox("Could not load this page. Please refresh.", true);
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});