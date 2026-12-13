const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const { once } = require("events");
const { fixture, password, data } = require("./fixture");
test("legacy room resolution handles hyphens and refuses ambiguous pairs", () => {
  const { resolveRoom } = require("../migrations/001-fusion");
  const entries = new Map([
    ["a@a.io", 1],
    ["b-c@d.io", 2],
    ["a@a.io-b", 3],
    ["c@d.io", 4],
  ]);
  assert.equal(resolveRoom("a@a.io-b-c@d.io", entries), undefined);
  entries.delete("a@a.io-b");
  assert.deepEqual(resolveRoom("a@a.io-b-c@d.io", entries), ["dm-1-2", [1, 2]]);
});
const post = (roomId, message = "hello") => ({
  roomId,
  message,
  clientId: randomUUID(),
});
const ack = (s, event, data) => s.timeout(3000).emitWithAck(event, data);
async function legacy(db) {
  const User = require("../model/user");
  const Message = require("../model/message");
  const Archive = require("../model/archivedChat");
  const Group = require("../model/group");
  const Membership = require("../model/groupMember");
  await db.query(
    "CREATE TABLE users (id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(255),email VARCHAR(255) UNIQUE,phone VARCHAR(255) UNIQUE,password VARCHAR(255),createdAt DATETIME,updatedAt DATETIME)",
  );
  for (const model of [Message, Archive, Group, Membership]) await model.sync();
  for (const n of [1, 2])
    await User.create(
      {
        ...data(n),
        username: undefined,
        password: await require("bcrypt").hash(password, 5),
      },
      { fields: ["name", "email", "phone", "password"] },
    );
  await Group.create({ name: "Legacy", createdBy: 1 });
  await Membership.create({ groupId: 1, userId: 1 });
  const roomId = [data(1).email, data(2).email].join("-");
  await Archive.create({
    id: 50,
    roomId,
    message: "archive",
    mediaKey: "preserved",
    userId: 1,
    createdAt: new Date(100000),
  });
  await Message.create({ roomId, message: "active", userId: 2 });
  await Message.create({ roomId: "group-1", message: "group", userId: 1 });
  await Message.create({ roomId: "broadcast", message: "unknown", userId: 1 });
}
test("Fusion on isolated MySQL", { timeout: 90000 }, async (t) => {
  const f = await fixture(legacy);
  t.after(f.close);
  const a = f.client(),
    b = f.client(),
    c = f.client();
  let A, B, C, roomId, group, s1, s2, s3, m;
  const step = (title, fn) => t.test(title, fn);
  await step(
    "migrates active, archived, group and media. Preserves unresolved originals on rerun",
    async () => {
      assert.equal(f.report.imported, 3);
      assert.deepEqual(Object.values(f.report.unresolved), [1]);
      assert.equal(await require("../model/message").count(), 3);
      assert.equal(await require("../model/archivedChat").count(), 1);
      assert.equal((await f.models.Post.findByPk(1)).mediaKey, "preserved");
      assert.equal(
        (await require("../migrations/001-fusion").migrate()).alreadyApplied,
        true,
      );
      assert.equal(await f.models.Post.count(), 3);
    },
  );
  await step(
    "legacy phone login and username setup retain both histories",
    async () => {
      const { user } = await a.http("/user/login", {
        identifier: data(1).phone,
        password,
      });
      assert.equal(user.username, null);
      const imported = (await a.http("/message/conversations")).rooms.find(
        (r) => r.id === "dm-1-2",
      );
      assert.equal(Number(imported.unread), 0);
      assert.equal(imported.peerRead, 0);
      assert.equal(imported.peerDelivered, 0);
      await a.http("/user/me", { username: "First_name" }, "PATCH");
      assert.equal(
        (await a.http("/message/get?roomId=dm-1-2")).posts.length,
        2,
      );
    },
  );
  await step(
    "signup, reserved, invalid, case insensitive, concurrent duplicates",
    async () => {
      for (const username of ["AdMin", "a a", "aa"])
        await a.http("/user/signup", { ...data(3), username }, "POST", 400);
      const regs = await Promise.allSettled(
        [4, 5].map((n) =>
          a.http(
            "/user/signup",
            { ...data(n), username: n === 4 ? "DUPLICATE" : "duplicate" },
            "POST",
            201,
          ),
        ),
      );
      assert.equal(regs.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(
        await f.models.User.count({ where: { username: "duplicate" } }),
        1,
      );
      for (const n of [6, 7, 8])
        await a.http("/user/signup", data(n), "POST", 201);
      await a.http(
        "/user/signup",
        { ...data(9), username: "PERSON_6" },
        "POST",
        409,
      );
      assert.equal(
        (await a.http("/user/username-available?username=Person_6")).available,
        false,
      );
    },
  );
  await step(
    "email and handle login, private defaults, empty chat, invalid credentials",
    async () => {
      await c.http("/user/me", null, "GET", 401);
      await c.http(
        "/user/login",
        { identifier: "person_6", password: "wrong" },
        "POST",
        401,
      );
      [A, B, C] = await Promise.all(
        [a, b, c].map(
          async (client, i) =>
            (
              await client.http("/user/login", {
                identifier: i === 0 ? data(6).email : data(6 + i).username,
                password,
              })
            ).user,
        ),
      );
      assert.deepEqual((await a.http("/message/conversations")).rooms, []);
      assert.equal(
        (await a.http("/user/find?q=" + data(7).email)).users.length,
        0,
      );
    },
  );
  await step(
    "profile, private contact opt-in, exact and substring discovery",
    async () => {
      await b.http(
        "/user/me",
        { bio: "Test profile", discoverPhone: true, discoverEmail: true },
        "PATCH",
      );
      for (const q of [
        "@person_7",
        "Tester",
        "ster 7",
        "son_7",
        data(7).email,
        data(7).phone,
      ]) {
        const { users } = await a.http("/user/find?q=" + encodeURIComponent(q));
        const person = users.find((u) => u.id === B.id);
        assert.equal(person.bio, "Test profile");
        assert(!("email" in person || "phone" in person));
      }
    },
  );
  await step(
    "stable direct identity, unauthorized history, username conflict and rename",
    async () => {
      roomId = (await a.http("/message/direct", { userId: B.id })).roomId;
      assert.equal(
        (await b.http("/message/direct", { userId: A.id })).roomId,
        roomId,
      );
      await c.http("/message/get?roomId=" + roomId, null, "GET", 403);
      await b.http("/user/me", { username: A.username }, "PATCH", 409);
      await b.http("/user/me", { username: "renamed" }, "PATCH");
      assert.equal(
        (await a.http("/message/conversations")).rooms[0].peer.username,
        "renamed",
      );
      assert.equal((await a.http("/user/find?q=@person_7")).users.length, 0);
    },
  );
  await step(
    "real clients, authenticated delivery, typing and idempotent retry",
    async () => {
      [s1, s2, s3] = await Promise.all([
        a.connect(A.id),
        b.connect(B.id),
        c.connect(C.id),
      ]);
      const receive = once(s2, "post");
      const msg = post(roomId);
      const result = await ack(s1, "send", msg);
      assert(result.success, result.message);
      m = result.post;
      assert.equal((await receive)[0].id, m.id);
      assert.equal((await ack(s1, "send", msg)).post.id, m.id);
      assert.equal((await ack(s3, "send", post(roomId))).status, 403);
      assert.equal(
        (await ack(s3, "typing", { roomId, active: true })).status,
        403,
      );
      const typing = once(s1, "typing");
      await ack(s2, "typing", { roomId, active: true });
      assert.equal((await typing)[0].userId, B.id);
    },
  );
  await step("unread state and authorized receipts", async () => {
    const list = async () => (await b.http("/message/conversations")).rooms[0];
    assert.equal(+(await list()).unread, 1);
    assert.equal((await list()).peer.online, true);
    const receipt = { roomId, id: m.id, kind: "read" };
    assert.equal((await ack(s3, "receipt", receipt)).status, 403);
    await ack(s2, "receipt", receipt);
    assert.equal(+(await list()).unread, 0);
  });
  await step("owner edits, reactions, replies and tombstones", async () => {
    const url = "/message/" + roomId + "/" + m.id;
    await b.http(url, { action: "edit", message: "no" }, "PATCH", 403);
    await a.http(url, { action: "edit", message: "edit" }, "PATCH");
    await b.http(url, { action: "react", emoji: "👍" }, "PATCH");
    assert.equal(
      (await b.http("/message/send", { ...post(roomId), replyId: m.id })).post
        .replyId,
      m.id,
    );
    await a.http(url, { action: "delete" }, "PATCH");
    assert.equal(
      (await a.http("/message/get?roomId=" + roomId)).posts[0].message,
      null,
    );
  });
  await step("pagination and missed posts after reconnect", async () => {
    s2.disconnect();
    for (let n = 0; n < 43; n++)
      await a.http("/message/send", post(roomId, "msg " + n));
    s2 = await b.connect(B.id);
    const path = "/message/get?roomId=" + roomId;
    const first = await b.http(path),
      second = await b.http(path + "&before=" + first.posts[0].id);
    assert.equal(first.posts.length, 40);
    assert.equal(second.posts.length, 5);
    assert.equal(
      (await b.http(path + "&after=" + first.posts[35].id)).posts.length,
      4,
    );
  });
  await step(
    "group membership, administration, transfer and revocation",
    async () => {
      group = (
        await a.http(
          "/group/create",
          { name: "Studio", members: [B.id] },
          "POST",
          201,
        )
      ).roomId;
      const url = "/group/" + group,
        add = { action: "add", userId: C.id };
      await c.http("/message/get?roomId=" + group, null, "GET", 403);
      await b.http(url, add, "PATCH", 403);
      await a.http(url, add, "PATCH");
      await a.http(url, add, "PATCH", 409);
      assert((await ack(s3, "send", post(group))).success);
      await a.http(url, { action: "transfer", userId: B.id }, "PATCH");
      await b.http(url, { action: "remove", userId: C.id }, "PATCH");
      assert.equal((await ack(s3, "send", post(group))).status, 403);
      await a.http(url, { action: "leave" }, "PATCH");
      await b.http(url, { action: "delete", confirm: "DELETE" }, "PATCH");
    },
  );
  await step(
    "concurrent direct opens and sends each persist one record",
    async () => {
      const ids = await Promise.all([
        a.http("/message/direct", { userId: C.id }),
        c.http("/message/direct", { userId: A.id }),
      ]);
      assert.equal(ids[0].roomId, ids[1].roomId);
      const msg = post(ids[0].roomId);
      const sends = await Promise.all([
        a.http("/message/send", msg),
        ack(s1, "send", msg),
      ]);
      assert.equal(sends[0].post.id, sends[1].post.id);
      assert.equal(
        await f.models.Post.count({ where: { clientId: msg.clientId } }),
        1,
      );
    },
  );
  await step(
    "enforces HTTP origin and CSRF header, denies anonymous sockets",
    async () => {
      for (const headers of [
        { origin: f.origin },
        { origin: "https://example.com", "X-NexChat": "1" },
      ]) {
        const response = await fetch(f.origin + "/user/login", {
          method: "POST",
          headers,
        });
        assert.equal(response.status, 403);
      }
      await assert.rejects(f.client().connect(B.id));
    },
  );
  await step(
    "preferences are private and starting new DMs respects the recipient",
    async () => {
      await c.http(
        "/user/me",
        { settings: { allowDirect: false, online: false } },
        "PATCH",
      );
      await b.http("/message/direct", { userId: C.id }, "POST", 403);
      for (const key of ["muted", "pinned", "archived"]) {
        await a.http(
          "/message/" + roomId + "/preferences",
          { key, value: true },
          "PATCH",
        );
        assert.equal(
          +(await a.http("/message/conversations")).rooms.find(
            (r) => r.id === roomId,
          )[key],
          1,
        );
        assert.equal(
          +(await b.http("/message/conversations")).rooms[0][key],
          0,
        );
      }
    },
  );
  function attachment(
    text = "file content",
    type = "text/plain",
    nonce = randomUUID(),
    extra = {},
  ) {
    const form = new FormData();
    form.append("file", new Blob([text], { type }), "note.txt");
    for (const [k, v] of Object.entries({
      clientId: nonce,
      message: "caption",
      roomId,
      ...extra,
    }))
      form.append(k, v);
    return form;
  }
  await step(
    "checks content and access, signs authorized files, deduplicates uploads",
    async () => {
      await c.http("/media/upload", attachment(), "POST", 403);
      await a.http(
        "/media/upload",
        attachment("bad", "image/png"),
        "POST",
        415,
      );
      const nonce = randomUUID(),
        send = () =>
          a.http("/media/upload", attachment("file", "text/plain", nonce));
      const { post: p } = await send();
      assert.equal((await send()).post.id, p.id);
      assert.equal(p.message, "caption");
      assert(!p.mediaKey);
      assert.equal(f.objects.size, 1);
      const path = "/media/" + roomId + "/" + p.id;
      await c.http(path, null, "GET", 403);
      assert.match((await b.http(path)).url, /storage\.invalid/);
    },
  );
  await step(
    "storage failures and rolled back media writes leave no extra objects",
    async () => {
      await a.http(
        "/media/upload",
        attachment("ok", "text/plain", randomUUID(), { replyId: "99999" }),
        "POST",
        404,
      );
      const storage = f.app.locals.storage,
        put = storage.put;
      storage.put = async () => {
        throw Error("synthetic failure");
      };
      await a.http("/media/upload", attachment(), "POST", 503);
      storage.put = put;
      assert.equal(f.objects.size, 1);
    },
  );
  await step(
    "avatar validation, replacement, removal and deferred cleanup",
    async () => {
      const png = await require("sharp")({
        create: { width: 12, height: 12, channels: 3, background: "blue" },
      })
        .png()
        .toBuffer();
      for (let i = 0; i < 2; i++)
        await a.http("/media/avatar", attachment(png, "image/png"));
      assert.equal(await f.models.Cleanup.count(), 1);
      await a.http("/media/avatar", {}, "DELETE");
      assert.equal(await f.models.Cleanup.count(), 2);
      assert.equal((await a.http("/user/me")).user.avatar, null);
    },
  );
  await step(
    "manual writing actions have bounded server context and no contact data",
    async () => {
      assert.equal(f.requests.length, 0);
      await c.http("/ai/assist", { action: "summary", roomId }, "POST", 403);
      for (const action of ["continue", "rewrite", "reply", "summary"]) {
        const { items } = await b.http("/ai/assist", {
          action,
          roomId,
          draft: "Hello",
        });
        const content = f.requests.at(-1).content;
        assert.equal(
          items.length,
          ["continue", "reply"].includes(action) ? 3 : 1,
        );
        assert(content.messages.length <= 16);
        assert(!JSON.stringify(content).includes("storage.invalid"));
        if (action === "rewrite") assert.equal(content.messages.length, 0);
        if (action === "reply") assert.equal(content.messages.length, 1);
      }
    },
  );
  await step(
    "missing AI configuration, malformed result, quota, rate limit and messaging isolation",
    async () => {
      const req = (status) =>
        b.http("/ai/assist", { action: "summary", roomId }, "POST", status);
      f.app.locals.generate = null;
      await req(503);
      f.app.locals.generate = async () => ({ bad: true });
      await req(502);
      f.app.locals.generate = async () => {
        throw { status: 429 };
      };
      await req(429);
      f.app.locals.generate = async () => {
        throw Error("network");
      };
      await req(502);
      await req(429);
      assert((await ack(s2, "send", post(roomId))).success);
    },
  );
  await step(
    "multiple tabs, session expiration and socket rejection",
    async () => {
      const s = await b.connect(B.id);
      s2.disconnect();
      assert.equal(
        (await a.http("/message/conversations")).rooms.find(
          (r) => r.id === roomId,
        ).peer.online,
        true,
      );
      await f.models.Session.update(
        { expiresAt: new Date(0) },
        { where: { userId: B.id } },
      );
      await b.http("/user/me", null, "GET", 401);
      assert.equal((await ack(s, "send", post(roomId))).status, 401);
    },
  );
  await step(
    "password reauthentication and all-session revocation",
    async () => {
      const second = f.client(),
        next = "New synthetic password!";
      await second.http("/user/login", { identifier: A.email, password });
      const body = { currentPassword: password, password: next, confirm: next };
      await a.http(
        "/user/password",
        { ...body, currentPassword: "not correct" },
        "POST",
        403,
      );
      const disconnected = once(s1, "disconnect");
      await a.http("/user/password", body);
      await disconnected;
      await second.http("/user/me", null, "GET", 401);
      await second.http(
        "/user/login",
        { identifier: A.email, password },
        "POST",
        401,
      );
      await second.http("/user/login", { identifier: A.email, password: next });
      await second.http("/user/logout", { all: true });
      await second.http("/user/me", null, "GET", 401);
    },
  );
  await step(
    "account deletion requires confirmation and reauthentication",
    async () => {
      await c.http(
        "/user/me",
        { confirm: "DELETE", currentPassword: "wrong" },
        "DELETE",
        403,
      );
      await c.http(
        "/user/me",
        { confirm: "DELETE", currentPassword: password },
        "DELETE",
      );
      await c.http(
        "/user/login",
        { identifier: C.email, password },
        "POST",
        401,
      );
      assert((await f.models.Post.count({ where: { userId: C.id } })) > 0);
    },
  );
});
