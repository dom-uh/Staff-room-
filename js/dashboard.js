import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, collection, getDocs, query, where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ---------- Page elements ----------
const schoolNameEl = document.getElementById("school-name");
const logoutBtn = document.getElementById("logout-btn");
const dateLabel = document.getElementById("dashboard-date-label");
const notice = document.getElementById("dashboard-notice");
const countTotal = document.getElementById("count-total");
const countCheckedIn = document.getElementById("count-checked-in");
const countLate = document.getElementById("count-late");
const countNotIn = document.getElementById("count-not-in");
const searchInput = document.getElementById("search-input");
const dateFilter = document.getElementById("date-filter");
const todayBtn = document.getElementById("today-btn");
const teacherList = document.getElementById("teacher-list");
const teacherListEmpty = document.getElementById("teacher-list-empty");
const logBody = document.getElementById("checkin-log-body");
const logEmpty = document.getElementById("checkin-log-empty");

// ---------- Settings ----------
const SCORE_DAYS = 30;        // scores use the last 30 days
const MISMATCH_MINUTES = 5;   // phone and server clocks differ by more than this = flag

// ---------- Helpers ----------
const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const pad = (n) => String(n).padStart(2, "0");

const dateString = (d) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

const todayString = () => dateString(new Date());

const daysAgoString = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dateString(d);
};

const longDate = (str) =>
  new Date(str + "T00:00:00").toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });

const shortDate = (str) =>
  new Date(str + "T00:00:00").toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric"
  });

const formatTime = (date) => {
  if (!date) return "-";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
};

const phoneDate = (c) =>
  typeof c.phoneTime === "number" ? new Date(c.phoneTime) : null;

const serverDate = (c) =>
  c.serverTime && typeof c.serverTime.toDate === "function" ? c.serverTime.toDate() : null;

const hasMismatch = (c) => {
  const phone = phoneDate(c);
  const server = serverDate(c);
  if (!phone || !server) return false;
  return Math.abs(phone - server) > MISMATCH_MINUTES * 60 * 1000;
};

const matchesSearch = (teacher, term) => {
  if (!term) return true;
  const name = (teacher.name || "").toLowerCase();
  const subjects = (teacher.subjects || []).join(" ").toLowerCase();
  return name.includes(term) || subjects.includes(term);
};

// ---------- Data ----------
let schoolId = null;
let teachers = [];   // approved teachers only
let checkins = [];   // check-ins from the last 30 days
let selectedDate = todayString();

// ---------- Scores ----------
// A day on time = 1 point, a late day = 0.5, absent = 0.
// Score = points / school days in the last 30 days, as a percentage.
const calculateScores = () => {
  const schoolDays = new Set(checkins.map((c) => c.date)).size;
  const pointsByTeacher = {};

  checkins.forEach((c) => {
    const points = c.status === "late" ? 0.5 : 1;
    if (!pointsByTeacher[c.teacherId]) pointsByTeacher[c.teacherId] = {};
    const days = pointsByTeacher[c.teacherId];
    days[c.date] = Math.max(days[c.date] || 0, points);
  });

  const scores = {};
  teachers.forEach((t) => {
    const days = pointsByTeacher[t.id] || {};
    const total = Object.values(days).reduce((sum, p) => sum + p, 0);
    scores[t.id] = schoolDays === 0 ? 0 : Math.min(100, Math.round((total / schoolDays) * 100));
  });
  return scores;
};

