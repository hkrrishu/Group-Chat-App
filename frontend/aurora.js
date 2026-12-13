import { observe, reduced } from "/shared.js";
// A pair of woven, tapered paths. Animate the whole plane, keeping the
// individual strands and grain static between resizes.
export function aurora(canvas) {
  const ctx = canvas.getContext("2d");
  const rand = (i) => Math.abs(Math.sin(73 * i + 13.7) * 5174) % 1;
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2, devicePixelRatio);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale((w * dpr) / 1600, (h * dpr) / 800);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 1; i < 540; i++) {
      ctx.fillStyle = "rgba(200,200,255," + rand(i + 4) * 0.62 + ")";
      ctx.beginPath();
      ctx.arc(
        rand(i) * 1600,
        rand(i * 3) * 800,
        rand(i * 5) * 1.25,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < 130; i++) {
        const t = i / 129;
        ctx.beginPath();
        ctx.moveTo(-80, 180 + 370 * t + layer * 140);
        ctx.bezierCurveTo(
          220,
          220 + 100 * t,
          275,
          635 + 250 * t,
          690,
          643 + 62 * t,
        );
        ctx.bezierCurveTo(
          1120,
          689 - 80 * t,
          1210,
          180 + 790 * t - layer * 124,
          1680,
          220 + 50 * t + 240 * layer,
        );
        const gradient = ctx.createLinearGradient(0, 0, 1600, 0);
        gradient.addColorStop(0, layer ? "#363dff" : "#bd73ff");
        gradient.addColorStop(0.27, "#633aff");
        gradient.addColorStop(0.53, "#241b70");
        gradient.addColorStop(0.79, "#614aff");
        gradient.addColorStop(1, layer ? "#428aff" : "#c793ff");
        ctx.strokeStyle = gradient;
        ctx.lineWidth = i % 9 === 0 ? 1.5 : 0.7;
        ctx.globalAlpha = (layer ? 0.18 : 0.32) * (1.2 - t) * (0.5 + rand(i));
        ctx.stroke();
        if (i % 4 === 0) {
          ctx.globalAlpha = (layer ? 0.012 : 0.022) * (1 - t);
          ctx.lineWidth = 30;
          ctx.stroke();
        }
      }
    }
  }
  new ResizeObserver(paint).observe(canvas);
  const area = canvas.parentNode;
  observe(area, (visible) => area.classList.toggle("asleep", !visible));
  if (matchMedia("(pointer:fine)").matches && !reduced.matches) {
    let frame;
    window.addEventListener(
      "pointermove",
      (e) => {
        if (frame || area.classList.contains("asleep")) return;
        frame = requestAnimationFrame(() => {
          area.style.setProperty(
            "--x",
            (e.clientX / innerWidth - 0.5) * 28 + "px",
          );
          area.style.setProperty(
            "--y",
            (e.clientY / innerHeight - 0.5) * 28 + "px",
          );
          frame = null;
        });
      },
      { passive: true },
    );
  }
}
