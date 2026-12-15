import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// for error
const overAllError = document.getElementById("registerError");
const nameinputerr = document.getElementById("schoolNameErr");
const towninputerr = document.getElementById("schoolTownErr");
const addressinputerr = document.getElementById("schoolAddressErr");
const stateinputerr = document.getElementById("schoolStateErr");
const schoolTypeerr = document.getElementById("schoolTypeErr");
const schoolplanerr = document.getElementById("schoolPlanErr");
// for principal err
const Nameerr = document.getElementById("principalNameErr");
const Emailerr = document.getElementById("principalEmailErr");
const Phoneerr = document.getElementById("principalPhoneErr");
const Passworderr = document.getElementById("principalPasswordErr");
const passwordConfirmerr = document.getElementById("passwordConfirmErr");
//
const formSection = document.getElementById("register-form-section");
const nameInput = document.getElementById("schoolName");
const townInput = document.getElementById("schoolTown");
const addressInput = document.getElementById("schoolAddress");
const stateInput = document.getElementById("schoolState");
const schoolType = document.getElementById("schoolType");
const schoolplan = document.getElementById("schoolPlan");
// for principal
const Name = document.getElementById("principalName");
const Email = document.getElementById("principalEmail");
const Phone = document.getElementById("principalPhone");
const Password = document.getElementById("principalPassword");
const passwordConfirm = document.getElementById("passwordConfirm");
//
const submit = document.getElementById("submit-Btn");
const successMessage = document.getElementById("register-success-section");
const successSchoolName = document.getElementById("success-school-name");
const schoolCodeDisplay = document.getElementById("new-school-code");

const makePrefix = (schoolName) => {
  const fillers = ["THE", "ST", "SAINT", "FEDERAL", "GOVERNMENT", "GOVT", "OUR", "ROYAL"];
  const words = schoolName
    .toUpperCase()
    .replace(/[^A-Z ]/g, "")
    .split(" ")
    .filter((w) => w !== "" && !fillers.includes(w));
  if (words.length === 0) return "SCH";
  return words[0].slice(0, 6);
};

const makeSchoolCode = (schoolName) => {
  const generate = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let random = "";
  for (let i = 0; i < 4; i++) {
    random += generate.charAt(Math.floor(Math.random() * generate.length));
  }
  return makePrefix(schoolName) + "-" + random;
};

// CHANGED: checks the small public schoolCodes record, not the whole schools collection
const uniqueSchoolCode = async (schoolName) => {
  for (let i = 0; i < 10; i++) {
    const candidate = makeSchoolCode(schoolName);
    const snap = await getDoc(doc(db, "schoolCodes", candidate));
    if (!snap.exists()) return candidate;
  }
  throw new Error("Could not create a unique school code.");
};

submit.addEventListener("click", async (e) => {
  e.preventDefault();
  overAllError.textContent = "";

  if (nameInput.value.trim() === "") {
    nameinputerr.textContent = "School name is required.";
  }
  if (stateInput.value === "") {
    stateinputerr.textContent = "State name is required.";
  }
  if (townInput.value.trim() === "") {
    towninputerr.textContent = "Town name is required.";
  }
  if (addressInput.value.trim() === "") {
    addressinputerr.textContent = "Address is required.";
  }
  if (schoolType.value === "") {
    schoolTypeerr.textContent = "Type of school must be provided.";
  }
  if (schoolplan.value === "") {
    schoolplanerr.textContent = "Plan for school must be provided.";
  }
  if (Name.value.trim() === "") {
    Nameerr.textContent = "Your name is required.";
  }
  if (Email.value.trim() === "") {
    Emailerr.textContent = "Email is required.";
  }
  if (Phone.value.trim() === "") {
    Phoneerr.textContent = "Phone number is required.";
  }
  if (Password.value === "") {
    Passworderr.textContent = "Password is required.";
  } else if (Password.value.length < 8) {
    Passworderr.textContent = "Password must be at least 8 characters.";
  }
  if (passwordConfirm.value === "") {
    passwordConfirmerr.textContent = "Reconfirmation of Password is required.";
  } else if (Password.value !== passwordConfirm.value) {
    passwordConfirmerr.textContent = "Wrong Password Confirmation.";
  }

  const isValid =
    nameInput.value.trim() !== "" &&
    stateInput.value !== "" &&
    townInput.value.trim() !== "" &&
    addressInput.value.trim() !== "" &&
    schoolType.value !== "" &&
    schoolplan.value !== "" &&
    Name.value.trim() !== "" &&
    Email.value.trim() !== "" &&
    Phone.value.trim() !== "" &&
    Password.value.length >= 8 &&
    passwordConfirm.value !== "" &&
    Password.value === passwordConfirm.value;

  if (!isValid) return;

  submit.disabled = true;

  try {
    const cred = await createUserWithEmailAndPassword(auth, Email.value.trim(), Password.value);
    const schoolName = nameInput.value.trim();
    const code = await uniqueSchoolCode(schoolName);

    // 1. The school itself
    await setDoc(doc(db, "schools", cred.user.uid), {
      schoolName: schoolName,
      town: townInput.value.trim(),
      address: addressInput.value.trim(),
      state: stateInput.value,
      type: schoolType.value,
      plan: schoolplan.value,
      schoolCode: code,
      principalName: Name.value.trim(),
      principalEmail: Email.value.trim(),
      principalPhone: Phone.value.trim(),
      createdAt: serverTimestamp()
    });

    // 2. NEW: the small public record teachers use to find the school by its code
    await setDoc(doc(db, "schoolCodes", code), {
      schoolId: cred.user.uid,
      schoolName: schoolName
    });

    // 3. Lets login know this person is the school admin
    await setDoc(doc(db, "users", cred.user.uid), {
      schoolId: cred.user.uid,
      role: "admin"
    });

    successSchoolName.textContent = schoolName;
    schoolCodeDisplay.textContent = code;
    formSection.classList.add("hidden");
    successMessage.classList.remove("hidden");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      Emailerr.textContent = "This email is already registered.";
    } else if (err.code === "auth/invalid-email") {
      Emailerr.textContent = "Enter a valid email address.";
    } else if (err.code === "auth/weak-password") {
      Passworderr.textContent = "Password is too weak.";
    } else {
      overAllError.textContent = "Something went wrong. Please try again.";
      console.error(err);
    }
  } finally {
    submit.disabled = false;
  }
});

nameInput.addEventListener("input", () => {
  if (nameInput.value !== "") nameinputerr.textContent = "";
});
stateInput.addEventListener("change", () => {
  if (stateInput.value !== "") stateinputerr.textContent = "";
});
townInput.addEventListener("input", () => {
  if (townInput.value !== "") towninputerr.textContent = "";
});
addressInput.addEventListener("input", () => {
  if (addressInput.value !== "") addressinputerr.textContent = "";
});
schoolType.addEventListener("change", () => {
  if (schoolType.value !== "") schoolTypeerr.textContent = "";
});
schoolplan.addEventListener("change", () => {
  if (schoolplan.value !== "") schoolplanerr.textContent = "";
});
Name.addEventListener("input", () => {
  if (Name.value !== "") Nameerr.textContent = "";
});
Email.addEventListener("input", () => {
  if (Email.value !== "") Emailerr.textContent = "";
});
Phone.addEventListener("input", () => {
  if (Phone.value !== "") Phoneerr.textContent = "";
});
Password.addEventListener("input", () => {
  if (Password.value !== "") Passworderr.textContent = "";
});
passwordConfirm.addEventListener("input", () => {
  if (passwordConfirm.value !== "") passwordConfirmerr.textContent = "";
});