import {
  $,
  node,
  api,
  dialog,
  button,
  confirmAction,
  toast,
  avatar,
} from "/shared.js";
import { fileCard } from "./details.js";
const log = $("#log"),
  older = $("#older"),
  posts = $("#posts");
export const time = (value) =>
  new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
export function snippet(post) {
  return post.deletedAt
    ? "Message deleted"
    : post.message || post.fileName || "Attachment";
}
export function timeline(uid, room, onReply, onRead, resolve) {
  let controller,
    needsSync = false,
    busy = false,
    more = false,
    initialized = false,
    people = new Map(),
    unreadAt;
  const messages = new Map(),
    elements = new Map();
  function clear() {
    controller?.abort();
    controller = new AbortController();
    messages.clear();
    elements.clear();
    people.clear();
    busy = false;
    needsSync = false;
    more = false;
    initialized = false;
    unreadAt = Number(room()?.unread)
      ? Math.max(room().readId, room().baselineId)
      : null;
    posts.replaceChildren();
    older.replaceChildren();
    $("#jump").hidden = true;
  }
  const bottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 85;
  function read() {
    if (
      !initialized ||
      !bottom() ||
      !document.hasFocus() ||
      document.hidden ||
      !room()
    )
      return;
    $("#jump").hidden = true;
    const last = posts.lastElementChild?.dataset.id;
    if (last && Number(last) > room().readId) onRead(Number(last));
  }
  function scroll() {
    log.scrollTop = log.scrollHeight;
    read();
  }
  $("#jump").onclick = scroll;
  window.addEventListener("focus", read);
  document.addEventListener("visibilitychange", read);
  log.onscroll = () => {
    read();
    if (log.scrollTop < 55 && more && !busy) load("older");
  };
  function markReceipts() {
    const r = room();
    if (!r?.peer) return;
    for (const [id, item] of elements) {
      const n = $(".sentState", item);
      if (n)
        n.textContent =
          id <= r.peerRead
            ? "Read"
            : id <= r.peerDelivered
              ? "Delivered"
              : "Sent";
    }
  }
  function actions(m) {
    const d = dialog("Message actions");
    d.dataset.room = m.roomId;
    async function change(body) {
      try {
        const { post } = await api(
          "/message/" + m.roomId + "/" + m.id,
          "PATCH",
          body,
        );
        d.close();
        merge(post);
      } catch (e) {
        toast(e.message);
      }
    }
    const reactions = node("div", "actions");
    for (const emoji of ["❤️", "😂", "👍", "🔥", "🎉", "😮"])
      reactions.append(
        button(
          emoji,
          () => change({ action: "react", emoji }),
          null,
          "square reaction",
        ),
      );
    d.append(node("p", "quote", snippet(m)), reactions);
    d.append(
      button(
        "Reply",
        () => {
          d.close();
          onReply(m);
        },
        "reply",
      ),
    );
    if (m.message)
      d.append(
        button(
          "Copy text",
          async () => {
            try {
              await navigator.clipboard.writeText(m.message);
              d.close();
              toast("Copied");
            } catch {
              toast("Clipboard unavailable. Select the message text to copy.");
            }
          },
          "copy",
        ),
      );
    if (m.userId === uid) {
      d.append(
        button(
          "Edit",
          () => {
            const area = node("textarea");
            area.value = m.message;
            area.rows = 4;
            area.maxLength = 8000;
            area.setAttribute("aria-label", "Edit message");
            d.replaceChildren(
              d.firstChild,
              area,
              button(
                "Save edit",
                () => change({ action: "edit", message: area.value }),
                "check",
                "btn primary",
              ),
            );
            area.focus();
          },
          "pencil",
        ),
        button(
          "Delete message",
          async () => {
            if (
              await confirmAction(
                "Delete message?",
                "The message will be removed for everyone.",
                "Delete",
              )
            )
              change({ action: "delete" });
          },
          "trash-2",
          "btn danger",
        ),
      );
    }
  }
  function render(m) {
    const mine = m.userId === uid;
    const row = node("article", mine ? "post mine" : "post");
    row.dataset.id = m.id;
    const line = node("div", "postline");
    const bubble = node("div", "bubble");
    if (!mine && room().ownerId) {
      const sender = people.get(m.userId) || { name: "Former member" };
      line.append(avatar(sender));
      bubble.append(node("b", "author", sender.name));
    }
    if (m.deletedAt) bubble.append(node("i", null, "Message deleted"));
    else {
      if (m.replyId) {
        const target = messages.get(m.replyId);
        bubble.append(
          node(
            "div",
            "quote",
            target ? snippet(target) : "Reply to earlier message",
          ),
        );
      }
      if (m.media) {
        const card = fileCard(m);
        for (const media of card.querySelectorAll("img,video")) {
          const pin = bottom();
          media.addEventListener(
            media.tagName === "IMG" ? "load" : "loadedmetadata",
            () => {
              if (
                pin &&
                row.isConnected &&
                log.scrollTop + log.clientHeight + media.clientHeight + 85 >=
                  log.scrollHeight
              )
                scroll();
            },
            { once: true },
          );
        }
        bubble.append(card);
      }
      if (m.message) bubble.append(node("p", "messageText", m.message));
    }
    const meta = node(
      "span",
      "meta",
      (m.editedAt ? "Edited · " : "") + time(m.createdAt),
    );
    meta.title = new Date(m.createdAt).toLocaleString();
    if (mine && !m.deletedAt) meta.append(node("span", "sentState", "Sent"));
    bubble.append(meta);
    const reactions = Object.values(m.reactions || {});
    if (reactions.length)
      bubble.append(
        button(
          [...new Set(reactions)].join(" ") + " " + reactions.length,
          () => actions(m),
          null,
          "reactions",
        ),
      );
    line.append(bubble);
    if (!m.deletedAt)
      line.append(
        button("Message actions", () => actions(m), "ellipsis", "square more"),
      );
    row.append(line);
    return row;
  }
  function merge(m, live = false, defer = false) {
    if (room()?.id !== m.roomId) return;
    resolve(m);
    if (m.author) people.set(m.userId, m.author);
    if (!older.childElementCount) older.textContent = "";
    if (messages.get(m.id)?.revision >= m.revision) return;
    const stick = bottom(),
      isNew = !messages.has(m.id);
    messages.set(m.id, m);
    elements.get(m.id)?.remove();
    const row = render(m);
    elements.set(m.id, row);
    if (isNew && live) row.classList.add("incoming");
    if (!isNew)
      for (const other of messages.values())
        if (other.replyId === m.id) {
          const quote = $(".quote", elements.get(other.id));
          if (quote) quote.textContent = snippet(m);
        }
    if (!defer) {
      layout();
      if (stick || (m.userId === uid && isNew)) scroll();
      else if (isNew && live) $("#jump").hidden = false;
    }
  }
  function layout() {
    let prev,
      shown = false;
    let cursor = posts.firstElementChild;
    for (const m of [...messages.values()].sort((a, b) => a.id - b.id)) {
      const row = elements.get(m.id);
      if (m.replyId && messages.has(m.replyId))
        $(".quote", row).textContent = snippet(messages.get(m.replyId));
      const day = new Date(m.createdAt).toLocaleDateString([], {
        dateStyle: "medium",
      });
      const same =
        prev &&
        new Date(prev.createdAt).toLocaleDateString([], {
          dateStyle: "medium",
        }) === day;
      const unread =
        !shown && unreadAt != null && m.id > unreadAt && m.userId !== uid;
      if (unread) shown = true;
      const divider = [!same ? day : "", unread ? "Unread messages" : ""]
        .filter(Boolean)
        .join(" · ");
      if (divider) row.dataset.divider = divider;
      else delete row.dataset.divider;
      row.classList.toggle(
        "grouped",
        !!(
          same &&
          !unread &&
          prev.userId === m.userId &&
          new Date(m.createdAt) - new Date(prev.createdAt) < 300000
        ),
      );
      if (row !== cursor) posts.insertBefore(row, cursor);
      cursor = row.nextElementSibling;
      prev = m;
    }
    markReceipts();
  }
  async function load(mode = "initial") {
    if (!room()) return;
    if (busy) {
      if (mode === "recover") needsSync = true;
      return;
    }
    if (!initialized) mode = "initial";
    const { signal } = controller,
      r = room();
    busy = true;
    older.replaceChildren(node("div", "skeleton"));
    let after =
      mode === "recover" ? Number(posts.lastElementChild?.dataset.id) : 0;
    try {
      if (r.ownerId && mode !== "older") {
        const { members } = await api(
          "/message/" + r.id + "/details",
          "GET",
          null,
          signal,
        );
        if (signal.aborted) return;
        people = new Map(members.map((u) => [u.id, u]));
        for (const [id, m] of messages)
          if (m.userId !== uid) {
            const el = elements.get(id);
            const author = $(".author", el);
            if (author)
              author.textContent =
                people.get(m.userId)?.name || "Former member";
          }
      }
      const before =
        mode === "older" ? Number(posts.firstElementChild?.dataset.id) : 0;
      // On reconnect revalidate the loaded range, including edits/deletions.
      if (after)
        after = Math.max(0, Number(posts.firstElementChild.dataset.id) - 1);
      let forward = mode === "recover" && messages.size > 0;
      do {
        const url =
          "/message/get?roomId=" +
          r.id +
          (before ? "&before=" + before : forward ? "&after=" + after : "");
        const data = await api(url, "GET", null, signal);
        if (signal.aborted) return;
        for (const author of data.authors) people.set(author.id, author);
        if (!forward) more = data.more;
        const anchor = posts.firstElementChild,
          top = anchor?.getBoundingClientRect().top;
        const stick = bottom();
        for (const m of data.posts) merge(m, false, true);
        layout();
        if (before && anchor)
          log.scrollTop += anchor.getBoundingClientRect().top - top;
        else if (stick || mode === "initial") log.scrollTop = log.scrollHeight;
        forward = forward && data.more;
        after = data.posts.at(-1)?.id;
      } while (forward);
      initialized = true;
      older.replaceChildren();
      if (more)
        older.append(
          button(
            "Load earlier messages",
            () => load("older"),
            "chevron-up",
            "link",
          ),
        );
      else if (!messages.size)
        older.textContent = "No messages yet. Say hello.";
      read();
    } catch (e) {
      if (!signal.aborted)
        older.replaceChildren(
          button(e.message + " Retry", () => load(mode), "refresh-cw", "link"),
        );
    } finally {
      if (!signal.aborted) {
        busy = false;
        if (needsSync) {
          needsSync = false;
          load("recover");
        }
      }
    }
  }
  return { clear, load, merge, markReceipts, read, scroll };
}
