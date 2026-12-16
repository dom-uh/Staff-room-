import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, getDocs, updateDoc, addDoc, collection, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Put your Flutterwave PUBLIC key here (it starts with FLWPUBK) ----------
// This key is safe to show in the browser. Never put your secret key in this file.
const FLUTTERWAVE_PUBLIC_KEY = "PASTE_YOUR_FLUTTERWAVE_PUBLIC_KEY_HERE";

const TRIAL_DAYS = 30;

const PLANS = {
  small: { name: "Small", price: 8000, limit: 10 },
  standard: { name: "Standard", price: 15000, limit: 30 },
  large: { name: "Large", price: 25000, limit: 60 }
};

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const message = byId("billing-message");
const notice = byId("billing-notice");
const statusBadge = byId("billing-status");
const planNameEl = byId("current-plan-name");
const planPriceEl = byId("current-plan-price");
const nextPaymentEl = byId("next-payment-date");
const teachersUsedEl = byId("teachers-used");
const teachersBar = byId("teachers-used-bar");
const limitWarning = byId("limit-warning");
const payForm = byId("pay-form");
const schoolIdInput = byId("billing-school-id");
const payBtn = byId("pay-now-btn");
const historyBody = byId("payment-history-body");
const historyEmpty = byId("payment-history-empty");

const planButtons = {
  small: byId("choose-small-btn"),
  standard: byId("choose-standard-btn"),
  large: byId("choose-large-btn")
};
const planCards = {
  small: byId("plan-small"),
  standard: byId("plan-standard"),
  large: byId("plan-large")
};

// ---------- What the page knows ----------
let schoolId = null;
let school = null;
let teachersUsed = null;
let payments = [];
let messageTimer = null;

// ---------- Helpers ----------
const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const money = (n) => "\u20A6" + Number(n).toLocaleString("en-NG");

const toDate = (value) =>
  value && typeof value.toDate === "function" ? value.toDate() : null;

const longDate = (d) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "-";

const shortDate = (d) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "-";

const showMessage = (text, isError = false) => {
  message.textContent = text;
  message.classList.toggle("error", isError);
  message.classList.toggle("success", !isError);
  message.classList.remove("hidden");
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => message.classList.add("hidden"), 8000);
};

const planKey = () => {
  const key = String(school.plan || "").toLowerCase();
  return PLANS[key] ? key : null;
};

// ---------- Dates and status ----------
const createdDate = () => toDate(school.createdAt);

const trialEnds = () => {
  const saved = toDate(school.trialEnds);
  if (saved) return saved;
  const created = createdDate();
  if (!created) return null;
  const end = new Date(created.getTime());
  end.setDate(end.getDate() + TRIAL_DAYS);
  return end;
};

const paidUntil = () => toDate(school.paidUntil);

// If you have not set a status for the school, it is worked out from the dates
const effectiveStatus = () => {
  if (["suspended", "overdue", "trial", "active"].includes(school.status)) {
    return school.status;
  }
  const now = new Date();
  const trial = trialEnds();
  const paid = paidUntil();
  if (trial && now < trial) return "trial";
  if (paid && now < paid) return "active";
  return "overdue";
};

const STATUS_LABELS = {
  trial: "Free month",
  active: "Active",
  overdue: "Overdue",
  suspended: "Suspended"
};

