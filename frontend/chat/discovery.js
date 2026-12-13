import { $, api, dialog, node, button, avatar, toast } from "/shared.js";
export function identity(person, detail) {
  const name = node("span", "names");
  name.append(
    node("b", null, person.name),
    node(
      "small",
      "muted",
      detail ?? (person.username ? "@" + person.username : ""),
    ),
  );
  return name;
}
export function discover({ mode = "direct", room, complete }) {
  const group = mode === "group";
  const d = dialog(
    group ? "Create group" : room ? "Add members" : "Find someone",
  );
  const selected = new Map();
  const name = node("input"),
    input = node("input"),
    list = node("div", "results"),
    chips = node("div", "actions");
  const create = button("Create group", submit, "users", "btn primary");
  create.disabled = true;
  if (group) {
    name.placeholder = "Group name";
    name.maxLength = 100;
    name.setAttribute("aria-label", "Group name");
    d.append(name, chips);
  }
  input.placeholder = "Name, @username, email or phone";
  input.type = "search";
  input.setAttribute("aria-label", "Search people");
  list.role = "status";
  list.textContent =
    "Enter at least two characters. Contact searches require an exact match and permission.";
  d.append(input, list);
  if (group) d.append(create);
  (group ? name : input).focus();
  let timer,
    controller,
    busy = false;
  d.addEventListener("close", () => {
    clearTimeout(timer);
    controller?.abort();
  });
  async function finish(path, body, method = "POST") {
    if (busy) return;
    busy = true;
    d.inert = true;
    try {
      const result = await api(path, method, body);
      d.close();
      await complete(result.roomId || room.id);
    } catch (e) {
      d.inert = false;
      toast(e.message);
    } finally {
      busy = false;
    }
  }
  function submit() {
    if (!name.value.trim()) {
      name.focus();
      toast("Enter a group name.");
      return;
    }
    finish("/group/create", {
      name: name.value,
      members: [...selected.keys()],
    });
  }
  function pick(u) {
    if (room)
      return finish(
        "/group/" + room.id,
        { action: "add", userId: u.id },
        "PATCH",
      );
    if (!group) return finish("/message/direct", { userId: u.id });
    if (selected.has(u.id)) return;
    selected.set(u.id, u);
    const chip = button(
      "@" + u.username,
      () => {
        selected.delete(u.id);
        chip.remove();
        create.disabled = !selected.size;
        input.focus();
      },
      "x",
      "btn chip",
    );
    chip.setAttribute("aria-label", "Remove " + u.name);
    chips.append(chip);
    create.disabled = false;
    input.value = "";
    list.replaceChildren();
    input.focus();
  }
  input.oninput = () => {
    clearTimeout(timer);
    controller?.abort();
    const q = input.value.trim();
    if (q.length < 2) {
      list.textContent = "Enter at least two characters.";
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    list.replaceChildren(node("div", "skeleton"));
    timer = setTimeout(async () => {
      try {
        const { users } = await api(
          "/user/find?q=" + encodeURIComponent(q),
          "GET",
          null,
          signal,
        );
        if (signal.aborted) return;
        list.replaceChildren();
        for (const u of users) {
          const item = button(
            (mode === "direct" ? "Message " : "Add ") + u.name,
            () => pick(u),
            null,
            "result",
          );
          item.replaceChildren(
            avatar(u),
            identity(
              u,
              (u.username ? "@" + u.username : "") +
                (u.bio ? " · " + u.bio : ""),
            ),
            node("span", "accent", mode === "direct" ? "Chat" : "Add"),
          );
          list.append(item);
        }
        if (!users.length) list.textContent = "No matching people found.";
      } catch (e) {
        if (!signal.aborted) list.textContent = e.message;
      }
    }, 290);
  };
  d.onkeydown = (e) => {
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      $("button", list)?.click();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [input, ...list.querySelectorAll("button")];
      items[
        (items.indexOf(document.activeElement) +
          (e.key === "ArrowDown" ? 1 : -1) +
          items.length) %
          items.length
      ].focus();
    }
  };
}
