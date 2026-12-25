// Shared helpers: colour theme, school logo and colour, closed days and photos.
// Every page imports this file, so the theme button shows up on all of them.

// ---------- Theme: dark, light or papaya (a soft cream that is easy on the eyes) ----------
export const THEMES = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "papaya", label: "Papaya" }
];
const THEME_KEY = "attendanceTheme";

const readTheme = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEMES.some((t) => t.id === saved)) return saved;
  } catch (err) {
    console.error(err);
  }
  const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  return prefersLight ? "light" : "dark";
};

let themeButton = null;

const showTheme = (id) => {
  document.documentElement.dataset.theme = id;
  if (themeButton) {
    const found = THEMES.find((t) => t.id === id);
    themeButton.textContent = `Theme: ${found ? found.label : id}`;
  }
  // Lets other parts of the page (like the Settings card) follow the change
  document.dispatchEvent(new CustomEvent("themechange", { detail: { id } }));
};

export const getTheme = () => document.documentElement.dataset.theme;

export const chooseTheme = (id) => {
  if (!THEMES.some((t) => t.id === id)) return;
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch (err) {
    console.error(err);
  }
  showTheme(id);
};

const nextTheme = () => {
  const index = THEMES.findIndex((t) => t.id === document.documentElement.dataset.theme);
  const next = THEMES[(index + 1) % THEMES.length].id;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (err) {
    console.error(err);
  }
  showTheme(next);
};

const addThemeButton = () => {
  if (themeButton) return;

  themeButton = document.createElement("button");
  themeButton.type = "button";
  themeButton.className = "theme-btn";
  themeButton.setAttribute("aria-label", "Change the colour theme");
  themeButton.addEventListener("click", nextTheme);

  // On pages with a top bar the button sits next to Log Out. Elsewhere it floats in the corner.
  const logout = document.getElementById("logout-btn");
  if (logout && logout.parentElement && logout.parentElement.classList.contains("topbar-inner")) {
    const box = document.createElement("div");
    box.className = "topbar-actions";
    logout.parentElement.insertBefore(box, logout);
    box.append(themeButton, logout);
  } else {
    themeButton.classList.add("floating");
    document.body.appendChild(themeButton);
  }
  showTheme(document.documentElement.dataset.theme);
  addNavLinks();
};

// A Feedback tab for principals, and a Reports link for the super admin
const addNavLinks = () => {
  const tabs = document.querySelector(".tabs-inner");
  if (tabs && !tabs.querySelector('a[href="feedback.html"]')) {
    const link = document.createElement("a");
    link.href = "feedback.html";
    link.className = "tab";
    link.textContent = "Feedback";
    tabs.appendChild(link);
  }

  const actions = document.querySelector(".topbar-actions");
  if (actions && /\/admin\.html$/.test(window.location.pathname) && !actions.querySelector('a[href="reports.html"]')) {
    const link = document.createElement("a");
    link.href = "reports.html";
    link.className = "btn btn-outline btn-small";
    link.textContent = "Reports";
    actions.insertBefore(link, actions.firstChild);
  }
};

showTheme(readTheme());
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", addThemeButton);
} else {
  addThemeButton();
}

// ---------- School colour and logo ----------
const isHex = (value) => /^#[0-9a-fA-F]{6}$/.test(value || "");

const lightness = (hex) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

// White button text cannot be read on a very light colour
export const isTooLight = (hex) => lightness(hex) > 0.6;

// Only small JPEG pictures made by this app are shown. Anything else from the database is ignored.
export const isSafePhoto = (url) =>
  typeof url === "string" &&
  url.length < 60000 &&
  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url);

export const applyBranding = (settings, logoBox) => {
  if (!settings) return;

  // The school's colour replaces the main accent. The theme works out the soft shades itself.
  if (isHex(settings.mainColour) && !isTooLight(settings.mainColour)) {
    document.documentElement.style.setProperty("--accent", settings.mainColour);
  }

  const logo = settings.logoData;
  if (logoBox && isSafePhoto(logo)) {
    logoBox.innerHTML = "";
    const img = document.createElement("img");
    img.src = logo;
    img.alt = "";
    logoBox.appendChild(img);
  }
};

// ---------- Closed days ----------
// 0 is Sunday, 1 is Monday ... 5 is Friday, 6 is Saturday.
// Change this list to change the closed days (for example [0, 5] for Friday and Sunday).
export const CLOSED_DAYS = [0, 6];

export const isClosedDate = (date) => CLOSED_DAYS.includes(date.getDay());

// ---------- Pictures (teacher photos) ----------
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_PHOTO_PIXELS = 40000000;

const friendly = (text) => Object.assign(new Error(text), { friendly: true });

// Looks at the first bytes of the file, because a file name and type can be faked
const looksLikeImage = async (file) => {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  return isJpeg || isPng || isWebp;
};

const shrinkToSquare = (file, size) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(friendly("Could not read that file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(friendly("Could not open that picture."));
      img.onload = () => {
        if (img.width * img.height > MAX_PHOTO_PIXELS) {
          reject(friendly("That picture is too large."));
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

// Gives back a small, clean JPEG made by the app itself. Errors have a friendly message.
export const makePhoto = async (file, size = 160) => {
  if (!PHOTO_TYPES.includes(file.type)) throw friendly("Please choose a JPG, PNG or WebP picture.");
  if (file.size > MAX_PHOTO_BYTES) throw friendly("That picture is too big. Choose one under 8 MB.");
  if (!(await looksLikeImage(file))) throw friendly("That file is not a real picture.");
  return shrinkToSquare(file, size);
};