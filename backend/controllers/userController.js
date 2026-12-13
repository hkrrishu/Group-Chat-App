const { Op, col, where } = require("sequelize");
const bcrypt = require("bcrypt");
const { User, Session, Room, Member, db, Cleanup } = require("../model");
const {
  assert,
  field,
  username,
  phone,
  password,
} = require("../utils/validation");
const { issue, clear, currentId } = require("../middleware/auth");
const { own, person, defaults, peers, emit } = require("../services/people");
const fake = bcrypt.hashSync(require("node:crypto").randomUUID(), 12);
const io = (req) => req.app.get("io");
exports.signup = async (req, res) => {
  const b = req.body;
  const name = field(b.name, 100, 1),
    handle = username(b.username),
    email = field(b.email, 254, 5).toLowerCase(),
    number = phone(field(b.phone, 32, 7));
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Enter a valid email.");
  password(b.password);
  const hash = await bcrypt.hash(b.password, 12);
  await User.create({
    name,
    username: handle,
    email,
    emailKey: email,
    phone: number,
    phoneKey: number,
    password: hash,
  });
  res.status(201).json({ success: true });
};
exports.available = async (req, res) => {
  const handle = username(req.query.username);
  res.json({ available: !(await User.count({ where: { username: handle } })) });
};
exports.login = async (req, res) => {
  const value = field(req.body.identifier, 255, 1),
    pass = field(req.body.password, 1024, 1);
  let match;
  if (value.startsWith("@")) match = { username: value.slice(1).toLowerCase() };
  else if (value.includes("@")) match = { emailKey: value.toLowerCase() };
  else if (/^\+?[\d ()-]{7,}$/.test(value))
    match = { phoneKey: value.replace(/\D/g, "") };
  else match = { username: value.toLowerCase() };
  const user = await User.findOne({ where: { ...match, deletedAt: null } });
  const valid = await bcrypt.compare(req.body.password, user?.password || fake);
  assert(pass && user && valid, "Incorrect sign-in details.", 401);
  await db.transaction(async (t) => {
    const locked = await User.findByPk(user.id, { transaction: t, lock: true });
    assert(
      !locked.deletedAt && locked.password === user.password,
      "Sign in again.",
      401,
    );
    const previous = currentId(req.headers);
    if (previous)
      await Session.destroy({ where: { id: previous }, transaction: t });
    await issue(req, res, user.id, t);
    if (previous)
      t.afterCommit(() => {
        io(req)
          .in("session:" + previous)
          .disconnectSockets(true);
      });
  });
  res.json({ user: own(user) });
};
exports.me = (req, res) =>
  res.json({
    user: own(req.user),
    media: !!req.app.locals.storage.enabled,
    ai: !!req.app.locals.generate,
  });
