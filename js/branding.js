// Small helpers for the school's logo and main colour.
// Pages import applyBranding after they have loaded the school.

const isHex = (value) => /^#[0-9a-fA-F]{6}$/.test(value || "");

const toRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16)
];

const toHex = (rgb) =>
  "#" + rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");

// Moves a colour towards white (target 255) or black (target 0) by amount (0 to 1)
const mix = (hex, target, amount) =>
  toHex(toRgb(hex).map((c) => c + (target - c) * amount));

// 0 is dark and 1 is light
const lightness = (hex) => {
  const [r, g, b] = toRgb(hex);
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

  if (isHex(settings.mainColour) && !isTooLight(settings.mainColour)) {
    const root = document.documentElement.style;
    const colour = settings.mainColour;
    root.setProperty("--green", colour);
    root.setProperty("--green-text", mix(colour, 0, 0.3));
    root.setProperty("--green-soft", mix(colour, 255, 0.9));
    root.setProperty("--green-line", mix(colour, 255, 0.78));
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

// Days the school is closed. 0 is Sunday, 1 is Monday ... 5 is Friday, 6 is Saturday.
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