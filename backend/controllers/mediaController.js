const { randomUUID } = require("crypto");
const { db, User, Cleanup } = require("../model");
const { available } = require("../utils/s3");
const { assert, id } = require("../utils/validation");
const { access, notify } = require("../services/rooms");
const { send, lookup, clientKey } = require("../services/messages");
const { peers, emit } = require("../services/people");
async function stage(req, mime, save) {
  const storage = available(req),
    key = "fusion/" + randomUUID();
  const pending = await Cleanup.create({ key });
  try {
    await storage.put(key, req.file.path, mime);
    assert(!req.aborted && !req.res.destroyed, "Upload cancelled.", 409);
    return await save(key);
  } catch (e) {
    if (e.public || e.name?.startsWith("Sequelize")) throw e;
    assert(false, "Storage unavailable. Try again later.", 503);
  } finally {
    // Only unclaimed staging entries remain. A committed post or avatar
    // claims its key in the same transaction as the database write.
    if (await Cleanup.findByPk(key)) {
      try {
        await storage.remove(key);
        await pending.destroy();
      } catch {
        console.warn("Object cleanup deferred");
      }
    }
  }
}
exports.upload = async (req, res, meta) => {
  const { roomId, clientId } = req.body;
  clientKey(clientId);
  await access(req.user.id, roomId);
  const result = await stage(req, meta.mimeType, (key) =>
    send(req.app.get("io"), req.user.id, req.body, { ...meta, mediaKey: key }),
  );
  res.json(result);
};
exports.link = async (req, res) => {
  const { roomId } = await access(req.user.id, req.params.room);
  const post = await lookup(roomId, req.params.id);
  assert(post.mediaKey, "No file attached.", 404);
  res.json({ url: await available(req).sign(post.mediaKey, post.mimeType) });
};
exports.avatar = async (req, res) => {
  const { kind, key } = req.params;
  let target;
  if (kind === "group") target = (await access(req.user.id, key)).room;
  else target = await User.findByPk(id(key));
  assert(target?.avatarKey && !target.deletedAt, "Avatar unavailable.", 404);
  res.json({ url: await available(req).sign(target.avatarKey, "image/webp") });
};
exports.set = async (req, res, meta) => {
  const uid = req.user.id,
    group = req.params.room;
  if (group)
    assert(
      (await access(uid, group)).room.ownerId === uid,
      "Permission denied.",
      403,
    );
  const save = (key) =>
    db.transaction(async (transaction) => {
      const target = group
        ? (await access(uid, group, transaction)).room
        : await User.findByPk(uid, { transaction, lock: true });
      assert(
        !target.deletedAt && (!group || target.ownerId === uid),
        "Permission denied.",
        403,
      );
      if (target.avatarKey)
        await Cleanup.create({ key: target.avatarKey }, { transaction });
      await target.update({ avatarKey: key }, { transaction });
      if (key) await Cleanup.destroy({ where: { key }, transaction });
    });
  if (req.method === "DELETE") await save(null);
  else await stage(req, meta.mimeType, save);
  const io = req.app.get("io");
  if (group) await notify(io, group, "refresh");
  else emit(io, [uid, ...(await peers(uid))], "refresh");
  res.json({ success: true });
};