// ---------- Drawing the page ----------
const renderPlan = () => {
  const status = effectiveStatus();
  const key = planKey();
  const plan = key ? PLANS[key] : null;

  statusBadge.className = `badge ${status}`;
  statusBadge.textContent = STATUS_LABELS[status];

  planNameEl.textContent = plan ? plan.name : "-";
  planPriceEl.textContent = plan ? `${money(plan.price)} per month` : "-";

  const due = status === "trial" ? trialEnds() : paidUntil() || trialEnds();
  nextPaymentEl.textContent = longDate(due);

  // Notice at the top
  let noticeText = "";
  if (status === "overdue") {
    noticeText = "Your payment is overdue. Please pay now to keep your school active.";
  } else if (status === "suspended") {
    noticeText = "Your school is suspended. Please pay or contact support to switch it back on.";
  } else if (status === "trial" && due) {
    const daysLeft = Math.ceil((due.getTime() - Date.now()) / 86400000);
    if (daysLeft <= 7) {
      noticeText = `Your free month ends on ${longDate(due)}. Pay before then to keep your school active.`;
    }
  }
  notice.textContent = noticeText;
  notice.classList.toggle("hidden", noticeText === "");

  // Teacher limit
  if (teachersUsed === null || !plan) {
    teachersUsedEl.textContent = teachersUsed === null ? "-" : String(teachersUsed);
    teachersBar.style.width = "0%";
    limitWarning.classList.add("hidden");
  } else {
    const percent = Math.min(100, Math.round((teachersUsed / plan.limit) * 100));
    teachersUsedEl.textContent = `${teachersUsed} of ${plan.limit}`;
    teachersBar.style.width = `${percent}%`;
    teachersBar.className = "score-fill" + (percent >= 100 ? " poor" : percent >= 80 ? " fair" : "");

    if (teachersUsed > plan.limit) {
      limitWarning.textContent = "You are over your teacher limit. Choose a bigger plan below.";
      limitWarning.classList.remove("hidden");
    } else if (percent >= 80) {
      limitWarning.textContent = "You are close to your teacher limit. Choose a bigger plan below if you need more room.";
      limitWarning.classList.remove("hidden");
    } else {
      limitWarning.classList.add("hidden");
    }
  }

  // Plan cards and buttons
  const requested = String(school.requestedPlan || "").toLowerCase();
  Object.keys(PLANS).forEach((k) => {
    planCards[k].classList.toggle("current", k === key);
    const btn = planButtons[k];
    if (k === key) {
      btn.textContent = "Your current plan";
      btn.disabled = true;
    } else if (k === requested) {
      btn.textContent = "Requested";
      btn.disabled = true;
    } else {
      btn.textContent = `Choose ${PLANS[k].name}`;
      btn.disabled = false;
    }
  });
};

const PAYMENT_BADGES = {
  paid: { cls: "active", text: "Paid" },
  pending: { cls: "invited", text: "Confirming" },
  failed: { cls: "overdue", text: "Failed" }
};

const renderHistory = () => {
  const rows = payments
    .slice()
    .sort((a, b) => (toDate(b.createdAt) || new Date()) - (toDate(a.createdAt) || new Date()))
    .map((p) => {
      const badge = PAYMENT_BADGES[p.status] || PAYMENT_BADGES.pending;
      const plan = PLANS[p.plan] ? PLANS[p.plan].name : "-";
      return `
        <tr>
          <td>${shortDate(toDate(p.createdAt) || new Date())}</td>
          <td>${safe(plan)}</td>
          <td>${money(p.amount)}</td>
          <td>${safe(p.reference)}</td>
          <td><span class="badge ${badge.cls}">${badge.text}</span></td>
        </tr>`;
    });

  // The free month is the oldest row, so it goes last
  const created = createdDate();
  if (created) {
    const key = planKey();
    rows.push(`
      <tr>
        <td>${shortDate(created)}</td>
        <td>${safe(key ? PLANS[key].name : "-")}</td>
        <td>${money(0)}</td>
        <td>FREE-MONTH</td>
        <td><span class="badge trial">Free month</span></td>
      </tr>`);
  }

  historyBody.innerHTML = rows.join("");
  historyEmpty.classList.toggle("hidden", rows.length > 0);
};

// ---------- Loading ----------
const loadSchool = async () => {
  const snap = await getDoc(doc(db, "schools", schoolId));
  school = snap.exists() ? snap.data() : null;
};

const loadTeachersUsed = async () => {
  try {
    const snap = await getDocs(collection(db, "schools", schoolId, "teachers"));
    let count = 0;
    snap.forEach((d) => {
      if (d.data().status === "active") count += 1;
    });
    teachersUsed = count;
  } catch (err) {
    // A suspended school cannot read its teachers, so the count stays empty
    console.error(err);
    teachersUsed = null;
  }
};

