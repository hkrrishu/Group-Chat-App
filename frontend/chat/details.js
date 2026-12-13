import {
  node,
  button,
  api,
  avatar,
  toast,
  dialog,
  confirmAction,
  upload,
} from "/shared.js";
import { identity, discover } from "./discovery.js";
export async function mediaLink(post) {
  const { url } = await api("/media/" + post.roomId + "/" + post.id);
  return url;
}
export function fileCard(post) {
  const wrap = node("div", "attachment");
  const open = button(
    post.fileName || "Download file",
    async () => {
      try {
        const url = await mediaLink(post);
        const a = node("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.click();
      } catch (e) {
        toast(e.message);
      }
    },
    "download",
    "btn download",
  );
  if (["image", "video"].includes(post.type)) {
    const view = node(post.type === "image" ? "img" : "video");
    view.alt = post.fileName;
    view.controls = true;
    view.preload = "metadata";
    const retry = button("Reload preview", load, "refresh-cw");
    retry.hidden = true;
    async function load() {
      try {
        retry.hidden = true;
        view.src = await mediaLink(post);
      } catch {
        retry.hidden = false;
      }
    }
    view.onerror = () => (retry.hidden = false);
    wrap.append(view, retry);
    load();
  }
  wrap.append(open);
  return wrap;
}
export async function details(room, account, refresh, search = false) {
  const d = dialog(search ? "Search messages" : "Conversation details");
  d.classList.add("drawer");
  d.dataset.room = room.id;
  const patch = async (body) => {
    try {
      await api("/group/" + room.id, "PATCH", body);
      d.close();
      await refresh();
    } catch (e) {
      toast(e.message);
    }
  };
  const name = node("div", "person");
  name.append(
    avatar(room),
    identity(
      room,
      room.peer
        ? room.peer.username
          ? "@" + room.peer.username
          : "Direct conversation"
        : "Group",
    ),
  );
  d.append(name);
  const input = node("input"),
    results = node("div", "results"),
    files = button(
      "Shared files",
      () => {
        clearTimeout(timer);
        input.value = "";
        lookup(true);
      },
      "paperclip",
    );
  input.type = "search";
  input.placeholder = "Search messages";
  input.setAttribute("aria-label", "Search messages");
  let controller, timer;
  async function lookup(media = false, before) {
    controller?.abort();
    const q = input.value.trim();
    if (!before) results.replaceChildren();
    if (!media && !q) return;
    controller = new AbortController();
    const { signal } = controller;
    const loading = node("div", "skeleton");
    results.append(loading);
    try {
      const data = await api(
        "/message/get?roomId=" +
          room.id +
          (media ? "&media=1" : "&search=" + encodeURIComponent(q)) +
          (before ? "&before=" + before : ""),
        "GET",
        null,
        signal,
      );
      if (signal.aborted) return;
      if (!data.posts.length)
        results.textContent = media
          ? "No shared files yet."
          : "No matching messages.";
      for (const m of [...data.posts].reverse()) {
        const n = node("div", "match");
        n.append(
          node("small", "muted", new Date(m.createdAt).toLocaleString()),
          node("p", null, m.message),
        );
        if (m.media) n.append(fileCard(m));
        results.append(n);
      }
      if (data.more)
        results.append(
          button("More", (e) => {
            e.currentTarget.remove();
            lookup(media, data.posts[0].id);
          }),
        );
    } catch (e) {
      if (!signal.aborted) results.textContent = e.message;
    } finally {
      loading.remove();
    }
  }
  input.oninput = () => {
    clearTimeout(timer);
    controller?.abort();
    timer = setTimeout(() => lookup(), 300);
  };
  d.addEventListener("close", () => {
    clearTimeout(timer);
    controller?.abort();
  });
  d.append(input, files, results);
  if (search) input.focus();
  const prefs = node("div", "actions");
  for (const [key, verb, symbol] of [
    ["pinned", "Pin", "pin"],
    ["muted", "Mute", "bell-off"],
    ["archived", "Archive", "archive"],
  ]) {
    const action = button(
      room[key] ? "Un" + verb.toLowerCase() : verb,
      async () => {
        try {
          await api("/message/" + room.id + "/preferences", "PATCH", {
            key,
            value: !room[key],
          });
          d.close();
          await refresh();
        } catch (e) {
          toast(e.message);
        }
      },
      symbol,
    );
    prefs.append(action);
  }
  d.append(prefs);
  if (!room.ownerId) {
    if (room.peer.status) d.append(node("b", null, room.peer.status));
    if (room.peer.bio) d.append(node("p", "muted", room.peer.bio));
    return;
  }
  const admin = room.ownerId === account.id;
  const loading = node("div", "skeleton");
  d.append(loading);
  try {
    const { members, description } = await api(
      "/message/" + room.id + "/details",
    );
    if (!d.open) return;
    if (admin) {
      const title = node("input"),
        bio = node("textarea");
      title.value = room.name;
      title.maxLength = 100;
      title.setAttribute("aria-label", "Group name");
      bio.placeholder = "Group description";
      bio.setAttribute("aria-label", "Group description");
      bio.maxLength = 280;
      bio.value = description || "";
      d.append(
        title,
        bio,
        button(
          "Save group",
          () =>
            patch({
              action: "update",
              name: title.value,
              description: bio.value,
            }),
          "check",
        ),
      );
      if (account.media) {
        const photo = node("input"),
          bar = node("progress");
        bar.hidden = true;
        bar.max = 100;
        photo.hidden = true;
        photo.type = "file";
        photo.accept = "image/png,image/jpeg,image/webp,image/gif";
        photo.onchange = async () => {
          if (!photo.files[0]) return;
          const body = new FormData();
          body.append("file", photo.files[0]);
          bar.hidden = false;
          try {
            await upload(
              "/media/avatar/" + room.id,
              body,
              (n) => (bar.value = n),
            );
            d.close();
            await refresh();
          } catch (e) {
            toast(e.message);
          } finally {
            bar.hidden = true;
          }
        };
        d.append(
          photo,
          button("Change group photo", () => photo.click(), "image-plus"),
          bar,
        );
        if (room.avatar)
          d.append(
            button("Remove photo", async () => {
              try {
                await api("/media/avatar/" + room.id, "DELETE");
                d.close();
                await refresh();
              } catch (e) {
                toast(e.message);
              }
            }),
          );
      }
      d.append(
        button(
          "Add member",
          () =>
            discover({
              room,
              mode: "add",
              complete: async () => {
                d.close();
                await refresh();
              },
            }),
          "user-plus",
        ),
      );
    } else if (description) d.append(node("p", "muted", description));
    const filter = node("input"),
      people = node("div", "members");
    filter.placeholder = "Find a member";
    filter.setAttribute("aria-label", "Find a member");
    filter.oninput = () => {
      for (const row of people.children)
        row.hidden = !row.textContent
          .toLowerCase()
          .includes(filter.value.toLowerCase());
    };
    d.append(node("h3", null, "Members · " + members.length), filter, people);
    for (const u of members) {
      const row = node("div", "person");
      row.append(
        avatar(u),
        identity(
          u,
          (u.username ? "@" + u.username : "") + (u.online ? " · Online" : ""),
        ),
      );
      if (u.id === room.ownerId) row.append(node("small", "accent", "Owner"));
      else if (admin)
        for (const [action, verb, symbol] of [
          ["transfer", "Transfer ownership to", "crown"],
          ["remove", "Remove", "user-minus"],
        ]) {
          row.append(
            button(
              verb + " " + u.name,
              async () => {
                if (
                  await confirmAction(
                    verb + " " + u.name + "?",
                    action === "transfer"
                      ? "You will become a regular member."
                      : "They will lose access to this group.",
                  )
                )
                  patch({ action, userId: u.id });
              },
              symbol,
              "square",
            ),
          );
        }
      people.append(row);
    }
    const action = admin ? "Delete group" : "Leave group";
    d.append(
      button(
        action,
        async () => {
          if (
            await confirmAction(
              action + "?",
              admin
                ? "The group will close for everyone. Its history will be retained but inaccessible."
                : "You will lose access to this group.",
              action,
            )
          )
            patch(
              admin
                ? { action: "delete", confirm: "DELETE" }
                : { action: "leave" },
            );
        },
        null,
        "btn danger",
      ),
    );
  } catch (e) {
    toast(e.message);
  } finally {
    loading.remove();
  }
}
