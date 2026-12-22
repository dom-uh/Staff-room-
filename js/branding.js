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