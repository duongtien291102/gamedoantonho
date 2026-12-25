import { apiRequest } from "/shared/api.js";

const tabLogin = document.getElementById("tabLogin");
const tabRegister = document.getElementById("tabRegister");
const form = document.getElementById("authForm");
const usernameEl = document.getElementById("username");
const passwordEl = document.getElementById("password");
const submitBtn = document.getElementById("submitBtn");
const errorMsg = document.getElementById("errorMsg");

let mode = "login";

function setMode(next) {
  mode = next;
  errorMsg.textContent = "";
  tabLogin.classList.toggle("tab-active", mode === "login");
  tabRegister.classList.toggle("tab-active", mode === "register");
  submitBtn.textContent = mode === "login" ? "Đăng nhập" : "Tạo tài khoản";
  passwordEl.autocomplete = mode === "login" ? "current-password" : "new-password";
}

tabLogin.addEventListener("click", () => setMode("login"));
tabRegister.addEventListener("click", () => setMode("register"));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorMsg.textContent = "";
  submitBtn.disabled = true;

  try {
    const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
    const data = await apiRequest(endpoint, {
      method: "POST",
      body: {
        username: usernameEl.value.trim(),
        password: passwordEl.value,
      },
    });
    window.location.href = data.role === "admin" ? "/admin/" : "/";
  } catch (err) {
    errorMsg.textContent = err.message;
  } finally {
    submitBtn.disabled = false;
  }
});
