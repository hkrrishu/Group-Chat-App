const { db, Room, Member, User } = require("../model");
const { QueryTypes } = require("sequelize");
const { assert, id, direct } = require("../utils/validation");
const { person, prefs, emit } = require("./people");
function roomKey(value) {
  assert(
    typeof value === "string" &&
      /^(dm-\d+-\d+|group-[\da-f-]{1,36})$/.test(value),
    "Choose a valid conversation.",
  );
  return value;
}
async function access(uid, key, t) {
  const roomId = roomKey(key);
  const room = await Room.findByPk(roomId, { transaction: t, lock: !!t });
  const self =
    room &&
    !room.deletedAt &&
    (await Member.findOne({ where: { userId: uid, roomId }, transaction: t }));
  assert(self, "Conversation unavailable.", 403);
  return { room, self, roomId };
}
async function participants(roomId, transaction) {
  return (
    await Member.findAll({
      where: { roomId },
      attributes: ["userId"],
      transaction,
    })
  ).map((m) => m.userId);
}
async function notify(io, roomId, event, payload) {
  const ids = await participants(roomId);
  emit(io, ids, event, payload);
}
function serialize(m) {
  const { mediaKey, ...rest } = m.toJSON();
  return { ...rest, media: !!mediaKey };
}
async function openDirect(uid, value) {
  const peerId = id(value);
  assert(peerId !== uid, "Choose another person.");
  const roomId = direct(uid, peerId);
  return db.transaction(async (transaction) => {
    const users = await User.findAll({
      where: { id: [uid, peerId], deletedAt: null },
      order: [["id", "ASC"]],
      transaction,
      lock: true,
    });
    assert(users.length === 2, "Account unavailable.", 404);
    const room = await Room.findByPk(roomId, { transaction, lock: true });
    if (!room) {
      assert(
        prefs(users.find((u) => u.id === peerId)).allowDirect,
        "This person is not accepting new chats.",
        403,
      );
      await Room.create({ id: roomId }, { transaction });
      await Member.bulkCreate(
        [uid, peerId].map((userId) => ({ userId, roomId })),
        { transaction },
      );
    }
    return roomId;
  });
}
function visible(u, io) {
  if (!u || u.deletedAt || !prefs(u).online) return person(u);
  return {
    ...person(u),
    online: !!io.sockets.adapter.rooms.get("user:" + u.id)?.size,
    lastSeen: u.lastSeen,
  };
}
async function list(io, uid, offset) {
  const rows = await db.query(
    `SELECT r.id, r.name,r.lastId,r.updatedAt,m.createdAt AS lastAt,r.ownerId, r.avatarKey IS NOT NULL AS hasAvatar,
 p.pinned,p.muted,p.archived,p.readId,p.baselineId,p.deliveredId,peer.userId AS peerId,peer.readId AS peerRead,peer.deliveredId AS peerDelivered,
 LEFT(m.message,140) AS preview,m.fileName,m.deletedAt AS removed,m.userId AS sender,
 (SELECT COUNT(*) FROM posts x WHERE x.roomId=r.id AND x.deletedAt IS NULL AND x.id>GREATEST(p.readId,p.baselineId) AND x.userId<>p.userId) AS unread
 FROM participants p JOIN rooms r ON r.id=p.roomId AND r.deletedAt IS NULL
 LEFT JOIN participants peer ON r.ownerId IS NULL AND peer.roomId=r.id AND peer.userId<>p.userId
 LEFT JOIN posts m ON m.id=r.lastId
 WHERE p.userId=? ORDER BY p.pinned DESC,COALESCE(m.createdAt,r.createdAt) DESC,r.lastId DESC,r.id LIMIT 101 OFFSET ?`,
    { type: QueryTypes.SELECT, replacements: [uid, offset] },
  );
  const people = await User.findAll({
    where: { id: rows.map((r) => r.peerId).filter(Boolean) },
    attributes: {
      exclude: ["password", "email", "phone", "phoneKey", "emailKey"],
    },
  });
  const map = new Map(people.map((u) => [u.id, visible(u, io)]));
  return {
    more: rows.length > 100,
    rooms: rows.slice(0, 100).map((r) => {
      const peer = r.ownerId
        ? null
        : map.get(r.peerId) || { name: "Deleted account", deleted: true };
      return {
        ...r,
        peer,
        name: peer?.name || r.name,
        avatar:
          peer?.avatar ||
          (r.hasAvatar
            ? "/media/avatar/group/" + r.id + "?v=" + +new Date(r.updatedAt)
            : null),
      };
    }),
  };
}
async function details(io, uid, key) {
  const { room } = await access(uid, key);
  const ids = await participants(key);
  const users = await User.findAll({
    where: { id: ids },
    order: [["name", "ASC"]],
    limit: 200,
  });
  return {
    description: room.description,
    members: users.map((u) => visible(u, io)),
  };
}
module.exports = {
  access,
  participants,
  notify,
  openDirect,
  serialize,
  list,
  details,
  roomKey,
};
