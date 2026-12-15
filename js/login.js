import { auth, db } from "./firebase.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firstInput = document.getElementById("loginidentifier");
const secondInput = document.getElementById("loginpassword");
const loginBtn = document.getElementById("login-submit-btn");
const showPasswordBtn = document.getElementById("toggle-password-btn");
const error = document.getElementById("loginerror");

loginBtn.addEventListener("click", async (e) => {
  e.preventDefault();

  const email = firstInput.value.trim();
  const password = secondInput.value;

  if (email === "" || password === "") {
    error.textContent = "Enter your email and password.";
    error.classList.remove("hidden");
    return;
  }

  loginBtn.disabled = true;
  error.classList.add("hidden");

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const uid = credential.user.uid;

    // Read the role saved at registration or sign-up
    const userSnap = await getDoc(doc(db, "users", uid));

    if (!userSnap.exists()) {
      error.textContent = "Your account has no school linked to it. Contact your school.";
      error.classList.remove("hidden");
      return;
    }

    const role = userSnap.data().role;

    if (role === "superadmin") {
      window.location.href = "admin.html";
    } else if (role === "teacher") {
      window.location.href = "checkin.html";
    } else {
      window.location.href = "dashboard.html";
    }
  } catch (err) {
    if (
      err.code === "auth/invalid-credential" ||
      err.code === "auth/user-not-found" ||
      err.code === "auth/wrong-password" ||
      err.code === "auth/invalid-email"
    ) {
      error.textContent = "Wrong email or password.";
    } else if (err.code === "auth/too-many-requests") {
      error.textContent = "Too many attempts. Try again later.";
    } else if (err.code === "auth/network-request-failed") {
      error.textContent = "Network problem. Check your connection.";
    } else {
      error.textContent = "Something went wrong. Please try again.";
      console.error(err);
    }
    error.classList.remove("hidden");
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