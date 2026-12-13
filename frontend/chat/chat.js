import {
  $,
  all,
  node,
  api,
  avatar,
  button,
  icon,
  logout,
  session,
  requireSession,
  toast,
} from "/shared.js";
import { discover, identity } from "./discovery.js";
import { details } from "./details.js";
import { realtime, notifications } from "./socket.js";
import { composer } from "./composer.js";
import { timeline, time } from "./timeline.js";
const account = await requireSession();
if (account) init(account);
function init(account) {
  const uid = account.user.id,
    list = $("#list"),
    filter = $("#filter"),
    status = $("#connection");
  const notify = notifications();
  let rooms = [],
    selected,
    kind = "all",
    request = 0,
    latest,
    connected = false,
    timer,
    readPending = 0;
  const typing = new Map();
  const room = () => rooms.find((r) => r.id === selected);
  const feed = timeline(
    uid,
    room,
    (m) => editor.reply(m),
    markRead,
    (m) => editor.resolve(m),
  );
  const editor = composer(
    account,
    () => selected,
    (...args) => emit(...args),
    feed.merge,
    feed.scroll,
    schedule,
  );
  function render() {
    const query = filter.value.trim().toLowerCase();
    const matches = rooms.filter(
      (r) =>
        (kind === "archived" ? r.archived : !r.archived) &&
        (kind !== "groups" || r.ownerId) &&
        (kind !== "direct" || !r.ownerId) &&
        (kind !== "unread" || +r.unread) &&
        [r.name, r.peer?.username, r.preview, r.fileName].some((s) =>
          s?.toLowerCase().includes(query.replace(/^@/, "")),
        ),
    );
    list.replaceChildren();
    for (const r of matches) {
      const b = button(r.name, () => open(r.id), null, "threadItem");
      b.classList.toggle("selected", r.id === selected);
      const face = node("div", "face");
      face.append(avatar(r));
      if (r.peer?.online) face.classList.add("online");
      if (r.ownerId) face.classList.add("group");
      const info = node("span", "names"),
        top = node("span", "line"),
        foot = node("span", "line");
      const name = node("b", null, r.name);
      if (r.ownerId) name.prepend(icon("users"));
      top.append(name);
      if (r.lastId) {
        const date = new Date(r.lastAt);
        const stamp = node(
          "small",
          null,
          date.toDateString() === new Date().toDateString()
            ? time(date)
            : date.toLocaleDateString([], { month: "short", day: "numeric" }),
        );
        stamp.title = date.toLocaleString();
        top.append(stamp);
      }
      const preview = r.removed
        ? "Message deleted"
        : r.preview || r.fileName || "No messages yet";
      foot.append(
        node("small", null, (r.sender === uid ? "You: " : "") + preview),
      );
      if (r.pinned) foot.append(icon("pin"));
      if (r.muted) foot.append(icon("bell-off"));
      if (+r.unread) foot.append(node("span", "count", r.unread));
      info.append(top, foot);
      b.replaceChildren(face, info);
      list.append(b);
    }
    if (!matches.length) {
      const empty = node("div", "none");
      empty.append(
        icon(query ? "search" : "messages-square"),
        node(
          "b",
          null,
          query
            ? "No matches"
            : kind === "all"
              ? "Your inbox is clear"
              : "Nothing here yet",
        ),
      );
      if (kind !== "archived" && kind !== "unread")
        empty.append(
          button(
            kind === "groups" ? "Create group" : "Find someone",
            () => find(kind === "groups"),
            "plus",
            "link",
          ),
        );
      if (!rooms.length && !query && kind === "all") {
        empty.classList.add("welcome");
        empty.append(
          button("Create group", () => find(true), "users", "link mobileGroup"),
        );
      }
      list.append(empty);
    }
  }
  function header() {
    const r = room();
    if (!r) return;
    const p = r.peer;
    const sub = r.ownerId
      ? "Group conversation"
      : [
          p.username ? "@" + p.username : "",
          p.online
            ? "Online"
            : p.lastSeen
              ? "Last seen " + new Date(p.lastSeen).toLocaleString()
              : "",
        ]
          .filter(Boolean)
          .join(" · ");
    const face = node("span", p?.online ? "face online" : "face");
    face.append(avatar(r));
    $("#identity").replaceChildren(face, identity(r, sub));
    $("#composer").hidden = !!p?.deleted;
    feed.markReceipts();
  }
  function choose(next, reset = false) {
    kind = next;
    $("#title").textContent =
      {
        archived: "Archived",
        groups: "Groups",
        direct: "Direct",
        unread: "Unread",
      }[next] || "Messages";
    all("[data-kind]").forEach((b) => {
      b.classList.toggle("active", b.dataset.kind === kind);
      b.setAttribute("aria-pressed", b.dataset.kind === kind);
    });
    if (reset) filter.value = "";
    render();
  }
  function open(key, push = true) {
    if (key && !rooms.some((r) => r.id === key)) return;
    if (push && location.hash.slice(1) !== (key || ""))
      history.pushState(null, "", key ? "#" + key : location.pathname);
    document.body.classList.toggle("opened", !!key);
    if (selected === key && key) return;
    for (const v of typing.values()) clearTimeout(v.timer);
    typing.clear();
    $("#writing").replaceChildren();
    selected = key;
    readPending = 0;
    $("#thread").hidden = !key;
    $("#empty").hidden = !!key;
    feed.clear();
    editor.select(key);
    render();
    if (key && !matchMedia("(prefers-reduced-motion:reduce)").matches)
      $("#log").animate(
        [
          { opacity: 0.5, transform: "translateY(6px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 200 },
      );
    if (!key) return;
    header();
    feed.load();
  }
  window.onpopstate = () => {
    const key = location.hash.slice(1);
    open(rooms.some((r) => r.id === key) ? key : null, false);
  };
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch((e) => toast(e.message)), 120);
  }
  function refresh() {
    latest = fetchRooms();
    return latest;
  }
  async function fetchRooms() {
    const seq = ++request,
      items = new Map();
    let offset = 0;
    while (true) {
      const result = await api("/message/conversations?offset=" + offset);
      if (seq !== request) return latest;
      result.rooms.forEach((r) => items.set(r.id, r));
      if (!result.more) break;
      offset += 100;
    }
    for (const r of rooms)
      if (!items.has(r.id)) {
        editor.forget(r.id);
        all("dialog[data-room]").forEach((d) => {
          if (d.dataset.room === r.id) d.close();
        });
      }
    rooms = [...items.values()];
    if (selected && !room()) open(null);
    render();
    header();
    if (connected)
      for (const r of rooms)
        if (
          r.peer &&
          r.lastId &&
          r.lastId > r.readId &&
          r.sender !== uid &&
          r.lastId > r.deliveredId
        )
          emit("receipt", {
            roomId: r.id,
            id: r.lastId,
            kind: "delivered",
          }).catch(() => {});
    if (!selected && items.has(location.hash.slice(1)))
      open(location.hash.slice(1), false);
    $("#empty").hidden = !!selected;
  }
  async function markRead(id) {
    if (!connected || !selected || id <= readPending) return;
    const key = selected;
    readPending = id;
    try {
      await emit("receipt", { roomId: key, id, kind: "read" });
    } catch {
      if (selected === key) readPending = 0;
    }
  }
  function receipt(data) {
    const r = rooms.find((r) => r.id === data.roomId);
    if (!r) return;
    if (data.userId === uid) {
      r.deliveredId = Math.max(r.deliveredId, data.id);
      if (data.kind === "read") {
        r.readId = Math.max(r.readId, data.id);
        if (r.readId >= r.lastId) r.unread = 0;
        render();
        schedule();
      }
    } else {
      r.peerDelivered = Math.max(r.peerDelivered, data.id);
      if (data.kind === "read") r.peerRead = Math.max(r.peerRead, data.id);
      feed.markReceipts();
    }
  }
  function writing({ roomId, userId, name, active }) {
    if (roomId !== selected) return;
    clearTimeout(typing.get(userId)?.timer);
    typing.delete(userId);
    if (active)
      typing.set(userId, {
        name,
        timer: setTimeout(
          () => writing({ roomId, userId, active: false }),
          4500,
        ),
      });
    const n = $("#writing");
    n.replaceChildren();
    if (typing.size) {
      n.append(
        node("span", "dots", "•••"),
        [...typing.values()]
          .map((v) => v.name)
          .slice(0, 2)
          .join(", ") +
          (typing.size > 1 ? " are" : " is") +
          " typing",
      );
    }
  }
  async function sync() {
    try {
      const data = await session();
      Object.assign(account, data);
      $("#me").replaceChildren(avatar(account.user));
      await refresh();
    } catch (e) {
      toast(e.message);
    }
  }
  function disconnected() {
    connected = false;
    status.textContent = "Offline · Reconnecting…";
    status.classList.remove("live");
  }
  const emit = realtime(account.user, {
    connect: async () => {
      connected = true;
      status.textContent = "Connected";
      status.classList.add("live");
      readPending = 0;
      const key = selected;
      await sync();
      if (key && key === selected) feed.load("recover");
    },
    disconnect: disconnected,
    refresh: sync,
    presence: (data) => {
      const r = rooms.find((r) => r.peer?.id === data.id);
      if (r) {
        Object.assign(r.peer, data);
        render();
        header();
      }
    },
    typing: writing,
    receipt,
    post: (m) => {
      writing({ ...m, active: false });
      const r = rooms.find((r) => r.id === m.roomId);
      editor.resolve(m);
      feed.merge(m, true);
      if (r && m.userId !== uid && (m.roomId !== selected || document.hidden))
        notify(account.user.settings, r);
      schedule();
    },
    changed: (m) => {
      editor.changed(m);
      feed.merge(m);
      schedule();
    },
  });
  function find(group) {
    discover({
      mode: group ? "group" : "direct",
      complete: async (key) => {
        await refresh();
        choose(
          rooms.find((r) => r.id === key)?.archived ? "archived" : "all",
          true,
        );
        open(key);
      },
    });
  }
  all("[data-kind]").forEach(
    (btn) => (btn.onclick = () => choose(btn.dataset.kind, true)),
  );
  all("[data-find]").forEach((btn) => (btn.onclick = () => find(false)));
  all("[data-new]").forEach((btn) => (btn.onclick = () => find(true)));
  filter.oninput = render;
  $("#logout").onclick = () => logout();
  $("#back").onclick = () => open(null);
  $("#identity").onclick = $("#details").onclick = () =>
    details(room(), { ...account.user, media: account.media }, refresh);
  $("#search").onclick = () => details(room(), account.user, refresh, true);
  $("#me").replaceChildren(avatar(account.user));
  const resize = () => {
    const log = $("#log");
    const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 85;
    document.documentElement.style.setProperty(
      "--height",
      (window.visualViewport?.height || innerHeight) + "px",
    );
    if (follow && selected) requestAnimationFrame(feed.scroll);
  };
  window.visualViewport?.addEventListener("resize", resize);
  resize();
  refresh().catch((e) =>
    list.replaceChildren(button(e.message + " Retry", sync, "refresh-cw")),
  );
}