// ---------- Drawing the page ----------
const render = () => {
  const term = searchInput.value.trim().toLowerCase();
  const isToday = selectedDate === todayString();

  dateLabel.textContent = "Showing " + longDate(selectedDate);

  // Check-ins for the chosen day, one per teacher
  const dayCheckins = checkins.filter((c) => c.date === selectedDate);
  const byTeacher = {};
  dayCheckins.forEach((c) => { byTeacher[c.teacherId] = c; });

  // Summary counts
  const checkedIn = teachers.filter((t) => byTeacher[t.id]).length;
  const late = teachers.filter((t) => byTeacher[t.id] && byTeacher[t.id].status === "late").length;
  countTotal.textContent = teachers.length;
  countCheckedIn.textContent = checkedIn;
  countLate.textContent = late;
  countNotIn.textContent = teachers.length - checkedIn;

  // Ranking list
  const scores = calculateScores();
  const ranked = teachers
    .filter((t) => matchesSearch(t, term))
    .map((t) => ({ ...t, score: scores[t.id] }))
    .sort((a, b) => b.score - a.score || (a.name || "").localeCompare(b.name || ""));

  teacherList.innerHTML = "";
  teacherListEmpty.classList.toggle("hidden", ranked.length > 0);

  ranked.forEach((t, index) => {
    const c = byTeacher[t.id];
    let statusText;
    if (c) statusText = "Checked in " + formatTime(phoneDate(c) || serverDate(c));
    else statusText = isToday ? "Not yet in" : "No check-in";

    const flag = c && hasMismatch(c) ? '<span class="flag">Time mismatch</span>' : "";

    let badgeClass = "poor";
    let badgeText = "Poor";
    let fillClass = "poor";
    if (t.score >= 80) { badgeClass = "good"; badgeText = "Good"; fillClass = ""; }
    else if (t.score >= 60) { badgeClass = "fair"; badgeText = "Fair"; fillClass = "fair"; }

    const photo = t.photoURL ? `<img src="${safe(t.photoURL)}" alt="">` : "";

    const li = document.createElement("li");
    li.className = "teacher-row";
    li.innerHTML = `
      <span class="rank">${index + 1}</span>
      <div class="photo-circle">${photo}</div>
      <div class="teacher-info">
        <div class="teacher-name">${safe(t.name)}</div>
        <div class="teacher-meta">${safe((t.subjects || []).join(", "))}</div>
        <div class="teacher-meta">${statusText} ${flag}</div>
      </div>
      <div class="teacher-score">
        <div class="score-bar"><div class="score-fill ${fillClass}" style="width: ${t.score}%;"></div></div>
        <span class="score-percent">${t.score}%</span>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>`;
    teacherList.appendChild(li);
  });

  // Check-in log
  const teacherById = {};
  teachers.forEach((t) => { teacherById[t.id] = t; });

  const rows = [];

  dayCheckins
    .slice()
    .sort((a, b) => (phoneDate(a) || 0) - (phoneDate(b) || 0))
    .forEach((c) => {
      const teacher = teacherById[c.teacherId];
      if (!teacher || !matchesSearch(teacher, term)) return;
      const isLate = c.status === "late";
      rows.push(`
        <tr>
          <td>${safe(teacher.name)}</td>
          <td>${shortDate(c.date)}</td>
          <td>${formatTime(phoneDate(c))}</td>
          <td>${formatTime(serverDate(c))}</td>
          <td><span class="badge ${isLate ? "late" : "good"}">${isLate ? "Late" : "On time"}</span></td>
          <td>${hasMismatch(c) ? '<span class="flag">Time mismatch</span>' : "-"}</td>
        </tr>`);
    });

  // For past days that had check-ins, list the teachers who never checked in as absent
  if (!isToday && dayCheckins.length > 0) {
    teachers.forEach((t) => {
      if (byTeacher[t.id] || !matchesSearch(t, term)) return;
      rows.push(`
        <tr>
          <td>${safe(t.name)}</td>
          <td>${shortDate(selectedDate)}</td>
          <td>-</td>
          <td>-</td>
          <td><span class="badge absent">Absent</span></td>
          <td>-</td>
        </tr>`);
    });
  }

  logBody.innerHTML = rows.join("");
  logEmpty.classList.toggle("hidden", rows.length > 0);
};

// ---------- Loading from Firestore ----------
const loadData = async () => {
  try {
    const teacherSnap = await getDocs(collection(db, "schools", schoolId, "teachers"));
    teachers = [];
    teacherSnap.forEach((d) => {
      const t = { id: d.id, ...d.data() };
      if (t.status === "active") teachers.push(t);
    });

    const checkinSnap = await getDocs(
      query(
        collection(db, "schools", schoolId, "checkins"),
        where("date", ">=", daysAgoString(SCORE_DAYS - 1))
      )
    );
    checkins = [];
    checkinSnap.forEach((d) => checkins.push({ id: d.id, ...d.data() }));

    render();
  } catch (err) {
    console.error(err);
    notice.textContent = "Could not load the dashboard. Please refresh the page.";
    notice.classList.remove("hidden");
  }
};

// ---------- Sign-in and school ----------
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

    const userData = userSnap.data();

    if (userData.role !== "admin") {
      window.location.href = "checkin.html";
      return;
    }

    schoolId = userData.schoolId;

    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (schoolSnap.exists()) {
      const school = schoolSnap.data();
      schoolNameEl.textContent = school.schoolName;

      // Shows the red notice if the school is marked suspended or overdue
      const status = (school.status || "").toLowerCase();
      if (status === "suspended" || status === "overdue") {
        notice.textContent = status === "suspended"
          ? "Your school is suspended. Please go to Billing."
          : "Your subscription is overdue. Please go to Billing to pay.";
        notice.classList.remove("hidden");
      }
    }

    dateFilter.min = daysAgoString(SCORE_DAYS - 1);
    dateFilter.max = todayString();
    dateFilter.value = selectedDate;

    loadData();
  } catch (err) {
    console.error(err);
  }
});

// ---------- Search, date and buttons ----------
searchInput.addEventListener("input", render);

dateFilter.addEventListener("change", () => {
  selectedDate = dateFilter.value || todayString();
  render();
});

todayBtn.addEventListener("click", () => {
  selectedDate = todayString();
  dateFilter.value = selectedDate;
  render();
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});