import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, getDocs, updateDoc, collection } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import "./branding.js";

const byId = (id) => document.getElementById(id);

const logoutBtn = byId("logout-btn");
const message = byId("reports-message");
const counts = {
  new: byId("count-new"),
  accepted: byId("count-accepted"),
  done: byId("count-done"),
  rejected: byId("count-rejected")
};
const filter = byId("status-filter");
const body = byId("reports-body");
const emptyText = byId("reports-empty");

const LABELS = { bug: "Not working", payment: "Billing", question: "Question", idea: "Idea", other: "Other" };

let reports = [];

const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const time = (r) => (r.createdAt && r.createdAt.toDate ? r.createdAt.toDate().getTime() : 0);

const STATUS = {
  new: { label: "Not yet done", badge: "invited" },
  accepted: { label: "Accepted", badge: "trial" },
  done: { label: "Done", badge: "active" },
  rejected: { label: "Rejected", badge: "overdue" }
};

const ACTIONS = [
  { next: "accepted", label: "Accept" },
  { next: "rejected", label: "Reject" },
  { next: "done", label: "Done" },
  { next: "new", label: "Not yet done" }
];

const render = () => {
  Object.keys(counts).forEach((k) => {
    counts[k].textContent = reports.filter((r) => (r.status || "new") === k).length;
  });

  const shown = reports.filter((r) => filter.value === "all" || (r.status || "new") === filter.value);

  body.innerHTML = shown.map((r) => {
    const current = STATUS[r.status] ? r.status : "new";
    const info = STATUS[current];
    const when = r.createdAt && r.createdAt.toDate
      ? r.createdAt.toDate().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
      : "-";
    const buttons = ACTIONS.filter((a) => a.next !== current).map((a) =>
      `<button type="button" class="btn ${a.next === "rejected" ? "btn-danger" : "btn-outline"} btn-small" data-id="${safe(r.id)}" data-next="${a.next}">${a.label}</button>`
    ).join("");
    return `
      <tr>
        <td>${when}</td>
        <td>${safe(r.schoolName)}</td>
        <td>${safe(r.principalName)}</td>
        <td>${safe(LABELS[r.category] || "Other")}</td>
        <td style="white-space: pre-wrap; min-width: 260px;">${safe(r.message)}</td>
        <td><span class="badge ${info.badge}">${info.label}</span></td>
        <td><div class="table-actions">${buttons}</div></td>
      </tr>`;
  }).join("");
  emptyText.classList.toggle("hidden", shown.length > 0);
};

const load = async () => {
  try {
    const snap = await getDocs(collection(db, "feedback"));
    reports = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    reports.sort((a, b) => time(b) - time(a));
    render();
  } catch (err) {
    console.error(err);
    message.textContent = "Could not load the reports. Please refresh the page.";
    message.classList.remove("hidden");
  }
};

body.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-id]");
  if (!btn || !STATUS[btn.dataset.next]) return;
  btn.disabled = true;
  try {
    await updateDoc(doc(db, "feedback", btn.dataset.id), { status: btn.dataset.next });
    const found = reports.find((r) => r.id === btn.dataset.id);
    if (found) found.status = btn.dataset.next;
    render();
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    message.textContent = "Could not update that report. Please try again.";
    message.classList.remove("hidden");
  }
});

filter.addEventListener("change", render);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if (!userSnap.exists() || userSnap.data().role !== "superadmin") {
      window.location.href = "index.html";
      return;
    }
    await load();
  } catch (err) {
    console.error(err);
    window.location.href = "index.html";
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});