exports.find = async (req, res) => {
  const q = field(req.query.q, 254, 2);
  const conditions = { id: { [Op.ne]: req.user.id }, deletedAt: null };
  if (q.includes("@") && !q.startsWith("@"))
    Object.assign(conditions, {
      emailKey: q.toLowerCase(),
      discoverEmail: true,
    });
  else if (/^\+?[\d ()-]{7,}$/.test(q))
    Object.assign(conditions, { phoneKey: phone(q), discoverPhone: true });
  else {
    const term = field(q.replace(/^@/, ""), 100, 2).toLowerCase();
    const pattern = "%" + term.replace(/[\\_%]/g, "\\$&") + "%";
    conditions[Op.or] = [
      { username: { [Op.like]: pattern } },
      ...(q.startsWith("@") ? [] : [{ name: { [Op.like]: pattern } }]),
    ];
  }
  const users = await User.findAll({
    where: conditions,
    attributes: {
      exclude: ["password", "email", "phone", "phoneKey", "emailKey"],
    },
    limit: 20,
    order: [
      [where(col("username"), q.replace(/^@/, "").toLowerCase()), "DESC"],
      ["username", "ASC"],
      ["id", "ASC"],
    ],
  });
  res.json({ users: users.map(person) });
};
exports.update = async (req, res) => {
  const b = req.body,
    changes = {};
  if ("name" in b) changes.name = field(b.name, 100, 1);
  if ("username" in b) changes.username = username(b.username);
  if ("bio" in b) changes.bio = field(b.bio, 280);
  if ("status" in b) changes.status = field(b.status, 100);
  for (const key of ["discoverPhone", "discoverEmail"])
    if (key in b) {
      assert(typeof b[key] === "boolean");
      changes[key] = b[key];
    }
  const user = await db.transaction(async (transaction) => {
    const u = await User.findByPk(req.user.id, { transaction, lock: true });
    assert(!u.deletedAt, "Account no longer active.", 401);
    if ("settings" in b) {
      assert(
        b.settings &&
          typeof b.settings === "object" &&
          !Array.isArray(b.settings),
      );
      for (const [key, value] of Object.entries(b.settings))
        assert(Object.hasOwn(defaults, key) && typeof value === "boolean");
      changes.settings = { ...u.settings, ...b.settings };
    }
    return u.update(changes, { transaction });
  });
  emit(io(req), [req.user.id, ...(await peers(user.id))], "refresh");
  res.json({ user: own(user) });
};
async function sensitive(req, apply) {
  const current = field(req.body.currentPassword, 1024, 1);
  const original = await User.findByPk(req.user.id);
  assert(
    current &&
      (await bcrypt.compare(req.body.currentPassword, original.password)),
    "Current password is incorrect.",
    403,
  );
  const audience = await peers(original.id);
  await db.transaction(async (transaction) => {
    const u = await User.findByPk(original.id, { transaction, lock: true });
    assert(
      !u.deletedAt && original.password === u.password,
      "Sign in again.",
      401,
    );
    await apply(u, transaction);
    await Session.destroy({ where: { userId: u.id }, transaction });
  });
  io(req)
    .in("user:" + original.id)
    .disconnectSockets(true);
  emit(io(req), audience, "refresh");
}
exports.password = async (req, res) => {
  const pass = password(req.body.password);
  assert(
    pass === req.body.confirm && pass !== req.body.currentPassword,
    "Confirm a different new password.",
  );
  await sensitive(req, async (u, transaction) =>
    u.update({ password: await bcrypt.hash(pass, 12) }, { transaction }),
  );
  clear(res);
  res.json({ success: true });
};
exports.remove = async (req, res) => {
  assert(req.body.confirm === "DELETE", "Type DELETE to confirm.");
  await sensitive(req, async (u, transaction) => {
    assert(
      !(await Room.count({
        where: { ownerId: u.id, deletedAt: null },
        transaction,
      })),
      "Transfer or delete the groups you own first.",
      409,
    );
    if (u.avatarKey)
      await Cleanup.create({ key: u.avatarKey }, { transaction });
    await Member.destroy({ where: { userId: u.id }, transaction });
    const tombstone = "deleted-" + require("crypto").randomUUID();
    await u.update(
      {
        deletedAt: new Date(),
        name: "Deleted account",
        email: tombstone,
        phone: tombstone,
        emailKey: null,
        phoneKey: null,
        username: null,
        avatarKey: null,
        password: "disabled",
        bio: null,
        status: null,
        settings: null,
      },
      { transaction },
    );
  });
  clear(res);
  res.json({ success: true });
};
exports.sessions = async (req, res) => {
  const sessions = await Session.findAll({
    where: { userId: req.user.id, expiresAt: { [Op.gt]: new Date() } },
    order: [["createdAt", "DESC"]],
    limit: 50,
  });
  res.json({
    sessions: sessions.map((s) => ({
      current: s.id === req.session.id,
      device: s.device,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
    })),
  });
};
exports.logout = async (req, res) => {
  const all = req.body.all === true;
  await Session.destroy({
    where: all ? { userId: req.user.id } : { id: req.session.id },
  });
  clear(res);
  io(req)
    .in(all ? "user:" + req.user.id : "session:" + req.session.id)
    .disconnectSockets(true);
  res.json({ success: true });
};
