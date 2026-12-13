const { User, Member } = require("../model");
const defaults = {
  online: true,
  allowDirect: true,
  messages: true,
  groups: true,
  sound: false,
  desktop: false,
};
const prefs = (u) => ({ ...defaults, ...u.settings });
function avatar(u) {
  return u.avatarKey
    ? "/media/avatar/user/" + u.id + "?v=" + +u.updatedAt
    : null;
}
function person(u) {
  if (!u || u.deletedAt)
    return { id: u?.id, name: "Deleted account", deleted: true };
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    bio: u.bio,
    status: u.status,
    avatar: avatar(u),
  };
}
function own(u) {
  return {
    ...person(u),
    email: u.email,
    phone: u.phone,
    settings: prefs(u),
    discoverEmail: !!u.discoverEmail,
    discoverPhone: !!u.discoverPhone,
  };
}
async function peers(userId) {
  const rooms = await Member.findAll({
    where: { userId },
    attributes: ["roomId"],
  });
  if (!rooms.length) return [];
  const others = await Member.findAll({
    where: { roomId: rooms.map((r) => r.roomId) },
    attributes: ["userId"],
    group: ["userId"],
  });
  return others.map((p) => p.userId);
}
function emit(io, ids, event, payload) {
  if (ids.length) io.to(ids.map((n) => "user:" + n)).emit(event, payload);
}
const active = (id, transaction) =>
  User.findOne({ where: { id, deletedAt: null }, transaction });
module.exports = { person, own, prefs, defaults, peers, emit, active };
