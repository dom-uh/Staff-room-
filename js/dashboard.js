import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, collection, getDocs, query, where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding, isClosedDate, isSafePhoto } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const dateLabel = byId("dashboard-date-label");
const notice = byId("dashboard-notice");
const countTotal = byId("count-total");
const countCheckedIn = byId("count-checked-in");
const countLate = byId("count-late");
const countNotIn = byId("count-not-in");
const searchInput = byId("search-input");
const dateFilter = byId("date-filter");
const todayBtn = byId("today-btn");
const teacherList = byId("teacher-list");
const teacherListEmpty = byId("teacher-list-empty");
const logBody = byId("checkin-log-body");
const logEmpty = byId("checkin-log-empty");

// ---------- Settings ----------
const SCORE_DAYS = 30;        // scores and the loaded records cover the last 30 days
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

const closedOn = (dayString) => isClosedDate(new Date(dayString + "T00:00:00"));

const toServerDate = (value) =>
  value && typeof value.toDate === "function" ? value.toDate() : null;

const phoneDate = (c) =>
  typeof c.phoneTime === "number" ? new Date(c.phoneTime) : null;

const serverDate = (c) => toServerDate(c.serverTime);

const clockOutPhoneDate = (c) =>
  typeof c.clockOutPhoneTime === "number" ? new Date(c.clockOutPhoneTime) : null;

const clockOutServerDate = (c) => toServerDate(c.clockOutServerTime);

const differs = (phone, server) =>
  Boolean(phone && server && Math.abs(phone - server) > MISMATCH_MINUTES * 60 * 1000);

// A flag shows if the phone clock was wrong at check-in or at clock-out
const hasMismatch = (c) =>
  differs(phoneDate(c), serverDate(c)) || differs(clockOutPhoneDate(c), clockOutServerDate(c));

const matchesSearch = (teacher, term) => {
  if (!term) return true;
  const name = (teacher.name || "").toLowerCase();
  const subjects = (teacher.subjects || []).join(" ").toLowerCase();
  return name.includes(term) || subjects.includes(term);
};

// ---------- Data ----------
let schoolId = null;
let settings = {};
let teachers = [];       // approved teachers only
let checkins = [];       // check-in records, with clock-out times
let loadedFrom = daysAgoString(SCORE_DAYS - 1);
const loadedDays = new Set();   // older days fetched when you pick them
let selectedDate = todayString();   // an empty text means all loaded records

// Ratings and late points come from the Settings page
const goodLevel = () => (typeof settings.goodLevel === "number" ? settings.goodLevel : 80);
const fairLevel = () => (typeof settings.fairLevel === "number" ? settings.fairLevel : 50);
const latePoints = () => (typeof settings.latePoints === "number" ? settings.latePoints : 50) / 100;

// The table header gets a Clock out column without any change to dashboard.html
const ensureClockOutColumn = () => {
  const headRow = logBody.closest("table")?.querySelector("thead tr");
  if (!headRow || headRow.dataset.clockout) return;
  const th = document.createElement("th");
  th.textContent = "Clock out";
  headRow.appendChild(th);
  headRow.dataset.clockout = "1";
};

