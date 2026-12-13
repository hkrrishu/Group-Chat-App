import { $, all, api, button, node } from "/shared.js";
export function intelligence(current, update, enabled) {
  const panel = $("#ai"),
    suggestions = $("#suggestions"),
    draft = $("#draft"),
    assist = $("#assist");
  let controller;
  const clear = () => {
    controller?.abort();
    suggestions.replaceChildren();
  };
  function hide() {
    clear();
    panel.hidden = true;
    assist.setAttribute("aria-expanded", "false");
  }
  function toggle() {
    if (!panel.hidden) return hide();
    panel.hidden = false;
    assist.setAttribute("aria-expanded", "true");
    if (!enabled) {
      $("#disclosure").textContent =
        "Gemini is unavailable. You can still write and send messages.";
      $(".actions", panel).hidden = true;
    }
  }
  assist.onclick = toggle;
  $("#closeAI").onclick = hide;
  $("#tone").onchange = clear;
  async function request(action) {
    clear();
    const roomId = current(),
      original = draft.value;
    if (["continue", "rewrite"].includes(action) && !original.trim()) {
      suggestions.textContent = "Write a draft first.";
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    suggestions.replaceChildren(node("div", "skeleton", "Thinking…"));
    try {
      const { items } = await api(
        "/ai/assist",
        "POST",
        {
          roomId,
          action,
          tone: $("#tone").value,
          draft: ["continue", "rewrite"].includes(action)
            ? original
            : undefined,
        },
        signal,
      );
      if (signal.aborted || roomId !== current() || draft.value !== original)
        return;
      suggestions.replaceChildren();
      if (action === "summary")
        suggestions.append(
          node("b", null, "AI summary"),
          node("p", null, items[0]),
        );
      else
        for (const item of items) {
          let text = item;
          if (action === "continue") {
            const words = original.trim().split(/\s+/),
              parts = item.split(/\s+/);
            for (let n = Math.min(words.length, parts.length); n > 0; n--) {
              if (
                words.slice(-n).join(" ").toLowerCase() ===
                parts.slice(0, n).join(" ").toLowerCase()
              ) {
                parts.splice(0, n);
                break;
              }
            }
            if (!parts.length) continue;
            text = original.trimEnd() + " " + parts.join(" ");
          }
          const card = button(
            text,
            () => {
              update(text);
              suggestions.replaceChildren(
                button(
                  "Undo",
                  () => {
                    update(original);
                    hide();
                  },
                  "undo-2",
                  "btn",
                ),
              );
              draft.focus();
            },
            null,
            "suggestion",
          );
          card.title = "Use this draft";
          suggestions.append(card);
        }
      suggestions.append(
        button("Regenerate", () => request(action), "refresh-cw", "btn"),
      );
    } catch (e) {
      if (!signal.aborted) suggestions.textContent = e.message;
    }
  }
  all("[data-ai]").forEach((b) => (b.onclick = () => request(b.dataset.ai)));
  draft.addEventListener("input", clear);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      hide();
      draft.focus();
    }
  });
  return { hide, clear };
}
