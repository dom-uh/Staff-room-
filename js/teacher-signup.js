import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const byId = (id) => document.getElementById(id);

const signUpErr = byId("signupError");
const schoolCodeErr = byId("school-code-error");
const form = byId("teacher-signup-form");
const code = byId("teacher-school-code");
const photoInput = byId("teacher-photo");
const teacherName = byId("teacher-name");
const subjects = byId("teacher-subjects");
const email = byId("teacher-email");
const phone = byId("teacher-phone");
const password = byId("teacher-password");
const passwordConfirm = byId("teacher-password-confirm");
const submitBtn = byId("signup-submit-btn");
const successMsg = byId("signup-success-section");
const successSchoolName = byId("success-school-name");

// Fill the school code from the invite link (?code=KINGS-5WHA)
const codeFromLink = new URLSearchParams(window.location.search).get("code");
if (codeFromLink) {
  code.value = codeFromLink.trim().toUpperCase();
}

const showError = (box, text) => {
  box.textContent = text;
  box.classList.remove("hidden");
};

const clearErrors = () => {
  signUpErr.classList.add("hidden");
  schoolCodeErr.classList.add("hidden");
};

const friendlyAuthError = (error) => {
  switch (error.code) {
    case "auth/email-already-in-use": return "This email already has an account. Try logging in.";
    case "auth/invalid-email": return "That email address is not valid.";
    case "auth/weak-password": return "Password is too weak. Use at least 6 characters.";
    case "auth/network-request-failed": return "No internet connection. Please try again.";
    default: return "Something went wrong. Please try again.";
  }
};

// ---------- Photo ----------
// The circle where the chosen photo shows: #teacher-photo-preview if your page has it,
// otherwise the first .photo-circle in the form, otherwise a new circle under the file box.
const findPreviewCircle = () => {
  let circle = byId("teacher-photo-preview") || form.querySelector(".photo-circle");
  if (!circle && photoInput) {
    circle = document.createElement("div");
    circle.className = "photo-circle large center-circle";
    photoInput.insertAdjacentElement("afterend", circle);
  }
  return circle;
};

const previewCircle = findPreviewCircle();

let photoData = "";       // the small picture that gets saved
let photoWork = null;     // set while the picture is being made smaller

// Shrinks the picture to a small square so it is quick to save and load
const shrinkPhoto = (file) =>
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
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

const showPreview = (dataUrl) => {
  if (!previewCircle) return;
  previewCircle.innerHTML = "";
  if (!dataUrl) return;
  const img = document.createElement("img");
  img.src = dataUrl;
  img.alt = "Your photo";
  previewCircle.appendChild(img);
};

if (photoInput) {
  photoInput.addEventListener("change", () => {
    const file = photoInput.files[0];
    photoData = "";
    showPreview("");
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      showError(signUpErr, "Please choose a picture file.");
      photoInput.value = "";
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showError(signUpErr, "That picture is too big. Choose one under 8 MB.");
      photoInput.value = "";
      return;
    }

    signUpErr.classList.add("hidden");
    photoWork = shrinkPhoto(file)
      .then((data) => {
        photoData = data;
        showPreview(data);
      })
      .catch(() => {
        photoInput.value = "";
        showError(signUpErr, "Could not use that photo. Choose another one or leave it empty.");
      })
      .finally(() => {
        photoWork = null;
      });
  });
}

// ---------- Sign up ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearErrors();

  const schoolCode = code.value.trim().toUpperCase();
  const name = teacherName.value.trim();
  const emailValue = email.value.trim();
  const phoneValue = phone.value.trim();
  const subjectList = subjects.value.split(",").map((s) => s.trim()).filter(Boolean);

  if (!schoolCode || !name || !emailValue || !phoneValue || !password.value) {
    showError(signUpErr, "Please fill in all fields.");
    return;
  }
  if (password.value.length < 6) {
    showError(signUpErr, "Password must be at least 6 characters.");
    return;
  }
  if (password.value !== passwordConfirm.value) {
    showError(signUpErr, "Passwords do not match.");
    return;
  }

  submitBtn.disabled = true;

  try {
    // Wait if the photo is still being made smaller
    if (photoWork) await photoWork;

    // A direct read of the small public record, no searching
    const codeSnap = await getDoc(doc(db, "schoolCodes", schoolCode));

    if (!codeSnap.exists()) {
      showError(schoolCodeErr, "School code not found.");
      return;
    }
    const { schoolId, schoolName } = codeSnap.data();

    const credential = await createUserWithEmailAndPassword(auth, emailValue, password.value);
    const uid = credential.user.uid;

    await setDoc(doc(db, "schools", schoolId, "teachers", uid), {
      name: name,
      email: emailValue,
      phone: phoneValue,
      subjects: subjectList,
      photoURL: photoData,
      status: "pending",
      createdAt: serverTimestamp()
    });

    await setDoc(doc(db, "users", uid), {
      schoolId: schoolId,
      role: "teacher"
    });

    form.classList.add("hidden");
    successMsg.classList.remove("hidden");
    successSchoolName.textContent = schoolName;
  } catch (error) {
    console.error(error);
    showError(signUpErr, friendlyAuthError(error));
  } finally {
    submitBtn.disabled = false;
  }
});