// ---------- Scores ----------
// On time = 1 point, late = the late points from Settings, absent = 0.
// Score = points / school days in the last 30 days, as a percentage.
const calculateScores = () => {
  const from = daysAgoString(SCORE_DAYS - 1);
  const recent = checkins.filter((c) => c.date >= from);
  const schoolDays = new Set(recent.map((c) => c.date)).size;
  const pointsByTeacher = {};

  recent.forEach((c) => {
    const points = c.status === "late" ? latePoints() : 1;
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

// ---------- Rows of the check-in log ----------
const logRow = (name, c) => {
  const isLate = c.status === "late";
  return `
    <tr>
      <td>${safe(name)}</td>
      <td>${shortDate(c.date)}</td>
      <td>${formatTime(phoneDate(c))}</td>
      <td>${formatTime(serverDate(c))}</td>
      <td><span class="badge ${isLate ? "late" : "good"}">${isLate ? "Late" : "On time"}</span></td>
      <td>${hasMismatch(c) ? '<span class="flag">Time mismatch</span>' : "-"}</td>
      <td>${formatTime(clockOutPhoneDate(c))}</td>
    </tr>`;
};

const absentRow = (name, day) => `
    <tr>
      <td>${safe(name)}</td>
      <td>${shortDate(day)}</td>
      <td>-</td>
      <td>-</td>
      <td><span class="badge absent">Absent</span></td>
      <td>-</td>
      <td>-</td>
    </tr>`;

// ---------- Drawing the page ----------
const render = () => {
  const term = searchInput.value.trim().toLowerCase();
  const viewDate = selectedDate || todayString();
  const isToday = viewDate === todayString();
  const closed = closedOn(viewDate);
  const showAll = selectedDate === "" || term !== "";

  dateLabel.textContent = showAll
    ? "Showing all records from the last " + SCORE_DAYS + " days (pick a date to see an older day)"
    : "Showing " + longDate(viewDate) + (closed ? " (school closed)" : "");

  // Check-ins for the chosen day, one per teacher
  const dayCheckins = checkins.filter((c) => c.date === viewDate);
  const byTeacher = {};
  dayCheckins.forEach((c) => { byTeacher[c.teacherId] = c; });

  // Summary counts
  const checkedIn = teachers.filter((t) => byTeacher[t.id]).length;
  const late = teachers.filter((t) => byTeacher[t.id] && byTeacher[t.id].status === "late").length;
  countTotal.textContent = teachers.length;
  countCheckedIn.textContent = checkedIn;
  countLate.textContent = late;
  countNotIn.textContent = closed ? 0 : teachers.length - checkedIn;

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
    if (c) {
      statusText = "Checked in " + formatTime(phoneDate(c) || serverDate(c));
      const out = clockOutPhoneDate(c);
      if (out) statusText += ", out " + formatTime(out);
    } else if (closed) {
      statusText = "School closed";
    } else {
      statusText = isToday ? "Not yet in" : "No check-in";
    }

    const flag = c && hasMismatch(c) ? '<span class="flag">Time mismatch</span>' : "";

    let badgeClass = "poor";
    let badgeText = "Poor";
    let fillClass = "poor";
    if (t.score >= goodLevel()) { badgeClass = "good"; badgeText = "Good"; fillClass = ""; }
    else if (t.score >= fairLevel()) { badgeClass = "fair"; badgeText = "Fair"; fillClass = "fair"; }

    const photo = isSafePhoto(t.photoURL) ? `<img src="${safe(t.photoURL)}" alt="">` : "";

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

  if (showAll) {
    // Every loaded record, newest day first
    checkins
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || (phoneDate(b) || 0) - (phoneDate(a) || 0))
      .forEach((c) => {
        const teacher = teacherById[c.teacherId];
        if (!teacher || !matchesSearch(teacher, term)) return;
        rows.push(logRow(teacher.name, c));
      });
  } else {
    dayCheckins
      .slice()
      .sort((a, b) => (phoneDate(a) || 0) - (phoneDate(b) || 0))
      .forEach((c) => {
        const teacher = teacherById[c.teacherId];
        if (!teacher) return;
        rows.push(logRow(teacher.name, c));
      });

    // For past school days with check-ins, teachers who never checked in are Absent
    if (!isToday && !closed && dayCheckins.length > 0) {
      teachers.forEach((t) => {
        if (!byTeacher[t.id]) rows.push(absentRow(t.name, viewDate));
      });
    }
  }

  logBody.innerHTML = rows.join("");
  logEmpty.textContent = showAll
    ? "No records found."
    : closed
      ? "School is closed on this day."
      : "No check-ins for this date.";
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

    loadedFrom = daysAgoString(SCORE_DAYS - 1);
    const checkinSnap = await getDocs(
      query(collection(db, "schools", schoolId, "checkins"), where("date", ">=", loadedFrom))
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

// An older day is fetched only when you pick it, so the page stays quick
const loadDay = async (day) => {
  if (!day || day >= loadedFrom || loadedDays.has(day)) return;
  try {
    const snap = await getDocs(
      query(collection(db, "schools", schoolId, "checkins"), where("date", "==", day))
    );
    snap.forEach((d) => {
      if (!checkins.some((c) => c.id === d.id)) checkins.push({ id: d.id, ...d.data() });
    });
    loadedDays.add(day);
  } catch (err) {
    console.error(err);
  }
};

// ---------- Free trial notice ----------
const TRIAL_DAYS = 14;          // keep the same number as in billing.js
const TRIAL_WARNING_DAYS = 7;   // the notice shows when this many days are left

const showTrialNotice = (school) => {
  const created = toServerDate(school.createdAt);
  const trialEnd =
    toServerDate(school.trialEnds) ||
    (created ? new Date(created.getTime() + TRIAL_DAYS * 86400000) : null);
  const paidUntil = toServerDate(school.paidUntil);
  const now = new Date();

  if (!trialEnd || school.status === "active" || (paidUntil && now < paidUntil)) return;

  const daysLeft = Math.ceil((trialEnd - now) / 86400000);
  if (daysLeft > TRIAL_WARNING_DAYS) return;

  if (daysLeft > 0) {
    notice.className = "message info";
    notice.textContent =
      `Your free trial ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}, on ${longDate(dateString(trialEnd))}. Please go to Billing to pay.`;
  } else {
    notice.className = "message error";
    notice.textContent = "Your free trial has ended. Please go to Billing to pay.";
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

    if (userData.role === "teacher") {
      window.location.href = "checkin.html";
      return;
    }
    if (userData.role === "superadmin") {
      window.location.href = "admin.html";
      return;
    }
    if (userData.role !== "admin") {
      window.location.href = "index.html";
      return;
    }

    schoolId = userData.schoolId;

    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (schoolSnap.exists()) {
      const school = schoolSnap.data();
      schoolNameEl.textContent = school.schoolName;
      settings = school.settings || {};
      applyBranding(settings, schoolLogo);

      // Shows the red notice if the school is marked suspended or overdue
      const status = (school.status || "").toLowerCase();
      if (status === "suspended" || status === "overdue") {
        notice.textContent = status === "suspended"
          ? "Your school is suspended. Please go to Billing."
          : "Your subscription is overdue. Please go to Billing to pay.";
        notice.classList.remove("hidden");
      } else {
        showTrialNotice(school);
      }
    }

    dateFilter.max = todayString();
    dateFilter.value = selectedDate;

    loadData();
  } catch (err) {
    console.error(err);
  }
});

// ---------- Search, date and buttons ----------
searchInput.addEventListener("input", render);

// Clearing the date shows all loaded records
dateFilter.addEventListener("change", async () => {
  selectedDate = dateFilter.value;
  await loadDay(selectedDate);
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

ensureClockOutColumn();