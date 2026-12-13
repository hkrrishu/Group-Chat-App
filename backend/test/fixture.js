const mysql = require("mysql2/promise");
const { randomBytes } = require("node:crypto");
const { io } = require("socket.io-client");
const socketPath = process.env.NEXCHAT_TEST_SOCKET;
if (
  !socketPath ||
  !/^\/(?:private\/)?tmp\/nexchat-[a-zA-Z0-9]+\/mysql\.sock$/.test(socketPath)
)
  throw Error("Use the isolated temporary MySQL instance described in README.");
const name = "nexchat_test_" + randomBytes(6).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "test",
  DB_NAME: name,
  DB_USER: "root",
  DB_SOCKET: socketPath,
  DB_PASSWORD: "",
  APP_ORIGIN: "http://127.0.0.1:39817",
  PORT: "39817",
});
const origin = process.env.APP_ORIGIN;
const assert = require("node:assert/strict");
async function fixture(legacy) {
  const root = await mysql.createConnection({ socketPath, user: "root" });
  const [[serverInfo]] = await root.query(
    "SELECT @@datadir AS dir, @@skip_networking AS isolated",
  );
  assert.equal(+serverInfo.isolated, 1);
  assert.equal(
    serverInfo.dir.replace(/^\/private/, "").replace(/\/$/, ""),
    socketPath.replace(/^\/private/, "").replace("/mysql.sock", "/db"),
  );
  await root.query(
    "CREATE DATABASE " +
      name +
      " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
  );
  const models = require("../model");
  const { migrate } = require("../migrations/001-fusion");
  if (legacy) await legacy(models.db);
  const report = await migrate();
  const objects = new Map(),
    requests = [];
  const instance = require("../app").create({
    storage: {
      enabled: true,
      put: async (key, path) =>
        objects.set(key, await require("fs/promises").readFile(path)),
      remove: async (key) => objects.delete(key),
      sign: async (key) => "https://storage.invalid/" + key,
    },
    generate: async (data) => {
      requests.push(data);
      return data.count === 1
        ? ["Edited test draft"]
        : ["Good idea", "Let me check", "Can we talk later?"];
    },
  });
  await new Promise((resolve) =>
    instance.server.listen(39817, "127.0.0.1", resolve),
  );
  const sockets = [];
  function client() {
    let cookie = "";
    async function http(
      path,
      body,
      method = body ? "POST" : "GET",
      expected = 200,
    ) {
      const form = body instanceof FormData;
      const response = await fetch(origin + path, {
        method,
        headers: {
          cookie,
          origin,
          "X-NexChat": "1",
          ...(form ? {} : { "Content-Type": "application/json" }),
        },
        body: method === "GET" ? undefined : form ? body : JSON.stringify(body),
      });
      const result = await response.json();
      if (response.headers.get("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      assert.equal(
        response.status,
        expected,
        path + " " + (result.message || "unexpected status"),
      );
      return result;
    }
    async function connect(account) {
      const s = io(origin, {
        forceNew: true,
        reconnection: false,
        transports: ["websocket"],
        extraHeaders: { cookie, origin },
        auth: { account },
      });
      sockets.push(s);
      await new Promise((resolve, reject) =>
        s.once("connect", resolve).once("connect_error", reject),
      );
      return s;
    }
    return { http, connect };
  }
  async function close() {
    sockets.forEach((s) => s.close());
    await new Promise((resolve) => instance.io.close(resolve));
    await models.db.close();
    if (/^nexchat_test_[a-f0-9]{12}$/.test(name))
      await root.query("DROP DATABASE " + name);
    await root.end();
  }
  return {
    ...instance,
    origin,
    client,
    objects,
    requests,
    report,
    models,
    close,
  };
}
const password = "Synthetic password 837!";
const data = (n) => ({
  name: "Tester " + n,
  username: "person_" + n,
  email: "tester" + n + "@example.com",
  phone: "98765432" + String(n).padStart(2, "0"),
  password,
});
module.exports = { fixture, password, data };
