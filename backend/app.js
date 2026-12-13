const { port, origin, secure } = require("./config");
const express = require("express");
const http = require("node:http");
const path = require("node:path");
const helmet = require("helmet");
const { Server } = require("socket.io");
const { db, Migration, Session } = require("./model");
const { Op } = require("sequelize");
const { assert, problem } = require("./utils/validation");
const { limit } = require("./middleware/rateLimit");
const storage = require("./utils/s3");
const { version } = require("./migrations/001-fusion");
function create(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    maxHttpBufferSize: 48000,
    allowRequest: (req, cb) =>
      cb(
        null,
        req.headers.origin === origin ||
          (!req.headers.origin &&
            req.headers["sec-fetch-site"] === "same-origin"),
      ),
  });
  app.set("io", io);
  app.locals.storage = options.storage || storage;
  app.locals.generate =
    options.generate === undefined
      ? require("./controllers/aiController").provider()
      : options.generate;
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 0));
  app.use(
    helmet({
      strictTransportSecurity: secure ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "img-src": ["'self'", "blob:", "https:"],
          "media-src": ["'self'", "blob:", "https:"],
          "style-src": ["'self'"],
          "connect-src": ["'self'", origin.replace(/^http/, "ws")],
          "frame-ancestors": ["'none'"],
          "upgrade-insecure-requests": secure ? [] : null,
        },
      },
    }),
  );
  app.get("/health", async (req, res) => {
    await db.authenticate();
    res.json({ ok: true });
  });
  for (const font of ["manrope", "inter"]) {
    app.get("/fonts/" + font + ".woff2", (req, res) =>
      res.sendFile(
        path.join(
          __dirname,
          "node_modules/@fontsource-variable",
          font,
          "files",
          font + "-latin-wght-normal.woff2",
        ),
      ),
    );
  }
  app.get("/icons.svg", (req, res) =>
    res.sendFile(path.join(__dirname, "node_modules/lucide-static/sprite.svg")),
  );
  app.use(
    express.static(path.join(__dirname, "../frontend"), {
      index: "index.html",
    }),
  );
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    assert(
      !req.headers.origin || req.headers.origin === origin,
      "This origin is not allowed.",
      403,
    );
    if (!["GET", "HEAD"].includes(req.method))
      assert(
        req.headers.origin === origin && req.get("X-NexChat") === "1",
        "Reload from the configured app origin.",
        403,
      );
    next();
  });
  app.use(limit("http", 600), express.json({ limit: "48kb" }));
  app.use((req, res, next) => {
    req.body ??= {};
    assert(!Array.isArray(req.body));
    next();
  });
  for (const name of ["user", "message", "group", "media", "ai"])
    app.use("/" + name, require("./routes/" + name + "Route"));
  app.use((req, res) => res.status(404).json({ message: "Not found." }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const { status, message } = problem(error);
    res.status(status).json({ success: false, message });
  });
  require("./socket-io")(io);
  return { app, io, server };
}
class StartupError extends Error {}

async function checkDatabase() {
  try {
    await db.authenticate();
  } catch (error) {
    const code = error.original?.code;
    const detail =
      typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : "";
    throw new StartupError(
      `Could not connect to MySQL${detail}. Check the MySQL service and backend/.env.`,
      { cause: error },
    );
  }

  let applied;
  try {
    applied = await Migration.findByPk(version);
  } catch (error) {
    if (error.original?.code !== "ER_NO_SUCH_TABLE") {
      throw new StartupError(
        "Could not read the MySQL migration table. Check the database permissions.",
        { cause: error },
      );
    }
  }
  if (!applied) {
    throw new StartupError(
      `Database migration ${version} is pending. Follow the backup instructions in README.md, then run npm run migrate from backend/.`,
    );
  }
}

async function start() {
  await checkDatabase();
  const { server, io } = create();
  const sweep = async () => {
    await Session.destroy({ where: { expiresAt: { [Op.lt]: new Date() } } });
    await storage.cleanup(storage);
  };
  const timer = setInterval(
    () => sweep().catch(() => console.error("Maintenance deferred")),
    900000,
  );
  server.listen(port, () =>
    console.log(JSON.stringify({ event: "listening", origin })),
  );
  const stop = () => {
    clearInterval(timer);
    io.close(async () => {
      await db.close();
    });
    server.closeIdleConnections();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
if (require.main === module)
  start().catch(async (error) => {
    console.error(
      "Startup failed.",
      error instanceof StartupError
        ? error.message
        : "Could not initialize the application.",
    );
    await db.close();
    process.exitCode = 1;
  });
module.exports = { create };
