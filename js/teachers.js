import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, collection, getDocs, updateDoc, deleteDoc, addDoc, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding, isSafePhoto } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const schoolCodeEl = byId("school-code");
const copyBtn = byId("copy-school-code-btn");
const copyMsg = byId("copy-code-message");
const logoutBtn = byId("logout-btn");
const message = byId("teachers-message");
const pendingCount = byId("pending-count");
const pendingList = byId("pending-list");
const pendingEmpty = byId("pending-empty");
const tableBody = byId("teachers-table-body");
const teachersEmpty = byId("teachers-empty");
const inviteForm = byId("invite-form");
const inviteSchoolId = byId("invite-school-id");
const inviteContact = byId("invite-contact");
const inviteBtn = byId("invite-btn");
const inviteError = byId("invite-error");

// How many teachers each plan allows (same numbers as the Billing page)
const PLAN_LIMITS = { small: 10, standard: 30, large: 60 };

// ---------- What the page knows ----------
let schoolId = null;
let school = null;
let activeCount = 0;
let messageTimer = null;
let invitesById = {};

// ---------- Helpers ----------
const safe = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const photoHtml = (url) =>
  isSafePhoto(url) ? `<img src="${safe(url)}" alt="">` : "";

const showMessage = (text, isError = false) => {
  message.textContent = text;
  message.classList.toggle("error", isError);
  message.classList.toggle("success", !isError);
  message.classList.remove("hidden");
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => message.classList.add("hidden"), 5000);
};

const planLimit = () => {
  const key = String((school && school.plan) || "").toLowerCase();
  return PLAN_LIMITS[key] ?? null;
};

// The link a teacher taps. It carries the school code so they do not type it.
const makeInviteLink = () =>
  location.origin +
  location.pathname.replace("teachers.html", "teacher-signup.html") +
  "?code=" + encodeURIComponent(schoolCodeEl.textContent);

// The message the teacher receives
const inviteMessage = () =>
  `You are invited to join ${school.schoolName} on School Attendance.\n\nSign up here: ${makeInviteLink()}\n\nSchool code: ${schoolCodeEl.textContent}`;

// WhatsApp wants the number with the country code and no + or spaces
const toWhatsappNumber = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0") && digits.length === 11) return "234" + digits.slice(1);
  if (digits.length === 10) return "234" + digits;
  return digits;
};

// A WhatsApp link for a phone number, or an email link for an email address
const inviteUrl = (contact) => {
  const text = encodeURIComponent(inviteMessage());
  if (contact.includes("@")) {
    return `mailto:${contact}?subject=${encodeURIComponent("Join " + school.schoolName)}&body=${text}`;
  }
  return `https://wa.me/${toWhatsappNumber(contact)}?text=${text}`;
};

// Rough check: an email, or a phone number of 10 to 15 digits
const looksValid = (value) => {
  const isEmail = /^[^\s@?&#=%]+@[^\s@?&#=%]+\.[^\s@?&#=%]+$/.test(value);
  const digits = value.replace(/[\s+()-]/g, "");
  const isPhone = /^\d{10,15}$/.test(digits);
  return isEmail || isPhone;
};

const lastTenDigits = (value) => String(value || "").replace(/\D/g, "").slice(-10);

// ---------- Loading and drawing ----------
const loadTeachers = async () => {
  const teacherSnap = await getDocs(collection(db, "schools", schoolId, "teachers"));
  const inviteSnap = await getDocs(collection(db, "schools", schoolId, "invites"));

  const pending = [];
  const joined = [];
  teacherSnap.forEach((d) => {
    const teacher = { id: d.id, ...d.data() };
    if (teacher.status === "pending") pending.push(teacher);
    else joined.push(teacher);
  });
  activeCount = joined.length;

  // An invite is finished once that person has signed up, so hide it
  const emails = new Set();
  const phones = new Set();
  [...pending, ...joined].forEach((t) => {
    emails.add(String(t.email || "").trim().toLowerCase());
    const digits = lastTenDigits(t.phone);
    if (digits.length === 10) phones.add(digits);
  });

  const invites = [];
  inviteSnap.forEach((d) => {
    const inv = { id: d.id, ...d.data() };
    const contact = String(inv.contact || "").trim().toLowerCase();
    const digits = lastTenDigits(contact);
    const signedUp = contact.includes("@") ? emails.has(contact) : digits.length === 10 && phones.has(digits);
    if (!signedUp) invites.push(inv);
  });

  invitesById = {};
  invites.forEach((inv) => {
    invitesById[inv.id] = inv.contact;
  });

  // Waiting for approval
  pendingList.innerHTML = "";
  pendingCount.textContent = pending.length + " waiting";
  pendingEmpty.classList.toggle("hidden", pending.length > 0);

  pending.forEach((t) => {
    const li = document.createElement("li");
    li.className = "pending-row";
    li.innerHTML = `
      <div class="photo-circle">${photoHtml(t.photoURL)}</div>
      <div class="teacher-info">
        <div class="teacher-name">${safe(t.name)}</div>
        <div class="teacher-meta">${safe((t.subjects || []).join(", "))}</div>
        <div class="teacher-meta">${safe(t.phone)}</div>
      </div>
      <div class="btn-row">
        <button type="button" class="btn btn-small" data-action="approve" data-id="${safe(t.id)}">Approve</button>
        <button type="button" class="btn btn-danger btn-small" data-action="reject" data-id="${safe(t.id)}">Reject</button>
      </div>`;
    pendingList.appendChild(li);
  });

  // All teachers: joined teachers first, then invites
  tableBody.innerHTML = "";
  teachersEmpty.classList.toggle("hidden", joined.length + invites.length > 0);

  joined.forEach((t) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${safe(t.name)}</td>
      <td>${safe((t.subjects || []).join(", "))}</td>
      <td>${safe(t.email)}</td>
      <td><span class="badge joined">Joined</span></td>
      <td>
        <div class="table-actions">
          <button type="button" class="btn btn-danger btn-small" data-action="remove" data-id="${safe(t.id)}">Remove</button>
        </div>
      </td>`;
    tableBody.appendChild(tr);
  });

  invites.forEach((inv) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>-</td>
      <td>-</td>
      <td>${safe(inv.contact)}</td>
      <td><span class="badge invited">Invited</span></td>
      <td>
        <div class="table-actions">
          <button type="button" class="btn btn-small" data-action="send" data-id="${safe(inv.id)}">Send</button>
          <button type="button" class="btn btn-outline btn-small" data-action="resend" data-id="${safe(inv.id)}">Copy link</button>
          <button type="button" class="btn btn-danger btn-small" data-action="cancel-invite" data-id="${safe(inv.id)}">Cancel</button>
        </div>
      </td>`;
    tableBody.appendChild(tr);
  });
};

