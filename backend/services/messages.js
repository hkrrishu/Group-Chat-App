const { db, Member, Post, User } = require("../model");
const { Op } = require("sequelize");
const { access, notify, serialize, participants } = require("./rooms");
const { emit, person } = require("./people");
const { assert, id, field } = require("../utils/validation");
const { charge } = require("../middleware/rateLimit");
function clientKey(key) {
  assert(
    typeof key === "string" &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key),
    "Missing message identifier.",
  );
  return key.toLowerCase();
}
async function lookup(roomId, value, transaction) {
  const post = await Post.findOne({
    where: { roomId, id: id(value), deletedAt: null },
    transaction,
  });
  assert(post, "Message unavailable.", 404);
  return post;
}
async function send(io, uid, data, media = {}) {
  charge("send:" + uid, 90);
  const message = field(data?.message ?? "", 8000);
  const clientId = clientKey(data?.clientId);
  assert(message || media.mediaKey, "Write a message first.");
  const result = await db.transaction(async (transaction) => {
    const { room, roomId } = await access(uid, data.roomId, transaction);
    const audience = await participants(roomId, transaction);
    assert(
      room.ownerId || audience.length === 2,
      "Recipient unavailable.",
      403,
    );
    const old = await Post.findOne({
      where: { userId: uid, clientId },
      transaction,
    });
    if (old) {
      assert(old.roomId === roomId, "Message identifier already used.", 409);
      return { post: serialize(old), duplicate: true };
    }
    const replyId = data.replyId
      ? (await lookup(roomId, data.replyId, transaction)).id
      : null;
    const post = await Post.create(
      { userId: uid, clientId, message, roomId, replyId, ...media },
      { transaction },
    );
    if (media.mediaKey)
      await require("../model").Cleanup.destroy({
        where: { key: media.mediaKey },
        transaction,
      });
    await room.update({ lastId: post.id }, { transaction });
    return { post: serialize(post) };
  });
  if (!result.duplicate) {
    try {
      if (result.post.roomId.startsWith("group-"))
        result.post.author = person(await User.findByPk(uid));
      await notify(io, data.roomId, "post", result.post);
    } catch {
      console.warn("Live notification deferred to history sync");
    }
  }
  return result;
}
async function history(uid, q) {
  const { roomId } = await access(uid, q.roomId);
  const where = { roomId };
  assert(!(q.after && q.before));
  if (q.before) where.id = { [Op.lt]: id(q.before) };
  if (q.after) where.id = { [Op.gt]: q.after === "0" ? 0 : id(q.after) };
  if (q.search)
    where.message = {
      [Op.like]: "%" + field(q.search, 80, 1).replace(/[\\%_]/g, "\\$&") + "%",
    };
  if (q.media === "1") where.mediaKey = { [Op.ne]: null };
  const rows = await Post.findAll({
    where,
    limit: 41,
    order: [["id", q.after ? "ASC" : "DESC"]],
  });
  const posts = rows.slice(0, 40).map(serialize);
  const authors = roomId.startsWith("group-")
    ? await User.findAll({
        where: { id: [...new Set(posts.map((p) => p.userId))] },
        attributes: [
          "id",
          "name",
          "username",
          "deletedAt",
          "avatarKey",
          "updatedAt",
        ],
      })
    : [];
  return {
    posts: q.after ? posts : posts.reverse(),
    more: rows.length > 40,
    authors: authors.map(person),
  };
}
async function receipt(io, uid, data) {
  const { roomId, self } = await access(uid, data?.roomId);
  const value = id(data?.id);
  assert(["read", "delivered"].includes(data.kind));
  if ((data.kind === "read" ? self.readId : self.deliveredId) >= value) return;
  assert(await Post.count({ where: { roomId, id: value } }));
  for (const key of data.kind === "read"
    ? ["readId", "deliveredId"]
    : ["deliveredId"])
    await Member.update(
      { [key]: value },
      { where: { id: self.id, [key]: { [Op.lt]: value } } },
    );
  const receipt = { userId: uid, roomId, id: value, kind: data.kind };
  if (roomId.startsWith("dm-")) await notify(io, roomId, "receipt", receipt);
  else emit(io, [uid], "receipt", receipt);
}
async function change(io, uid, key, value, data) {
  const result = await db.transaction(async (transaction) => {
    const { roomId } = await access(uid, key, transaction);
    const m = await lookup(roomId, value, transaction);
    if (data.action === "react") {
      assert(
        ["❤️", "😂", "👍", "🔥", "🎉", "😮"].includes(data.emoji),
        "Unsupported reaction.",
      );
      const map = { ...m.reactions };
      if (map[uid] === data.emoji) delete map[uid];
      else map[uid] = data.emoji;
      m.reactions = map;
    } else {
      assert(m.userId === uid, "Only the author can change this message.", 403);
      if (data.action === "edit") {
        m.message = field(data.message, 8000, 1);
        m.editedAt = new Date();
      } else {
        assert(data.action === "delete");
        if (m.mediaKey)
          await require("../model").Cleanup.create(
            { key: m.mediaKey },
            { transaction },
          );
        m.set({
          message: null,
          deletedAt: new Date(),
          mediaKey: null,
          fileName: null,
          mimeType: null,
          reactions: null,
          replyId: null,
        });
      }
    }
    m.revision++;
    await m.save({ transaction });
    return serialize(m);
  });
  await notify(io, key, "changed", result);
  return result;
}
module.exports = { send, history, receipt, change, lookup, clientKey };
