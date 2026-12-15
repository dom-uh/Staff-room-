import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const signUpErr = document.getElementById("signupError");
const schoolCodeErr = document.getElementById("school-code-error");
const form = document.getElementById("teacher-signup-form");
const code = document.getElementById("teacher-school-code");
const teacherName = document.getElementById("teacher-name");
const subjects = document.getElementById("teacher-subjects");
const email = document.getElementById("teacher-email");
const phone = document.getElementById("teacher-phone");
const password = document.getElementById("teacher-password");
const passwordConfirm = document.getElementById("teacher-password-confirm");
const submitBtn = document.getElementById("signup-submit-btn");
const successMsg = document.getElementById("signup-success-section");
const successSchoolName = document.getElementById("success-school-name");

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
    // CHANGED: a direct read of the small public record, no searching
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
      photoURL: "",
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