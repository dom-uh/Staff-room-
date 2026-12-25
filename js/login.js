import { auth, db } from "./firebase.js";
import { signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import "./branding.js";

const firstInput = document.getElementById("loginidentifier");
const secondInput = document.getElementById("loginpassword");
const loginBtn = document.getElementById("login-submit-btn");
const showPasswordBtn = document.getElementById("toggle-password-btn");
const error = document.getElementById("loginerror");

const showError = (text) => {
  error.textContent = text;
  error.classList.remove("hidden");
};

loginBtn.addEventListener("click", async (e) => {
  e.preventDefault();

  const email = firstInput.value.trim();
  const password = secondInput.value;

  if (email === "" || password === "") {
    showError("Enter your email and password.");
    return;
  }

  loginBtn.disabled = true;
  error.classList.add("hidden");

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const uid = credential.user.uid;

    const userSnap = await getDoc(doc(db, "users", uid));

    // A real login with no school record: either removed by a principal, or never part of a school
    if (!userSnap.exists()) {
      let removed = null;
      try {
        const removedSnap = await getDoc(doc(db, "removedUsers", uid));
        if (removedSnap.exists()) removed = removedSnap.data();
      } catch (err) {
        console.error(err);
      }

      await signOut(auth);
      showError(
        removed
          ? `You have been removed from ${removed.schoolName}. You do not belong to this school space anymore. Please contact your principal.`
          : "This account does not belong to any school, so it cannot be used here. If you are a teacher, ask your principal for the sign-up link."
      );
      return;
    }

    const role = userSnap.data().role;

    if (role === "superadmin") {
      window.location.href = "admin.html";
    } else if (role === "teacher") {
      window.location.href = "checkin.html";
    } else if (role === "admin") {
      window.location.href = "dashboard.html";
    } else {
      await signOut(auth);
      showError("This account cannot be used here.");
    }
  } catch (err) {
    if (
      err.code === "auth/invalid-credential" ||
      err.code === "auth/user-not-found" ||
      err.code === "auth/wrong-password" ||
      err.code === "auth/invalid-email"
    ) {
      showError("Wrong email or password.");
    } else if (err.code === "auth/too-many-requests") {
      showError("Too many attempts. Try again later.");
    } else if (err.code === "auth/network-request-failed") {
      showError("Network problem. Check your connection.");
    } else {
      showError("Something went wrong. Please try again.");
      console.error(err);
    }
  } finally {
    loginBtn.disabled = false;
  }
});

showPasswordBtn.addEventListener("click", () => {
  if (secondInput.type === "password") {
    secondInput.type = "text";
    showPasswordBtn.textContent = "Hide password";
  } else {
    secondInput.type = "password";
    showPasswordBtn.textContent = "Show password";
  }
});