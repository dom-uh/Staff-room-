import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import QRCode from "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm";
import { applyBranding } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const message = byId("qr-message");
const qrSchoolName = byId("qr-school-name");
const qrBox = byId("qr-code-box");
const qrSchoolCode = byId("qr-school-code");
const qrCreatedDate = byId("qr-created-date");
const schoolIdInput = byId("qr-school-id");
const printBtn = byId("print-qr-btn");
const generateBtn = byId("generate-qr-btn");
const confirmBox = byId("generate-confirm-box");
const confirmBtn = byId("confirm-generate-btn");
const cancelBtn = byId("cancel-generate-btn");

let schoolId = null;
let currentToken = "";
let createdAt = null;
let messageTimer = null;

// ---------- Helpers ----------
const showMessage = (text, isError = false) => {
  message.textContent = text;
  message.classList.toggle("error", isError);
  message.classList.toggle("success", !isError);
  message.classList.remove("hidden");
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => message.classList.add("hidden"), 8000);
};

const toHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

// A long random secret that goes inside the QR code
const makeToken = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
};

// Only the fingerprint of the secret is saved where teachers can read it.
// The secret itself is kept where only the principal can read it.
const sha256 = async (text) => {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(hash));
};

const formatDate = (date) =>
  date
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "just now";

// ---------- Drawing the code ----------
const draw = async () => {
  const text = `ATTEND|${schoolId}|${currentToken}`;
  const url = await QRCode.toDataURL(text, {
    width: 600,
    margin: 1,
    errorCorrectionLevel: "M"
  });

  qrBox.innerHTML = "";
  const img = document.createElement("img");
  img.src = url;
  img.alt = "School QR code";
  qrBox.appendChild(img);

  qrCreatedDate.textContent = formatDate(createdAt);
};

// ---------- Making a new code ----------
const generateCode = async () => {
  const token = makeToken();
  const hash = await sha256(token);

  // Both changes are saved together, or not at all
  const batch = writeBatch(db);
  batch.set(doc(db, "schools", schoolId, "secrets", "qr"), {
    token: token,
    createdAt: serverTimestamp()
  });
  batch.update(doc(db, "schools", schoolId), {
    qrHash: hash,
    qrCreatedAt: serverTimestamp()
  });
  await batch.commit();

  currentToken = token;
  createdAt = new Date();
  await draw();
};

// ---------- Buttons ----------
printBtn.addEventListener("click", () => {
  window.print();
});

generateBtn.addEventListener("click", () => {
  confirmBox.classList.remove("hidden");
});

cancelBtn.addEventListener("click", () => {
  confirmBox.classList.add("hidden");
});

confirmBtn.addEventListener("click", async () => {
  confirmBtn.disabled = true;
  generateBtn.disabled = true;
  try {
    await generateCode();
    confirmBox.classList.add("hidden");
    showMessage("A new QR code has been made. Please print it and remove the old one.");
  } catch (err) {
    console.error(err);
    showMessage("Could not make a new QR code. Please try again.", true);
  } finally {
    confirmBtn.disabled = false;
    generateBtn.disabled = false;
  }
});

// ---------- Only the principal may open this page ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }

  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if (!userSnap.exists()) {
      window.location.href = "login.html";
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
      window.location.href = "login.html";
      return;
    }

    schoolId = sid;
    schoolIdInput.value = schoolId;

    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (!schoolSnap.exists()) return;

    const school = schoolSnap.data();
    schoolNameEl.textContent = school.schoolName;
    qrSchoolName.textContent = school.schoolName;
    qrSchoolCode.textContent = school.schoolCode;
    applyBranding(school.settings, schoolLogo);

    // Show the saved code, or make the first one
    const secretSnap = await getDoc(doc(db, "schools", schoolId, "secrets", "qr"));
    const token = secretSnap.exists() ? secretSnap.data().token : "";
    const matches = token && school.qrHash && (await sha256(token)) === school.qrHash;

    if (matches) {
      currentToken = token;
      const saved = school.qrCreatedAt;
      createdAt = saved && typeof saved.toDate === "function" ? saved.toDate() : null;
      await draw();
    } else {
      await generateCode();
    }
  } catch (err) {
    console.error(err);
    showMessage("Could not load the QR code. Please refresh the page.", true);
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "login.html";
});