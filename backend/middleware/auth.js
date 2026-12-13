const crypto = require("node:crypto");
const { Op } = require("sequelize");
const { Session, User } = require("../model");
const { secure } = require("../config");
const { assert } = require("../utils/validation");
const cookie = secure ? "__Host-nexchat" : "nexchat";
const options = { httpOnly: true, sameSite: "lax", secure, path: "/" };
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const lifetime = 7 * 86400000;
async function issue(req, res, userId, transaction) {
  const token = crypto.randomBytes(32).toString("hex");
  await Session.create(
    {
      id: hash(token),
      userId,
      device: (req.get("user-agent") || "Browser").slice(0, 240),
      expiresAt: new Date(Date.now() + lifetime),
    },
    { transaction },
  );
  transaction.afterCommit(() =>
    res.cookie(cookie, token, { ...options, maxAge: lifetime }),
  );
}
function currentId(headers) {
  const token = headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  return token && hash(token);
}
async function identify(headers) {
  return verify(currentId(headers));
}
async function verify(key) {
  const session =
    key &&
    (await Session.findOne({
      where: { id: key, expiresAt: { [Op.gt]: new Date() } },
    }));
  const user =
    session &&
    (await User.findOne({
      where: { id: session.userId, deletedAt: null },
      attributes: { exclude: ["password"] },
    }));
  assert(user, "Sign in again to continue.", 401);
  return { session, user };
}
async function auth(req, res, next) {
  Object.assign(req, await identify(req.headers));
  assert(
    !req.get("X-Account") || req.get("X-Account") === String(req.user.id),
    "Account changed. Sign in again.",
    401,
  );
  next();
}
function clear(res) {
  res.clearCookie(cookie, options);
}
module.exports = { issue, auth, identify, verify, clear, currentId };
