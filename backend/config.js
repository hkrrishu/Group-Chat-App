const path = require("node:path");
const env = process.env;
if (env.NODE_ENV !== "test")
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const port = Number(env.PORT || 3000);
const production = env.NODE_ENV === "production";
const origin =
  env.APP_ORIGIN || (!production ? "http://localhost:" + port : "");
if (
  !origin ||
  new URL(origin).origin !== origin ||
  !/^https?:/.test(origin) ||
  (production && !origin.startsWith("https://"))
)
  throw Error(
    "Set APP_ORIGIN to the exact public origin (HTTPS in production)",
  );
if (
  !env.DB_NAME ||
  !env.DB_USER ||
  !(env.DB_HOST || env.DB_SOCKET) ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535
)
  throw Error("Check DB_NAME, DB_USER, DB_HOST or DB_SOCKET, and PORT");
if (
  env.NODE_ENV === "test" &&
  (!/^nexchat_test_[a-f0-9]{12}$/.test(env.DB_NAME) ||
    !env.DB_SOCKET ||
    env.DB_SOCKET !== env.NEXCHAT_TEST_SOCKET)
)
  throw Error("Isolated MySQL socket and generated test schema required");
module.exports = {
  origin,
  port,
  secure: origin.startsWith("https:"),
  production,
};
