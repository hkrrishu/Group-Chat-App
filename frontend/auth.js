import {
  $,
  api,
  availability,
  passwordControls,
  workspace,
  login,
  profile,
} from "./shared.js";
import { aurora } from "./aurora.js";
export function auth(signup) {
  aurora($("canvas"));
  const form = $("form"),
    submit = $("button[type=submit]"),
    error = $("#error"),
    status = $("#status");
  passwordControls(form);
  const params = new URLSearchParams(location.search);
  if (!signup && params.has("expired"))
    status.textContent = "Your session ended. Sign in to continue.";
  if (!signup && params.has("created")) {
    status.dataset.state = "good";
    status.textContent = "Account created. Sign in to start chatting.";
  }
  if (signup) {
    availability(form.elements.username, $("#availability"));
    form.elements.password.oninput = (e) => {
      const v = e.target.value;
      const score = !v
        ? 0
        : v.trim().length < 8
          ? 1
          : 2 +
            Number(v.length >= 14) +
            Number(/[^a-zA-Z]/.test(v) && /[a-zA-Z]/.test(v));
      $("meter").value = score;
      $("#rating").textContent = [
        "8 characters minimum",
        "Too short",
        "Fair",
        "Good",
        "Strong",
      ][score];
    };
  }
  form.oninput = () => (error.textContent = "");
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const { confirm, ...body } = Object.fromEntries(new FormData(form));
    if (signup && confirm !== body.password) {
      error.textContent = "Passwords do not match.";
      form.elements.confirm.focus();
      return;
    }
    submit.disabled = true;
    submit.classList.add("loading");
    error.textContent = "";
    try {
      const { user } = await api(
        signup ? "/user/signup" : "/user/login",
        "POST",
        body,
      );
      location.replace(
        signup
          ? login + "?created=1"
          : user.username
            ? workspace
            : profile + "?setup=1",
      );
    } catch (e) {
      error.textContent = e.message;
      submit.disabled = false;
      submit.classList.remove("loading");
    }
  };
}
