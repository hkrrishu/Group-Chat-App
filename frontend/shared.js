const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
export { $, all };
export const workspace = "/chat/chat.html",
  login = "/login/login.html",
  profile = "/profile/";
for (const key of ["token", "email", "userId", "otherUserEmail", "roomName"])
  localStorage.removeItem(key);
export function node(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
export function icon(name) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(n.namespaceURI, "use");
  use.setAttribute("href", "/icons.svg#" + name);
  n.append(use);
  n.classList.add("ico");
  n.setAttribute("aria-hidden", "true");
  return n;
}
export function hydrate(root = document) {
  for (const n of all("[data-icon]", root)) {
    n.prepend(icon(n.dataset.icon));
    n.removeAttribute("data-icon");
  }
}
export function button(label, fn, symbol, cls = "btn") {
  const n = node("button", cls);
  n.type = "button";
  n.title = label;
  n.setAttribute("aria-label", label);
  if (symbol) n.append(icon(symbol));
  if (!cls.includes("square")) n.append(label);
  n.onclick = fn;
  return n;
}
const avatarUrls = new Map();
function loadAvatar(path) {
  if (path.startsWith("blob:")) return Promise.resolve(path);
  if (!avatarUrls.has(path)) {
    if (avatarUrls.size >= 300)
      avatarUrls.delete(avatarUrls.keys().next().value);
    const url = api(path).then((r) => r.url);
    avatarUrls.set(path, url);
    setTimeout(() => {
      if (avatarUrls.get(path) === url) avatarUrls.delete(path);
    }, 240000);
  }
  return avatarUrls.get(path);
}
export function avatar(person) {
  const n = node("span", "avatar");
  const initials = person.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join("")
    .toUpperCase();
  n.textContent = initials;
  n.dataset.hue = String(
    [...person.name].reduce((s, c) => s + c.charCodeAt(0), 0) % 5,
  );
  if (person.avatar) {
    const img = node("img");
    img.alt = "";
    loadAvatar(person.avatar)
      .then((url) => {
        img.src = url;
      })
      .catch(() => {
        avatarUrls.delete(person.avatar);
        img.remove();
      });
    img.onerror = () => img.remove();
    n.append(img);
  }
  return n;
}
let account;
export function toast(message) {
  const root = $("dialog[open]") || document.body;
  const old = $(".toast");
  old?.remove();
  const n = node("div", "toast", message);
  n.role = "status";
  root.append(n);
  setTimeout(() => n.remove(), 4500);
}
let leaving = false;
export function expire() {
  if (leaving) return;
  leaving = true;
  document.body.replaceChildren();
  location.replace(login + "?expired=1");
}
export async function api(url, method = "GET", body, signal) {
  const timeout = AbortSignal.timeout(22000);
  let result, response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        "X-NexChat": "1",
        ...(account ? { "X-Account": String(account) } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body && JSON.stringify(body),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    result = await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw Error(
      timeout.aborted
        ? "Request timed out. Please retry."
        : "Unable to reach NexChat. Check your connection.",
      { cause: e },
    );
  }
  if (!response.ok) {
    if (account && response.status === 401) expire();
    throw Object.assign(Error(result.message || "Please try again."), {
      status: response.status,
    });
  }
  return result;
}
export async function session() {
  const data = await api("/user/me");
  if (account && data.user.id !== account) expire();
  account = data.user.id;
  return data;
}
export async function requireSession() {
  try {
    const data = await session();
    if (!data.user.username && !location.pathname.startsWith(profile)) {
      location.replace(profile + "?setup=1");
      return;
    }
    return data;
  } catch (e) {
    if (e.status === 401) {
      expire();
      return;
    }
    const box = node("main", "offline");
    box.append(
      node("h2", null, e.message),
      button("Retry", () => location.reload(), "refresh-cw"),
    );
    document.body.replaceChildren(box);
  }
}
export function upload(url, body, progress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = 90000;
    xhr.setRequestHeader("X-NexChat", "1");
    xhr.setRequestHeader("X-Account", account);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total));
    };
    xhr.onload = () => {
      if (xhr.status === 401) expire();
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response);
      else reject(Error(xhr.response?.message || "File upload failed."));
    };
    xhr.onerror = xhr.ontimeout = () =>
      reject(Error("Upload interrupted. Please retry."));
    xhr.onabort = () => reject(Error("Upload cancelled."));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}
export function dialog(title) {
  const d = node("dialog", "panel");
  d.setAttribute("aria-label", title);
  const top = node("div", "line");
  top.append(
    node("h2", null, title),
    button("Close", () => d.close(), "x", "square"),
  );
  d.append(top);
  d.addEventListener("close", () => d.remove(), { once: true });
  document.body.append(d);
  d.showModal();
  return d;
}
export function confirmAction(title, text, ok = "Confirm") {
  return new Promise((resolve) => {
    const d = dialog(title);
    const actions = node("div", "actions");
    actions.append(
      button("Cancel", () => d.close()),
      button(ok, () => d.close("ok"), null, "btn danger"),
    );
    d.append(node("p", "muted", text), actions);
    d.onclose = () => resolve(d.returnValue === "ok");
  });
}
export async function logout(all = false) {
  if (leaving) return;
  leaving = true;
  try {
    await api("/user/logout", "POST", { all });
    location.replace(login);
  } catch (e) {
    leaving = false;
    if (e.status === 401) expire();
    else toast(e.message);
  }
}
export function availability(input, status, original = "") {
  let timer, controller;
  function check() {
    clearTimeout(timer);
    controller?.abort();
    const v = input.value.toLowerCase();
    status.dataset.state = "";
    if (!v || v === original) {
      status.textContent = "";
      return;
    }
    if (!/^[a-z0-9_.]{3,24}$/.test(v)) {
      status.textContent = "Use 3–24 letters, digits, periods or underscores.";
      return;
    }
    status.dataset.state = "pending";
    status.textContent = "Checking username…";
    controller = new AbortController();
    const { signal } = controller;
    timer = setTimeout(async () => {
      try {
        const { available } = await api(
          "/user/username-available?username=" + encodeURIComponent(v),
          "GET",
          null,
          signal,
        );
        if (signal.aborted) return;
        status.dataset.state = available ? "good" : "bad";
        status.textContent = available
          ? "@" + v + " is available"
          : "Username already in use.";
      } catch (e) {
        if (!signal.aborted) {
          status.dataset.state = "bad";
          status.textContent = e.message;
        }
      }
    }, 350);
  }
  input.addEventListener("input", check);
  return (handle) => {
    original = handle;
    check();
  };
}
export function passwordControls(root) {
  for (const input of all("input[type=password]", root)) {
    const btn = button(
      "Show password",
      () => {
        input.type = input.type === "password" ? "text" : "password";
        btn.title =
          input.type === "password" ? "Show password" : "Hide password";
        btn.setAttribute("aria-label", btn.title);
        btn.replaceChildren(
          icon(input.type === "password" ? "eye" : "eye-off"),
        );
      },
      "eye",
      "square reveal",
    );
    input.parentNode.append(btn);
  }
}
export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export function observe(node, callback) {
  const observer = new IntersectionObserver(([entry]) =>
    callback(entry.isIntersecting),
  );
  observer.observe(node);
  return observer;
}
hydrate();
document.addEventListener("visibilitychange", () =>
  document.documentElement.classList.toggle("paused", document.hidden),
);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
