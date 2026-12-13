// No application database settings are read here. Start a private MySQL
// process and give the test worker just its socket, or reuse a test socket
// whose datadir and networking flags the fixture independently verifies.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");
const mysql = require("mysql2/promise");

async function run(socketPath) {
  const browser = process.argv.includes("--browser");
  const args = browser
    ? ["test/browser.js"]
    : ["--test", "test/integration.test.js"];
  const worker = spawn(process.execPath, args, {
    stdio: "inherit",
    env: { ...process.env, NEXCHAT_TEST_SOCKET: socketPath, NODE_ENV: "test" },
  });
  const [code] = await once(worker, "exit");
  process.exitCode = code ?? 1;
}

async function main() {
  if (process.env.NEXCHAT_TEST_SOCKET)
    return run(process.env.NEXCHAT_TEST_SOCKET);
  const bin =
    process.env.MYSQLD_BIN ||
    (fs.existsSync("/usr/local/mysql/bin/mysqld")
      ? "/usr/local/mysql/bin/mysqld"
      : "mysqld");
  const dir = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "nexchat-"));
  const socketPath = path.join(dir, "mysql.sock");
  const args = [
    "--no-defaults",
    "--datadir=" + path.join(dir, "db"),
    "--socket=" + socketPath,
    "--pid-file=" + path.join(dir, "mysql.pid"),
    "--mysqlx=OFF",
    "--skip-networking",
    "--log-error=" + path.join(dir, "test.log"),
  ];
  if (path.isAbsolute(bin))
    args.push("--basedir=" + path.dirname(path.dirname(bin)));
  let server;
  try {
    execFileSync(bin, [...args, "--initialize-insecure"], { stdio: "inherit" });
    server = spawn(bin, args, { stdio: "inherit" });
    await once(server, "spawn");
    for (let i = 0; i < 160; i++) {
      if (server.exitCode != null) break;
      try {
        const connection = await mysql.createConnection({
          user: "root",
          socketPath,
          connectTimeout: 1000,
        });
        await connection.end();
      } catch {
        await delay(200);
        continue;
      }
      return await run(socketPath);
    }
    throw Error("The isolated server did not start.");
  } finally {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill("SIGTERM");
      await stopped;
    }
    if (!process.exitCode && server?.exitCode === 0)
      fs.rmSync(dir, { recursive: true, force: true });
    else console.error("Isolated MySQL test directory retained:", dir);
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