// Removes the teacher's record and their school link, and leaves a note for the login page
const removeTeacher = async (teacherId) => {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, "schools", schoolId, "teachers", teacherId));
    batch.delete(doc(db, "users", teacherId));
    batch.set(doc(db, "removedUsers", teacherId), {
      schoolId: schoolId,
      schoolName: school.schoolName,
      removedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (err) {
    // If the teacher has no school link, at least remove the teacher record
    console.error(err);
    await deleteDoc(doc(db, "schools", schoolId, "teachers", teacherId));
  }
};

// ---------- Approve, reject, remove, cancel, copy link ----------
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const action = btn.dataset.action;
  const id = btn.dataset.id;

  if (action === "resend") {
    try {
      await navigator.clipboard.writeText(makeInviteLink());
      showMessage("Link copied. Paste it into WhatsApp or a text.");
    } catch (err) {
      console.error(err);
      showMessage("Could not copy the link. Please try again.", true);
    }
    return;
  }

  if (action === "send") {
    const contact = invitesById[id];
    if (!contact) return;
    const url = inviteUrl(contact);
    if (contact.includes("@")) window.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
    return;
  }

  if (action === "approve") {
    const limit = planLimit();
    if (limit !== null && activeCount >= limit) {
      showMessage(`You have reached your limit of ${limit} teachers. Choose a bigger plan in Billing.`, true);
      return;
    }
  }

  btn.disabled = true;
  try {
    if (action === "approve") {
      await updateDoc(doc(db, "schools", schoolId, "teachers", id), { status: "active" });
      showMessage("Teacher approved.");
    } else if (action === "reject") {
      await removeTeacher(id);
      showMessage("Teacher rejected. They cannot sign in to your school.");
    } else if (action === "remove") {
      await removeTeacher(id);
      showMessage("Teacher removed. They cannot sign in to your school anymore.");
    } else if (action === "cancel-invite") {
      await deleteDoc(doc(db, "schools", schoolId, "invites", id));
      showMessage("Invite cancelled.");
    }
    await loadTeachers();
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    showMessage("Something went wrong. Please try again.", true);
  }
});

// ---------- Send invite: saves it and copies the sign-up link ----------
inviteForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  inviteError.classList.add("hidden");

  const contact = inviteContact.value.trim();
  if (!looksValid(contact)) {
    inviteError.textContent = "Please enter a valid email or phone number.";
    inviteError.classList.remove("hidden");
    return;
  }

  const isEmail = contact.includes("@");
  // Open the WhatsApp tab now, while the tap is fresh, so the browser does not block it
  const win = isEmail ? null : window.open("", "_blank");

  inviteBtn.disabled = true;
  try {
    await addDoc(collection(db, "schools", schoolId, "invites"), {
      contact: contact,
      status: "invited",
      createdAt: serverTimestamp()
    });
    inviteContact.value = "";

    const url = inviteUrl(contact);
    if (isEmail) window.location.href = url;
    else if (win) win.location.href = url;
    else window.open(url, "_blank");

    showMessage(
      isEmail
        ? "Invite saved. Your email app is opening with the message ready to send."
        : "Invite saved. WhatsApp is opening with the message ready to send."
    );

    await loadTeachers();
  } catch (err) {
    if (win) win.close();
    console.error(err);
    inviteError.textContent = "Could not save the invite. Please try again.";
    inviteError.classList.remove("hidden");
  } finally {
    inviteBtn.disabled = false;
  }
});

// ---------- Copy the school code ----------
copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(schoolCodeEl.textContent);
    copyMsg.classList.remove("hidden");
    setTimeout(() => copyMsg.classList.add("hidden"), 2000);
  } catch (err) {
    console.error(err);
  }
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
    inviteSchoolId.value = schoolId;

    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (!schoolSnap.exists()) return;

    school = schoolSnap.data();
    schoolNameEl.textContent = school.schoolName;
    schoolCodeEl.textContent = school.schoolCode;
    applyBranding(school.settings, schoolLogo);

    await loadTeachers();
  } catch (err) {
    console.error(err);
    showMessage("Could not load your teachers. Please refresh the page.", true);
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});