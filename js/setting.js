import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, updateDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { applyBranding, isTooLight, THEMES, getTheme, chooseTheme } from "./branding.js";

const byId = (id) => document.getElementById(id);

// ---------- Page elements ----------
const schoolNameEl = byId("school-name");
const schoolLogo = byId("school-logo");
const logoutBtn = byId("logout-btn");
const message = byId("settings-message");
const form = byId("settings-form");
const schoolIdInput = byId("settings-school-id");
const startTime = byId("start-time");
const graceMinutes = byId("grace-minutes");
const windowOpen = byId("window-open-time");
const windowClose = byId("window-close-time");
const latePoints = byId("late-points");
const goodLevel = byId("good-level");
const fairLevel = byId("fair-level");
const ratingError = byId("rating-error");
const latitude = byId("school-latitude");
const longitude = byId("school-longitude");
const allowedDistance = byId("allowed-distance");
const useLocationBtn = byId("use-my-location-btn");
const locationMessage = byId("location-message");
const logoFile = byId("logo-file");
const logoPreview = byId("logo-preview");
const mainColour = byId("main-colour");
const mainColourValue = byId("main-colour-value");
const saveBtn = byId("save-settings-btn");

// Clock-out card, added here so settings.html does not need to change
const clockOutCard = document.createElement("section");
clockOutCard.className = "card";
clockOutCard.innerHTML = `
  <h2 class="card-title">Clock-out window</h2>
  <p class="card-sub">Teachers can only clock out between these times.</p>
  <div class="form-grid">
    <div class="form-group">
      <label for="clockout-open-time">Clock-out opens at</label>
      <input type="time" id="clockout-open-time" name="clockout_open_time" value="14:00">
    </div>
    <div class="form-group">
      <label for="clockout-close-time">Clock-out closes at</label>
      <input type="time" id="clockout-close-time" name="clockout_close_time" value="20:00">
    </div>
  </div>`;
const saveRow = saveBtn.closest(".btn-row") || saveBtn;
saveRow.parentNode.insertBefore(clockOutCard, saveRow);
// Appearance card: Dark, Light or Papaya. Added here so settings.html does not need to change.
const themeCard = document.createElement("section");
themeCard.className = "card";
themeCard.innerHTML = `
  <h2 class="card-title">Appearance</h2>
  <p class="card-sub">Choose the screen colours. Papaya is a soft cream that is easy on the eyes. This is saved on this device.</p>
  <div class="btn-row" id="theme-choices"></div>`;
saveRow.parentNode.insertBefore(themeCard, saveRow);

const themeChoices = themeCard.querySelector("#theme-choices");
THEMES.forEach((t) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-outline btn-small";
  button.textContent = t.label;
  button.dataset.theme = t.id;
  button.addEventListener("click", () => chooseTheme(t.id));
  themeChoices.appendChild(button);
});

// The chosen theme is filled in, the others are outlined
const markTheme = () => {
  themeChoices.querySelectorAll("button").forEach((button) => {
    const active = button.dataset.theme === getTheme();
    button.classList.toggle("btn-outline", !active);
    button.setAttribute("aria-pressed", String(active));
  });
};
document.addEventListener("themechange", markTheme);
markTheme();

const clockOutOpen = byId("clockout-open-time");
const clockOutClose = byId("clockout-close-time");

// ---------- Defaults (same as the values in settings.html) ----------
const DEFAULTS = {
  startTime: "08:00",
  graceMinutes: 10,
  windowOpen: "06:30",
  windowClose: "09:00",
  latePoints: 50,
  goodLevel: 80,
  fairLevel: 50,
  allowedDistance: 100,
  clockOutOpen: "14:00",
  clockOutClose: "20:00",
  mainColour: "#2d6a4f"
};

let schoolId = null;
let logoData = "";
let messageTimer = null;

// ---------- Messages ----------
const showMessage = (text, type = "success") => {
  message.textContent = text;
  message.classList.remove("success", "error", "info", "hidden");
  message.classList.add(type);
  window.scrollTo({ top: 0, behavior: "smooth" });
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => message.classList.add("hidden"), 6000);
};

const showLocation = (text, type) => {
  locationMessage.textContent = text;
  locationMessage.classList.remove("success", "error", "info", "hidden");
  locationMessage.classList.add(type);
};

// ---------- Filling the form ----------
const fill = (s) => {
  startTime.value = s.startTime ?? DEFAULTS.startTime;
  graceMinutes.value = s.graceMinutes ?? DEFAULTS.graceMinutes;
  windowOpen.value = s.windowOpen ?? DEFAULTS.windowOpen;
  windowClose.value = s.windowClose ?? DEFAULTS.windowClose;
  latePoints.value = s.latePoints ?? DEFAULTS.latePoints;
  goodLevel.value = s.goodLevel ?? DEFAULTS.goodLevel;
  fairLevel.value = s.fairLevel ?? DEFAULTS.fairLevel;
  latitude.value = s.latitude ?? "";
  longitude.value = s.longitude ?? "";
  allowedDistance.value = s.allowedDistance ?? DEFAULTS.allowedDistance;
  clockOutOpen.value = s.clockOutOpen ?? DEFAULTS.clockOutOpen;
  clockOutClose.value = s.clockOutClose ?? DEFAULTS.clockOutClose;
  mainColour.value = s.mainColour ?? DEFAULTS.mainColour;
  mainColourValue.textContent = mainColour.value;
  logoData = s.logoData ?? "";
  if (logoData) applyBranding({ logoData }, logoPreview);
};

