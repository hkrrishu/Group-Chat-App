import { $, node, button, dialog, toast, upload } from "/shared.js";
import { intelligence } from "./intelligence.js";
import { snippet } from "./timeline.js";
export function composer(account, current, emit, merge, scroll, refresh) {
  const drafts = new Map(),
    pending = new Map();
  const draft = $("#draft"),
    file = $("#file"),
    form = $("#composer"),
    context = $("#context"),
    box = $("#outbox");
  let key,
    typingTimer,
    lastTyping = 0,
    previewUrl;
  const model = () => drafts.get(key);
  function size() {
    draft.style.height = "auto";
    draft.style.height = Math.min(draft.scrollHeight, 135) + "px";
  }
  function text(value) {
    draft.value = value;
    model().text = value;
    size();
  }
  const ai = intelligence(() => key, text, account.ai);
  function stopTyping() {
    clearTimeout(typingTimer);
    if (key && lastTyping)
      emit("typing", { roomId: key, active: false }).catch(() => {});
    lastTyping = 0;
  }
  draft.addEventListener("input", () => {
    text(draft.value);
    if (!draft.value) return stopTyping();
    if (Date.now() - lastTyping > 2000) {
      emit("typing", { roomId: key, active: true }).catch(() => {});
      lastTyping = Date.now();
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 3000);
  });
  function preview() {
    context.replaceChildren();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    if (!key) return;
    const data = model();
    if (data.reply) {
      const line = node("div", "preview");
      line.append(
        node("p", "quote", "Replying · " + snippet(data.reply)),
        button(
          "Cancel reply",
          () => {
            data.reply = null;
            preview();
          },
          "x",
          "square",
        ),
      );
      context.append(line);
    }
    if (data.file) {
      const line = node("div", "preview"),
        type = data.file.type.split("/")[0];
      if (["image", "video"].includes(type)) {
        const media = node(type === "video" ? "video" : "img");
        media.alt = "Attachment preview";
        media.controls = true;
        media.src = previewUrl = URL.createObjectURL(data.file);
        line.append(media);
      }
      line.append(
        node("p", null, data.file.name),
        button(
          "Remove attachment",
          () => {
            data.file = null;
            preview();
          },
          "x",
          "square",
        ),
      );
      context.append(line);
    }
  }
  function pendingView() {
    box.replaceChildren();
    for (const item of pending.values()) {
      if (item.roomId !== key) continue;
      const row = node("div", "pending");
      row.append(
        node(
          "p",
          null,
          [item.file?.name, item.message].filter(Boolean).join(" · "),
        ),
      );
      if (item.error) {
        row.append(
          node("small", "error", item.error),
          button("Retry", () => deliver(item), "rotate-ccw", "btn"),
          button(
            "Dismiss",
            () => {
              pending.delete(item.clientId);
              pendingView();
            },
            "x",
            "square",
          ),
        );
      } else {
        row.append(node("small", "loading", "Sending"));
        if (item.file) {
          const progress = node("progress");
          progress.value = item.percent || 0;
          progress.max = 100;
          item.progress = progress;
          row.append(
            progress,
            button(
              "Cancel upload",
              () => item.controller.abort(),
              "x",
              "square",
            ),
          );
        }
      }
      box.append(row);
    }
  }
  function resolve(m) {
    if (m.userId === account.user.id && pending.delete(m.clientId))
      pendingView();
  }
  async function deliver(item) {
    item.error = null;
    const { roomId, clientId, message, replyId } = item;
    const payload = { roomId, clientId, message, replyId };
    item.controller = new AbortController();
    pendingView();
    if (key === roomId) scroll();
    try {
      let result;
      if (item.file) {
        const formData = new FormData();
        for (const [k, v] of Object.entries(payload))
          if (v != null) formData.append(k, v);
        formData.append("file", item.file);
        result = await upload(
          "/media/upload",
          formData,
          (n) => {
            item.percent = n;
            item.progress.value = n;
          },
          item.controller.signal,
        );
      } else result = await emit("send", payload);
      resolve(result.post);
      merge(result.post, true);
      refresh();
    } catch (e) {
      if (!pending.has(clientId)) return;
      item.error = e.message;
      pendingView();
      if (roomId !== key)
        toast("Message failed. Reopen the conversation to retry.");
    }
  }
  function choose(f) {
    if (!account.media) {
      toast("File storage is unavailable.");
      return;
    }
    if (!key || !f) return;
    if (f.size > 20 * 1024 * 1024 || !f.size) {
      toast("Choose a nonempty file up to 20 MB.");
      return;
    }
    model().file = f;
    preview();
    draft.focus();
  }
  $("#attach").onclick = () =>
    account.media ? file.click() : toast("File storage is unavailable.");
  file.onchange = () => {
    choose(file.files[0]);
    file.value = "";
  };
  $("#thread").ondragover = (e) => e.preventDefault();
  $("#thread").ondrop = (e) => {
    e.preventDefault();
    choose(e.dataTransfer.files[0]);
  };
  $("#emoji").onclick = () => {
    const d = dialog("Emoji"),
      grid = node("div", "emoji");
    for (const char of [
      "🙂",
      "😄",
      "😂",
      "🥹",
      "😍",
      "😅",
      "🙃",
      "😎",
      "🤔",
      "😮",
      "😢",
      "😴",
      "❤️",
      "💜",
      "✨",
      "🎉",
      "🔥",
      "👋",
      "👍",
      "👏",
      "🙌",
      "🤝",
      "🙏",
      "🚀",
      "💡",
      "☕",
      "🌈",
      "🌙",
      "✅",
      "💯",
    ]) {
      grid.append(
        button(
          char,
          () => {
            draft.setRangeText(
              char,
              draft.selectionStart,
              draft.selectionEnd,
              "end",
            );
            d.close();
            draft.focus();
            draft.dispatchEvent(new Event("input"));
          },
          null,
          "square",
        ),
      );
    }
    d.append(grid);
  };
  draft.onkeydown = (e) => {
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.isComposing &&
      e.keyCode !== 229
    ) {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = model();
    if (!key || (!draft.value.trim() && !data.file)) return;
    const item = {
      roomId: key,
      message: draft.value.trim(),
      replyId: data.reply?.id,
      file: data.file,
      clientId: crypto.randomUUID(),
    };
    pending.set(item.clientId, item);
    stopTyping();
    ai.hide();
    drafts.set(key, {});
    text("");
    preview();
    draft.focus();
    deliver(item);
  };
  return {
    select(id) {
      stopTyping();
      ai.hide();
      key = id;
      if (key) {
        if (!drafts.has(key)) drafts.set(key, {});
        text(model().text || "");
      }
      preview();
      pendingView();
    },
    reply(m) {
      if (m.roomId !== key) return;
      model().reply = m;
      preview();
      draft.focus();
    },
    resolve,
    changed(m) {
      if (model()?.reply?.id === m.id) {
        model().reply = m.deletedAt ? null : m;
        preview();
      }
    },
    forget(id) {
      drafts.delete(id);
      for (const [k, p] of pending)
        if (p.roomId === id) {
          p.controller.abort();
          pending.delete(k);
        }
    },
  };
}
