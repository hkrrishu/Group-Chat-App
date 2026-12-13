import {
  $,
  all,
  api,
  upload,
  node,
  avatar,
  availability,
  passwordControls,
  login,
  workspace,
  requireSession,
  toast,
  dialog,
  button,
  logout,
  confirmAction,
} from "/shared.js";
const current = await requireSession();
if (current) init(current);
function init({ user, media }) {
  const form = $("#info"),
    fields = form.elements,
    file = $("#file"),
    error = $("#error"),
    save = $("#save");
  const setup = !user.username;
  let dirty = false,
    choice,
    previewUrl;
  $("#loader").remove();
  $("#contents").hidden = false;
  $("#setup").hidden = !setup;
  $("#back").hidden = setup;
  $("#email").textContent = user.email;
  $("#phone").textContent = user.phone;
  for (const key of ["name", "username", "bio", "status"])
    fields[key].value = user[key] || "";
  for (const input of all("input[type=checkbox]"))
    input.checked = user.settings[input.name] ?? user[input.name];
  const savedHandle = availability(
    fields.username,
    $("#availability"),
    user.username,
  );
  passwordControls($("#security"));
  const preview = () => {
    const name = fields.name.value.trim() || user.name;
    $("#preview").textContent = name;
    $("#handle").textContent = "@" + fields.username.value.toLowerCase();
    $("#photo").replaceChildren(
      avatar({ name, avatar: choice === undefined ? user.avatar : previewUrl }),
    );
    $("#remove").hidden = !user.avatar && !choice;
  };
  preview();
  $("#pick").onclick = () => file.click();
  if (!media) {
    $("#pick").hidden = true;
    $("#photoNote").textContent = "Image uploads are unavailable.";
  }
  file.onchange = () => {
    const image = file.files[0];
    file.value = "";
    if (!image) return;
    if (
      image.size > 4194304 ||
      !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
        image.type,
      )
    ) {
      toast("Select a JPEG, PNG, WebP or GIF up to 4 MB.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    choice = image;
    previewUrl = URL.createObjectURL(image);
    dirty = true;
    preview();
  };
  $("#remove").onclick = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    choice = user.avatar ? null : undefined;
    dirty = true;
    preview();
  };
  form.oninput = (e) => {
    if (e.target !== file) {
      dirty = true;
      preview();
    }
  };
  window.addEventListener("beforeunload", (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  fields.desktop.onchange = async (e) => {
    if (!e.target.checked) return;
    if (
      !("Notification" in window) ||
      (await Notification.requestPermission()) !== "granted"
    ) {
      fields.desktop.checked = false;
      $("#permission").textContent =
        "Enable notifications for this site in browser settings first.";
    }
  };
  async function tab(key) {
    if (
      !["privacy", "notifications", "security", "account"].includes(key) ||
      setup
    )
      key = "account";
    for (const btn of all("[data-tab]")) {
      const active = btn.dataset.tab === key;
      btn.hidden = setup && !active;
      btn.classList.toggle("active", active);
      $("#" + btn.dataset.tab).hidden = !active;
    }
    form.hidden = key === "security";
    if (form.hidden) {
      const box = $("#sessions");
      try {
        const { sessions } = await api("/user/sessions");
        box.replaceChildren(
          ...sessions.map((s) =>
            node(
              "p",
              null,
              (s.current ? "This browser · " : "") +
                "Expires " +
                new Date(s.expiresAt).toLocaleString() +
                " · " +
                s.device,
            ),
          ),
        );
      } catch (e) {
        box.textContent = e.message;
      }
    }
  }
  for (const btn of all("[data-tab]")) btn.onclick = () => tab(btn.dataset.tab);
  tab(location.hash.slice(1));
  form.addEventListener("invalid", () => tab("account"), true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    const values = Object.fromEntries(new FormData(form));
    values.settings = {};
    for (const i of all("input[type=checkbox]")) {
      delete values[i.name];
      if (i.name.startsWith("discover")) values[i.name] = i.checked;
      else values.settings[i.name] = i.checked;
    }
    save.disabled = true;
    save.classList.add("loading");
    error.textContent = "";
    const bar = $("progress");
    form.inert = true;
    try {
      user = (await api("/user/me", "PATCH", values)).user;
      savedHandle(user.username);
      if (choice === null) await api("/media/avatar", "DELETE");
      if (choice) {
        const data = new FormData();
        data.append("file", choice);
        bar.hidden = false;
        await upload("/media/avatar", data, (n) => (bar.value = n));
      }
      dirty = false;
      if (setup) {
        location.replace(workspace);
        return;
      }
      fields.username.value = user.username;
      savedHandle(user.username);
      if (choice !== undefined) {
        user = (await api("/user/me")).user;
        choice = undefined;
        preview();
      }
      toast("Changes saved");
    } catch (e) {
      error.textContent = e.message;
    } finally {
      save.disabled = false;
      form.inert = false;
      save.classList.remove("loading");
      bar.hidden = true;
    }
  };
  $("#logout").onclick = async () => {
    if (
      !dirty ||
      (await confirmAction(
        "Discard changes?",
        "Your unsaved changes will be lost.",
        "Log out",
      ))
    ) {
      dirty = false;
      logout();
    }
  };
  $("#all").onclick = async () => {
    if (
      await confirmAction(
        "Log out everywhere?",
        "All open sessions will end.",
        "Log out",
      )
    ) {
      dirty = false;
      logout(true);
    }
  };
  $("#password").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target,
      btn = $("button.btn", f);
    btn.disabled = true;
    try {
      await api("/user/password", "POST", Object.fromEntries(new FormData(f)));
      dirty = false;
      location.replace(login);
    } catch (e) {
      toast(e.message);
    } finally {
      btn.disabled = false;
    }
  };
  $("#delete").onclick = () => {
    const d = dialog("Delete your account?");
    const f = node("form", "stack");
    f.method = "post";
    for (const [name, text, type] of [
      ["confirm", "Type DELETE to confirm", "text"],
      ["currentPassword", "Current password", "password"],
    ]) {
      const label = node("label", null, text),
        input = node("input");
      input.required = true;
      input.name = name;
      input.type = type;
      input.autocomplete =
        name === "currentPassword" ? "current-password" : "off";
      label.append(input);
      f.append(label);
    }
    const btn = button("Delete permanently", null, null, "btn danger");
    btn.type = "submit";
    f.append(btn);
    d.append(f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        await api("/user/me", "DELETE", Object.fromEntries(new FormData(f)));
        dirty = false;
        location.replace("/");
      } catch (e) {
        toast(e.message);
        btn.disabled = false;
      }
    };
  };
}
