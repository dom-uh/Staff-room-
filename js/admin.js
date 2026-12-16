import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, collection, getDocs, updateDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ---------- Page elements ----------
const logoutBtn = document.getElementById("logout-btn");
const message = document.getElementById("admin-message");
const countSchools = document.getElementById("count-schools");
const countActive = document.getElementById("count-active");
const countOverdue = document.getElementById("count-overdue");
const countSuspended = document.getElementById("count-suspended");
const searchInput = document.getElementById("school-search");
const statusFilter = document.getElementById("status-filter");
const planFilter = document.getElementById("plan-filter");
const tableBody = document.getElementById("schools-table-body");
const emptyText = document.getElementById("schools-empty");
const confirmBox = document.getElementById("suspend-confirm-box");
const confirmName = document.getElementById("suspend-school-name");
const confirmBtn = document.getElementById("confirm-suspend-btn");
const cancelBtn = document.getElementById("cancel-suspend-btn");

// ---------- Data ----------
let schools = [];
let schoolToSuspend = null;

// ---------- Helpers ----------
const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const showMessage = (text, isError = false) => {
  message.textContent = text;
  message.classList.toggle("error", isError);
  message.classList.toggle("success", !isError);
  message.classList.remove("hidden");
  setTimeout(() => message.classList.add("hidden"), 4000);
};

const cap = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : "");

// A school with no status yet counts as active
const statusOf = (school) => school.status || "active";

// ---------- Drawing the page ----------
const render = () => {
  const term = searchInput.value.trim().toLowerCase();
  const status = statusFilter.value;
  const plan = planFilter.value;

  // Counts use all schools, not just the filtered ones
  countSchools.textContent = schools.length;
  countActive.textContent = schools.filter((s) => statusOf(s) === "active").length;
  countOverdue.textContent = schools.filter((s) => statusOf(s) === "overdue").length;
  countSuspended.textContent = schools.filter((s) => statusOf(s) === "suspended").length;

  const shown = schools.filter((s) => {
    const matchesTerm =
      !term ||
      (s.schoolName || "").toLowerCase().includes(term) ||
      (s.schoolCode || "").toLowerCase().includes(term);
    const matchesStatus = status === "all" || statusOf(s) === status;
    const matchesPlan = plan === "all" || s.plan === plan;
    return matchesTerm && matchesStatus && matchesPlan;
  });

  tableBody.innerHTML = "";
  emptyText.classList.toggle("hidden", shown.length > 0);

  shown.forEach((s) => {
    const st = statusOf(s);
    const isSuspended = st === "suspended";
    const payment = st === "trial" ? "Free month" : st === "overdue" ? "Overdue" : "Paid";
    const payClass = st === "trial" ? "trial" : st === "overdue" ? "overdue" : "active";

    const tr = document.createElement("tr");
    tr.dataset.id = s.id;
    tr.innerHTML = `
      <td>${safe(s.schoolName)}</td>
      <td>${safe(s.schoolCode)}</td>
      <td>${safe(cap(s.plan))}</td>
      <td>${s.teacherCount ?? 0}</td>
      <td><span class="badge ${payClass}">${payment}</span></td>
      <td><span class="badge ${st}">${safe(st === "trial" ? "Free month" : cap(st))}</span></td>
      <td>
        <div class="table-actions">
          <button type="button" class="btn btn-outline btn-small" data-action="activate" data-id="${s.id}" ${isSuspended ? "" : "disabled"}>Activate</button>
          <button type="button" class="btn btn-danger btn-small" data-action="suspend" data-id="${s.id}" ${isSuspended ? "disabled" : ""}>Suspend</button>
        </div>
      </td>`;
    tableBody.appendChild(tr);
  });
};

// ---------- Loading from Firestore ----------
const loadSchools = async () => {
  try {
    const snap = await getDocs(collection(db, "schools"));
    schools = [];
    snap.forEach((d) => schools.push({ id: d.id, ...d.data() }));

    // Count each school's teachers
    await Promise.all(
      schools.map(async (s) => {
        const teacherSnap = await getDocs(collection(db, "schools", s.id, "teachers"));
        s.teacherCount = teacherSnap.size;
      })
    );

    render();
  } catch (err) {
    console.error(err);
    showMessage("Could not load the schools. Please refresh the page.", true);
  }
};

// ---------- Activate and suspend ----------
const setStatus = async (id, status) => {
  try {
    await updateDoc(doc(db, "schools", id), { status: status });
    const school = schools.find((s) => s.id === id);
    school.status = status;
    render();
    showMessage(school.schoolName + (status === "suspended" ? " has been suspended." : " has been activated."));
  } catch (err) {
    console.error(err);
    showMessage("Something went wrong. Please try again.", true);
  }
};

// One listener handles every Activate and Suspend button
tableBody.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn || btn.disabled) return;

  const id = btn.dataset.id;

  if (btn.dataset.action === "activate") {
    setStatus(id, "active");
  } else if (btn.dataset.action === "suspend") {
    const school = schools.find((s) => s.id === id);
    schoolToSuspend = id;
    confirmName.textContent = school.schoolName;
    confirmBox.classList.remove("hidden");
  }
});

confirmBtn.addEventListener("click", async () => {
  if (!schoolToSuspend) return;
  confirmBtn.disabled = true;
  await setStatus(schoolToSuspend, "suspended");
  confirmBtn.disabled = false;
  schoolToSuspend = null;
  confirmBox.classList.add("hidden");
});

cancelBtn.addEventListener("click", () => {
  schoolToSuspend = null;
  confirmBox.classList.add("hidden");
});

// ---------- Search and filters ----------
searchInput.addEventListener("input", render);
statusFilter.addEventListener("change", render);
planFilter.addEventListener("change", render);

// ---------- Only the super admin may open this page ----------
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

    loadSchools();
  } catch (err) {
    console.error(err);
    window.location.href = "index.html";
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});