import {
  $,
  all,
  node,
  icon,
  avatar,
  button,
  api,
  workspace,
  observe,
  reduced,
} from "./shared.js";
import { aurora } from "./aurora.js";
aurora($("canvas"));
api("/user/session")
  .then(({ authenticated }) => {
    if (!authenticated) return;
    $(".signin").hidden = true;
    all(".start").forEach((a) => {
      a.href = workspace;
      a.replaceChildren("Open workspace", icon("arrow-right"));
    });
  })
  .catch(() => {});
$("#menu").onclick = (e) =>
  e.currentTarget.setAttribute(
    "aria-expanded",
    $("#links").classList.toggle("open"),
  );
$("#links").onclick = () => {
  $("#links").classList.remove("open");
  $("#menu").setAttribute("aria-expanded", "false");
};
const demos = [
  {
    name: "Studio crew",
    sub: "Group · 3 members",
    preview: "The new cover feels right.",
    lines: [
      "How does this look for the cover?",
      "image",
      "The new cover feels right.",
    ],
  },
  {
    name: "Mina Park",
    sub: "@mina.park",
    preview: "Meet at the gallery?",
    lines: [
      "Are you free after four?",
      "Yes, I’m bringing my camera.",
      "Meet at the gallery?",
    ],
  },
  {
    name: "Jules Reed",
    sub: "@jules",
    preview: "Can you send me the final cut?",
    lines: [
      "The premiere is this weekend!",
      "Can you send me the final cut?",
      "ai",
    ],
  },
];
let selected = 0,
  paused = reduced.matches,
  visible = false,
  timer;
function select(index) {
  selected = index;
  all("#options button").forEach((b, i) =>
    b.setAttribute("aria-pressed", i === index),
  );
  const d = demos[index],
    stage = $("#stage");
  const heading = node("div", "chatHead");
  heading.append(
    avatar(d),
    node("b", null, d.name),
    node("small", "muted", d.sub),
  );
  stage.replaceChildren(heading);
  d.lines.forEach((line) => {
    const item = node("div", "sampleLine");
    if (line === "image") {
      item.classList.add("cover");
      item.append(
        node("strong", null, "NIGHTFALL"),
        node("small", null, "A study in light"),
      );
    } else if (line === "ai") {
      item.classList.add("suggest");
      item.append(
        icon("sparkles"),
        " Suggested reply · I’ll check which version is ready.",
      );
    } else item.textContent = line;
    stage.append(item);
  });
}
demos.forEach((d, i) => {
  const b = button(
    d.name,
    () => {
      select(i);
      paused = true;
      play();
    },
    null,
    "thread",
  );
  const info = node("span");
  info.append(node("b", null, d.name), node("small", "muted", d.preview));
  b.replaceChildren(avatar(d), info);
  $("#options").append(b);
});
function play() {
  clearInterval(timer);
  $("#play").replaceChildren(icon(paused ? "play" : "pause"));
  $("#play").setAttribute("aria-label", paused ? "Play demo" : "Pause demo");
  if (!paused && visible && !document.hidden)
    timer = setInterval(() => select((selected + 1) % demos.length), 6400);
}
$("#play").onclick = () => {
  paused = !paused;
  play();
};
observe($("#preview"), (v) => {
  visible = v;
  play();
});
document.addEventListener("visibilitychange", play);
select(0);
play();
all(".revealblock").forEach((n) =>
  observe(n, (v) => {
    if (v) n.classList.add("seen");
    n.classList.toggle("asleep", !v);
  }),
);
const original = $("#example").textContent;
$("#rewrite").onclick = () => {
  const first = $("#example").textContent === original;
  $("#example").textContent = first
    ? "Can we meet tomorrow morning?"
    : original;
  $("#rewrite").replaceChildren(
    icon(first ? "undo-2" : "sparkles"),
    first ? "See original" : "Show concise version",
  );
};