const loadPayments = async () => {
  try {
    const snap = await getDocs(collection(db, "schools", schoolId, "payments"));
    payments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.error(err);
    payments = [];
  }
};

// ---------- Choosing a plan ----------
const choosePlan = async (key) => {
  const btn = planButtons[key];
  btn.disabled = true;
  try {
    await updateDoc(doc(db, "schools", schoolId), { requestedPlan: key });
    school.requestedPlan = key;
    renderPlan();
    showMessage(`You asked for the ${PLANS[key].name} plan. It starts once your payment is confirmed.`);
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    showMessage("Could not save your choice. Please try again.", true);
  }
};

Object.keys(planButtons).forEach((key) => {
  planButtons[key].addEventListener("click", () => choosePlan(key));
});

// ---------- Paying with Flutterwave ----------
const loadFlutterwave = () =>
  new Promise((resolve, reject) => {
    if (window.FlutterwaveCheckout) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.flutterwave.com/v3.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load the payment window."));
    document.head.appendChild(script);
  });

const recordPayment = async (reference, key) => {
  await addDoc(collection(db, "schools", schoolId, "payments"), {
    reference: reference,
    plan: key,
    amount: PLANS[key].price,
    status: "pending",
    createdAt: serverTimestamp()
  });
  await loadPayments();
  renderHistory();
};

const startPayment = async () => {
  if (FLUTTERWAVE_PUBLIC_KEY.startsWith("PASTE_")) {
    showMessage("Online payment is not switched on yet. Please contact support.", true);
    return;
  }

  const requested = String(school.requestedPlan || "").toLowerCase();
  const key = PLANS[requested] ? requested : planKey();
  if (!key) {
    showMessage("Your plan could not be found. Please contact support.", true);
    return;
  }

  payBtn.disabled = true;
  try {
    await loadFlutterwave();

    const reference = `ATT-${schoolId.slice(0, 8)}-${Date.now()}`;
    let modal = null;

    modal = window.FlutterwaveCheckout({
      public_key: FLUTTERWAVE_PUBLIC_KEY,
      tx_ref: reference,
      amount: PLANS[key].price,
      currency: "NGN",
      payment_options: "card,banktransfer,ussd",
      customer: {
        email: school.principalEmail,
        phone_number: school.principalPhone,
        name: school.principalName
      },
      customizations: {
        title: "School Attendance",
        description: `${PLANS[key].name} plan`
      },
      callback: async (response) => {
        if (modal) modal.close();
        try {
          if (response.status === "successful" || response.status === "completed") {
            await recordPayment(reference, key);
            showMessage("Your payment was received. We are confirming it and your plan will update soon.");
          } else {
            showMessage("The payment was not completed.", true);
          }
        } catch (err) {
          console.error(err);
          showMessage("Your payment went through but we could not save it here. Please contact support with reference " + reference + ".", true);
        }
        payBtn.disabled = false;
      },
      onclose: () => {
        payBtn.disabled = false;
      }
    });
  } catch (err) {
    console.error(err);
    payBtn.disabled = false;
    showMessage("Could not open the payment window. Check your connection and try again.", true);
  }
};

payForm.addEventListener("submit", (e) => {
  e.preventDefault();
  startPayment();
});

// ---------- Only the principal may open this page ----------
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
    if (role === "teacher") {
      window.location.href = "checkin.html";
      return;
    }
    if (role === "superadmin") {
      window.location.href = "admin.html";
      return;
    }
    if (role !== "admin") {
      window.location.href = "index.html";
      return;
    }

    schoolId = sid;
    schoolIdInput.value = schoolId;

    await loadSchool();
    if (!school) return;

    schoolNameEl.textContent = school.schoolName;
    applyBranding(school.settings, schoolLogo);

    await Promise.all([loadTeachersUsed(), loadPayments()]);
    renderPlan();
    renderHistory();
  } catch (err) {
    console.error(err);
    showMessage("Could not load your billing details. Please refresh the page.", true);
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});