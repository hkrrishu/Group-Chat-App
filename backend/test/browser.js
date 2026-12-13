const { chromium } = require("playwright");
const { fixture, password, data } = require("./fixture");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const sharp = require("sharp");
const path = require("node:path");
const dir = path.join(__dirname, "screenshots");
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sizes = [1920, 1440, 1280, 1024, 768, 430, 390, 360];
let checks = 0;
const errors = [];
const check = (label) => console.log(++checks, label);
async function shot(page, name, width = 1440) {
  await page.setViewportSize({
    width,
    height: width > 1000 ? 940 : width > 600 ? 1024 : 844,
  });
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    return document.fonts.ready;
  });
  await page.waitForTimeout(400);
  const metrics = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    innerWidth,
  ]);
  assert(metrics[0] <= metrics[1], name + " overflow " + metrics);
  await page.screenshot({
    path: path.join(dir, name + "-" + width + ".png"),
    animations: "disabled",
  });
}
async function main() {
  fs.mkdirSync(dir, { recursive: true });
  const f = await fixture();
  let browser, a, b;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROME_BIN || (fs.existsSync(chrome) ? chrome : undefined),
      headless: true,
    });
    async function page() {
      const p = await browser.newPage({
        baseURL: f.origin,
        viewport: { width: 1440, height: 940 },
      });
      p.setDefaultTimeout(6000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("401"))
          errors.push(m.text());
      });
      p.on("response", (r) => {
        if (r.status() >= 400 && r.status() !== 401)
          errors.push(r.status() + " " + new URL(r.url()).pathname);
      });
      p.on("requestfailed", (r) => {
        if (!/ABORTED|CANCELLED/.test(r.failure().errorText))
          errors.push(new URL(r.url()).pathname + " " + r.failure().errorText);
      });
      await p.route("https://storage.invalid/**", (route) =>
        route.fulfill({
          body: f.objects.get(new URL(route.request().url()).pathname.slice(1)),
          contentType: "image/png",
        }),
      );
      return p;
    }
    a = await page();
    b = await page();
    await a.goto("/");
    await a.locator(".thread").nth(1).click();
    await a.locator("#stage").getByText("Meet at the gallery?").waitFor();
    for (const width of sizes) await shot(a, "home", width);
    await a.locator("#menu").click();
    await a.locator("#links").getByText("Features").click();
    check("landing, interactive demo, mobile menu and eight viewport widths");
    const button = (p, name) =>
      p.getByRole("button", { name, exact: true }).first();
    async function register(p, n) {
      const u = data(n);
      await p.goto("/signup/signup.html");
      for (const [name, value] of Object.entries({ ...u, confirm: password }))
        await p.locator("[name=" + name + "]").fill(value);
      await p.locator("#availability[data-state=good]").waitFor();
      await shot(p, "signup", n === 1 ? 390 : 1440);
      await p.locator("button[type=submit]").click();
      await p.waitForURL("**/login/login.html?created=1", { timeout: 6000 });
      await shot(p, "login", n === 1 ? 390 : 1440);
      await p
        .locator("input[name=identifier]")
        .fill(n === 1 ? u.email : u.username);
      await p.locator("input[name=password]").fill(password);
      await p.keyboard.press("Enter");
      await p.locator("#connection.live").waitFor();
      await p.locator("#list .none").waitFor();
      assert.equal(await p.locator(".threadItem").count(), 0);
    }
    await register(a, 1);
    await register(b, 2);
    check(
      "signup, handle availability, email and username login, keyboard and empty inbox",
    );
    for (const width of [390, 768, 1440]) await shot(a, "empty", width);
    await button(a, "New conversation").click();
    await a.getByLabel("Search people").fill("@person_2");
    await a.locator(".result").waitFor();
    await a.keyboard.press("ArrowDown");
    await a.keyboard.press("Enter");
    await a.locator("#draft").fill("Hello from the first window");
    await a.keyboard.press("Enter");
    await b.locator(".threadItem").getByText("Tester 1").click();
    await b
      .locator("#posts")
      .getByText("Hello from the first window")
      .waitFor();
    await b.locator("#draft").fill("Hello from the second window");
    await b.keyboard.press("Enter");
    await a
      .locator("#posts")
      .getByText("Hello from the second window")
      .waitFor();
    check(
      "keyboard discovery and live communication in two isolated browser contexts",
    );
    await a.locator("#draft").fill("Retry after disconnect");
    const socket = [...f.io.sockets.sockets.values()].find(
      (s) => s.data.user.id === 1,
    );
    socket.conn.close();
    await a.locator("#connection:not(.live)").waitFor();
    await a.locator("#composer").evaluate((n) => n.requestSubmit());
    await a.locator("#outbox .error").waitFor();
    await b.locator("#draft").fill("While you were offline");
    await b.keyboard.press("Enter");
    await a.locator("#connection.live").waitFor();
    await a.locator("#posts").getByText("While you were offline").waitFor();
    await button(a, "Retry").click();
    await b.locator("#posts").getByText("Retry after disconnect").waitFor();
    assert.equal(
      await f.models.Post.count({
        where: { message: "Retry after disconnect" },
      }),
      1,
    );
    check("disconnect, pending retry, missed history and deduplication");
    assert.equal(f.requests.length, 0);
    await a.locator("#draft").fill("A draft for tomorrow");
    await button(a, "NexChat Intelligence").click();
    await button(a, "Rewrite").click();
    await a.locator(".suggestion").click();
    assert.equal(await a.locator("#draft").inputValue(), "Edited test draft");
    await button(a, "Undo").click();
    assert.equal(
      await a.locator("#draft").inputValue(),
      "A draft for tomorrow",
    );
    assert.equal(await a.locator(".post").count(), 4);
    check("manual Gemini adapter, preview, undo and no automatic sends");
    const image = {
      name: "image.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 40, height: 40, channels: 3, background: "#744ed0" },
      })
        .png()
        .toBuffer(),
    };
    await a.locator("#file").setInputFiles(image);
    await a.locator(".preview img").waitFor();
    await button(a, "Send").click();
    await b.locator(".attachment img").waitFor();
    await b.waitForFunction(
      () => document.querySelector(".attachment img").naturalWidth === 40,
    );
    check("image preview, caption and recipient download with storage adapter");
    for (const width of sizes) await shot(a, "conversation", width);
    await button(a, "Back to inbox").click();
    await a.locator(".threadItem").click();
    await a.locator("#posts .post").first().waitFor();
    check("message viewports, mobile back and history");
    await button(a, "Back to inbox").click();
    await button(a, "Create group").click();
    await a.getByLabel("Group name").fill("Weekend");
    await a.getByLabel("Search people").fill("person_2");
    await a.locator(".result").click();
    await a.locator("dialog button.primary").click();
    await a.locator("#identity").getByText("Weekend").waitFor();
    await button(a, "Conversation details").click();
    await a.locator(".members").getByText("Tester 2").waitFor();
    await shot(a, "group", 390);
    await a.keyboard.press("Escape");
    check("group creation and members on mobile");
    await a.locator("#draft").fill("Only for Weekend");
    await a.keyboard.press("Enter");
    await a.locator("#posts").getByText("Only for Weekend").waitFor();
    await a.locator(".more").first().click();
    await button(a, "Edit").click();
    await a.getByLabel("Edit message").fill("Edited group note");
    await button(a, "Save edit").click();
    await a.locator("#posts").getByText("Edited group note").waitFor();
    await a.locator(".more").first().click();
    await button(a, "👍").click();
    await a.locator(".reactions").waitFor();
    await a.locator(".more").first().click();
    await button(a, "Reply").click();
    await a.locator("#draft").fill("Thread reply");
    await a.keyboard.press("Enter");
    await a.locator("#posts .quote").waitFor();
    await a.locator(".more").first().click();
    await button(a, "Delete message").click();
    await button(a, "Delete").click();
    await a
      .locator(".bubble i")
      .filter({ hasText: "Message deleted" })
      .first()
      .waitFor();
    check("edit, react, reply and author deletion");
    await a.locator("#draft").fill("Private group draft");
    await button(a, "Back to inbox").click();
    await a.locator(".threadItem").filter({ hasText: "Tester 2" }).click();
    assert.equal(await a.locator("#draft").inputValue(), "");
    await a
      .locator("#posts")
      .getByText("Hello from the second window")
      .waitFor();
    assert(!(await a.locator("#posts").getByText("Thread reply").count()));
    await a.locator("#details").click();
    await button(a, "Pin").click();
    await a
      .locator('.threadItem.selected use[href$="#pin"]')
      .waitFor({ state: "attached" });
    await button(a, "Back to inbox").click();
    await a.locator(".threadItem").filter({ hasText: "Weekend" }).click();
    assert.equal(await a.locator("#draft").inputValue(), "Private group draft");
    check("conversation isolation, pinning and draft restoration");
    await button(a, "Back to inbox").click();
    await a.locator("#me").click();
    await a.locator("[name=username]").fill("fusion_person");
    await a.locator("[name=bio]").fill("A test bio");
    await a.locator("#file").setInputFiles(image);
    await a.locator("#save").click();
    await a.getByText("Changes saved").waitFor();
    await a.waitForTimeout(400);
    assert.equal(await a.locator("#availability").textContent(), "");
    await shot(a, "profile", 390);
    await shot(a, "profile", 1440);
    await a.reload();
    await a.getByText("@fusion_person", { exact: true }).waitFor();
    await a.waitForFunction(
      () => document.querySelector("#photo img")?.naturalWidth > 0,
    );
    check("profile name, avatar, bio and handle persistence");
    await a.emulateMedia({ reducedMotion: "reduce" });
    await a.locator("#back").click();
    await a.locator(".threadItem").first().waitFor();
    assert.equal(
      await a.evaluate(
        () =>
          getComputedStyle(document.querySelector(".art .glass")).animationName,
      ),
      "none",
    );
    await button(a, "Log out").click();
    await a.waitForURL("**/login/login.html", { timeout: 6000 });
    await a.goto("/chat/chat.html");
    await a.waitForURL("**/login/login.html?expired=1", { timeout: 6000 });
    check("reduced motion, logout and authentication redirect");
    assert.deepEqual(errors, []);
    fs.rmSync(path.join(dir, "failure.png"), { force: true });
    check("no unexpected console, asset or request failures");
  } catch (e) {
    if (a && !a.isClosed())
      await a.screenshot({ path: path.join(dir, "failure.png") });
    console.error(errors.slice(0, 8));
    throw e;
  } finally {
    await browser?.close();
    await f.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
