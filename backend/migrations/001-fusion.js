const { QueryTypes } = require("sequelize");
const { createHash } = require("node:crypto");
const {
  db,
  User,
  Room,
  Member,
  Post,
  Session,
  Migration,
  Cleanup,
} = require("../model");
const { direct, phone } = require("../utils/validation");
const version = "001-fusion";
const fingerprint = (value) =>
  createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
async function schema(tables) {
  const qi = db.getQueryInterface();
  if (!tables.has("users")) await User.sync();
  else {
    const cols = await qi.describeTable("users");
    for (const name of [
      "username",
      "phoneKey",
      "emailKey",
      "bio",
      "status",
      "avatarKey",
      "settings",
      "lastSeen",
      "deletedAt",
      "discoverEmail",
      "discoverPhone",
    ]) {
      if (!cols[name])
        await qi.addColumn("users", name, {
          type: User.rawAttributes[name].type,
          allowNull: true,
        });
    }
    const indexes = await qi.showIndex("users");
    for (const name of ["username", "phoneKey", "emailKey", "name"]) {
      if (
        !indexes.some(
          (i) =>
            (name === "name" || i.unique) &&
            i.fields.length === 1 &&
            i.fields[0].attribute === name,
        )
      )
        await qi.addIndex("users", [name], { unique: name !== "name" });
    }
  }
  for (const model of [Session, Room, Member, Post, Cleanup, Migration])
    await model.sync();
}
// Only split at potential separators. Hyphens inside addresses are legal.
function resolveRoom(value, addresses) {
  const pairs = new Map();
  for (let i = value.indexOf("-"); i >= 0; i = value.indexOf("-", i + 1)) {
    const left = value.slice(0, i),
      right = value.slice(i + 1);
    const a = addresses.get(left),
      b = addresses.get(right);
    if (a && b && a !== b && left < right) pairs.set(direct(a, b), [a, b]);
  }
  if (pairs.size === 1) return [...pairs][0];
}
async function importData(tables, transaction) {
  const options = { transaction };
  const select = (sql, replacements) =>
    db.query(sql, { type: QueryTypes.SELECT, replacements, transaction });
  const users = await User.findAll({
    ...options,
    attributes: ["id", "email", "phone", "username"],
    raw: true,
  });
  const addresses = new Map(users.map((u) => [u.email, u.id]));
  const ids = new Set(addresses.values());
  for (const u of users) {
    let phoneKey;
    try {
      phoneKey = phone(u.phone.trim());
    } catch {
      phoneKey = u.phone.trim();
    }
    await User.update(
      { emailKey: u.email.trim().toLowerCase(), phoneKey },
      { ...options, where: { id: u.id }, silent: true },
    );
  }
  const groups = new Set();
  if (tables.has("groups") && tables.has("groupmembers")) {
    for (const g of await select("SELECT * FROM `groups`")) {
      const roomId = "group-" + g.id;
      const people = await select(
        "SELECT userId FROM groupmembers WHERE groupId=?",
        [g.id],
      );
      if (!people.some((m) => m.userId === g.createdBy))
        throw Error("Invalid group owner");
      groups.add(roomId);
      await Room.create(
        {
          id: roomId,
          name: g.name,
          ownerId: g.createdBy,
          createdAt: g.createdAt,
          updatedAt: g.updatedAt,
        },
        options,
      );
      await Member.bulkCreate(
        people.map(({ userId }) => ({ userId, roomId })),
        options,
      );
    }
  }
  const sources = ["messages", "ArchivedChats"].filter((t) =>
    tables.has(t.toLowerCase()),
  );
  const unresolved = new Map();
  const rooms = new Set();
  let imported = 0,
    duplicates = 0;
  // Merge two ordered streams with a bounded cursor. An overlapping identical
  // copy at the archive boundary keeps a single post. Different copies survive.
  const streams = sources.map((table) => ({ table, rows: [], done: false }));
  async function next(stream) {
    if (!stream.rows.length && !stream.done) {
      const c = stream.cursor;
      stream.rows = await select(
        "SELECT * FROM `" +
          tables.get(stream.table.toLowerCase()) +
          "` " +
          (c ? "WHERE createdAt > ? OR (createdAt = ? AND id > ?) " : "") +
          "ORDER BY createdAt,id LIMIT 300",
        c ? [c.createdAt, c.createdAt, c.id] : [],
      );
      stream.done = stream.rows.length < 300;
    }
    return stream.rows[0];
  }
  let previous;
  while (true) {
    for (const s of streams) await next(s);
    const stream = streams
      .filter((s) => s.rows.length)
      .sort(
        (a, b) =>
          a.rows[0].createdAt - b.rows[0].createdAt ||
          a.rows[0].id - b.rows[0].id,
      )[0];
    if (!stream) break;
    const m = (stream.cursor = stream.rows.shift());
    const sig = JSON.stringify([
      m.id,
      m.roomId,
      m.userId,
      m.message,
      m.type,
      m.mediaKey,
      m.fileName,
      m.mimeType,
      m.createdAt,
    ]);
    if (sig === previous) {
      duplicates++;
      continue;
    }
    previous = sig;
    let roomId = m.roomId;
    const mapping = resolveRoom(roomId, addresses);
    if (
      !ids.has(m.userId) ||
      (!groups.has(roomId) && !mapping?.[1].includes(m.userId))
    ) {
      const key = fingerprint(roomId);
      unresolved.set(key, (unresolved.get(key) || 0) + 1);
      continue;
    }
    if (mapping) {
      roomId = mapping[0];
      if (!rooms.has(roomId)) {
        await Room.create({ id: roomId, createdAt: m.createdAt }, options);
        await Member.bulkCreate(
          mapping[1].map((userId) => ({ userId, roomId })),
          options,
        );
        rooms.add(roomId);
      }
    }
    const post = await Post.create(
      {
        ...m,
        id: undefined,
        roomId,
        clientId: "legacy-" + stream.table + "-" + m.id,
      },
      options,
    );
    await Room.update(
      { lastId: post.id, updatedAt: m.createdAt },
      { where: { id: roomId }, ...options },
    );
    imported++;
  }
  await db.query(
    "UPDATE participants p JOIN rooms r ON p.roomId=r.id SET p.baselineId=r.lastId",
    { transaction },
  );
  await Migration.create({ id: version }, options);
  return {
    accounts: users.length,
    groups: groups.size,
    directs: rooms.size,
    imported,
    duplicates,
    unresolved: Object.fromEntries(unresolved),
  };
}
async function migrate() {
  const lock = await db.connectionManager.getConnection({ type: "WRITE" });
  const query = (sql) =>
    new Promise((resolve, reject) =>
      lock.query(sql, (e, r) => (e ? reject(e) : resolve(r))),
    );
  try {
    const [row] = await query(
      "SELECT GET_LOCK('nexchat.fusion.migration',0) AS acquired",
    );
    if (!row.acquired) throw Error("Migration already running");
    const tables = new Map(
      (await db.getQueryInterface().showAllTables()).map((t) => [
        t.toLowerCase(),
        t,
      ]),
    );
    if (tables.has("migrations") && (await Migration.findByPk(version)))
      return { alreadyApplied: true };
    await schema(tables);
    return await db.transaction((t) => importData(tables, t));
  } finally {
    await query("SELECT RELEASE_LOCK('nexchat.fusion.migration')");
    db.connectionManager.releaseConnection(lock);
  }
}
if (require.main === module)
  migrate()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((e) => {
      console.error(
        "Migration stopped.",
        e.name,
        e.original?.code || "",
        e.name === "SequelizeUniqueConstraintError"
          ? "Review normalized contact collisions before retrying."
          : "Check schema, legacy group ownership and database privileges.",
      );
      process.exitCode = 1;
    })
    .finally(() => db.close());
module.exports = { migrate, resolveRoom, version };