// ---------- Reading and checking the form ----------
const num = (input) => (input.value.trim() === "" ? NaN : Number(input.value));
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

const collect = () => {
  const lat = latitude.value.trim() === "" ? null : Number(latitude.value);
  const lng = longitude.value.trim() === "" ? null : Number(longitude.value);

  const s = {
    startTime: startTime.value,
    graceMinutes: num(graceMinutes),
    windowOpen: windowOpen.value,
    windowClose: windowClose.value,
    latePoints: num(latePoints),
    goodLevel: num(goodLevel),
    fairLevel: num(fairLevel),
    latitude: lat,
    longitude: lng,
    allowedDistance: num(allowedDistance),
    clockOutOpen: clockOutOpen.value,
    clockOutClose: clockOutClose.value,
    mainColour: mainColour.value,
    logoData: logoData
  };

  if (!s.startTime || !s.windowOpen || !s.windowClose) {
    return { error: "Please set the start time and the check-in window." };
  }
  if (!inRange(s.graceMinutes, 0, 120)) {
    return { error: "Grace period must be a whole number from 0 to 120." };
  }
  if (s.windowOpen >= s.windowClose) {
    return { error: "Check-in must close after it opens." };
  }
  if (!s.clockOutOpen || !s.clockOutClose || s.clockOutOpen >= s.clockOutClose) {
    return { error: "Clock-out must close after it opens." };
  }
  if (s.startTime < s.windowOpen || s.startTime >= s.windowClose) {
    return { error: "School start time must be inside the check-in window." };
  }
  if (!inRange(s.latePoints, 0, 100)) {
    return { error: "Points for a late check-in must be a whole number from 0 to 100." };
  }
  if (!inRange(s.goodLevel, 0, 100) || !inRange(s.fairLevel, 0, 100)) {
    return { error: "Rating levels must be whole numbers from 0 to 100." };
  }
  if (s.fairLevel >= s.goodLevel) {
    return { ratingError: true };
  }
  if ((lat === null) !== (lng === null)) {
    return { error: "Fill in both latitude and longitude, or leave both empty." };
  }
  if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) {
    return { error: "Latitude must be a number from -90 to 90." };
  }
  if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) {
    return { error: "Longitude must be a number from -180 to 180." };
  }
  if (!inRange(s.allowedDistance, 10, 5000)) {
    return { error: "Allowed distance must be a whole number from 10 to 5000 metres." };
  }
  if (isTooLight(s.mainColour)) {
    return { error: "Choose a darker main colour so the white button text can be read." };
  }

  return { settings: s };
};

// ---------- Logo: shrink it so it fits easily in the database ----------
const shrinkLogo = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not open the picture."));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        // Crop the middle square of the picture
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

logoFile.addEventListener("change", async () => {
  const file = logoFile.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showMessage("Please choose a picture file.", "error");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showMessage("That picture is too big. Choose one under 5 MB.", "error");
    return;
  }

  try {
    logoData = await shrinkLogo(file);
    applyBranding({ logoData }, logoPreview);
    showMessage("Logo ready. Press Save settings to keep it.", "info");
  } catch (err) {
    console.error(err);
    showMessage("Could not use that picture. Try another one.", "error");
  }
});

// ---------- Colour ----------
mainColour.addEventListener("input", () => {
  if (isTooLight(mainColour.value)) {
    mainColourValue.textContent = mainColour.value + " (too light)";
    return;
  }
  mainColourValue.textContent = mainColour.value;
  applyBranding({ mainColour: mainColour.value }, null);
});

// ---------- Use this device's location ----------
useLocationBtn.addEventListener("click", () => {
  locationMessage.classList.add("hidden");

  if (!("geolocation" in navigator)) {
    showLocation("This device cannot share its location.", "error");
    return;
  }

  useLocationBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      latitude.value = pos.coords.latitude.toFixed(6);
      longitude.value = pos.coords.longitude.toFixed(6);
      showLocation("Location filled in from this device. Press Save settings to keep it.", "info");
      useLocationBtn.disabled = false;
    },
    () => {
      showLocation("Could not get your location. Allow location access and try again.", "error");
      useLocationBtn.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 20000 }
  );
});

// ---------- Save ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  ratingError.classList.add("hidden");
  message.classList.add("hidden");

  const result = collect();

  if (result.ratingError) {
    ratingError.classList.remove("hidden");
    return;
  }
  if (result.error) {
    showMessage(result.error, "error");
    return;
  }

  saveBtn.disabled = true;
  try {
    await updateDoc(doc(db, "schools", schoolId), { settings: result.settings });
    applyBranding(result.settings, schoolLogo);
    showMessage("Your settings have been saved.", "success");
  } catch (err) {
    console.error(err);
    showMessage("Could not save your settings. Please try again.", "error");
  } finally {
    saveBtn.disabled = false;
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
    schoolIdInput.value = schoolId;

    const schoolSnap = await getDoc(doc(db, "schools", schoolId));
    if (!schoolSnap.exists()) return;

    const school = schoolSnap.data();
    schoolNameEl.textContent = school.schoolName;
    const settings = school.settings || {};
    fill(settings);
    applyBranding(settings, schoolLogo);
  } catch (err) {
    console.error(err);
    showMessage("Could not load your settings. Please refresh the page.", "error");
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});