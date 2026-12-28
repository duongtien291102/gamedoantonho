import { apiRequest } from "/shared/api.js";

const form = document.getElementById("authForm");
const usernameEl = document.getElementById("username");
const passwordEl = document.getElementById("password");
const submitBtn = document.getElementById("submitBtn");
const submitLabel = document.getElementById("submitLabel");
const toggleModeBtn = document.getElementById("toggleModeBtn");
const toggleModeLabel = document.getElementById("toggleModeLabel");
const formTitle = document.getElementById("formTitle");
const formSubtitle = document.getElementById("formSubtitle");
const errorMsg = document.getElementById("errorMsg");
const consentBox = document.getElementById("consentBox");
const consentCheck = document.getElementById("consentCheck");
const inviteBox = document.getElementById("inviteBox");
const inviteCodeEl = document.getElementById("inviteCode");

let mode = "login";
let inviteRequired = false;

apiRequest("/api/auth/config")
  .then((cfg) => {
    inviteRequired = Boolean(cfg && cfg.inviteRequired);
    if (mode === "register") inviteBox.hidden = !inviteRequired;
  })
  .catch(() => {});

function applyMode(next) {
  mode = next;
  errorMsg.textContent = "";
  if (mode === "login") {
    formTitle.textContent = "Đăng nhập vào sảnh";
    formSubtitle.textContent = "Nhập tài khoản của bạn để vào sảnh Boardgame ngay lập tức.";
    submitLabel.textContent = "ĐĂNG NHẬP NGAY";
    toggleModeLabel.textContent = "ĐĂNG KÝ & NHẬN XU ẢO";
    passwordEl.autocomplete = "current-password";
    consentBox.hidden = true;
    consentCheck.checked = false;
    inviteBox.hidden = true;
  } else {
    formTitle.textContent = "Tạo tài khoản mới";
    formSubtitle.textContent = "Tên đăng nhập 3–24 ký tự (chữ thường, số, _).";
    submitLabel.textContent = "TẠO TÀI KHOẢN NGAY";
    toggleModeLabel.textContent = "ĐÃ CÓ TÀI KHOẢN? ĐĂNG NHẬP";
    passwordEl.autocomplete = "new-password";
    consentBox.hidden = false;
    inviteBox.hidden = !inviteRequired;
  }
}

toggleModeBtn.addEventListener("click", () => {
  applyMode(mode === "login" ? "register" : "login");
  usernameEl.focus();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorMsg.textContent = "";
  if (mode === "register" && !consentCheck.checked) {
    errorMsg.textContent = "Vui lòng tick đồng ý với Chính sách bảo vệ dữ liệu cá nhân.";
    return;
  }

  submitBtn.disabled = true;

  try {
    const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
    const payload = {
      username: usernameEl.value.trim(),
      password: passwordEl.value,
    };
    if (mode === "register") {
      payload.consentAccepted = consentCheck.checked;
      if (inviteRequired) {
        payload.inviteCode = inviteCodeEl.value.trim();
      }
    }
    const data = await apiRequest(endpoint, {
      method: "POST",
      body: payload,
    });
    window.location.href = data.role === "admin" ? "/admin/" : "/";
  } catch (err) {
    errorMsg.textContent = err.message;
  } finally {
    submitBtn.disabled = false;
  }
});
