const { assert } = require("../utils/validation");
const buckets = new Map();
setInterval(() => {
  for (const [key, b] of buckets)
    if (b.until <= Date.now()) buckets.delete(key);
}, 60000).unref();
function charge(key, max, ms = 60000) {
  let b = buckets.get(key);
  if (!b || b.until <= Date.now()) {
    b = { n: 0, until: Date.now() + ms };
    buckets.set(key, b);
  }
  assert(++b.n <= max, "Too many requests. Try again shortly.", 429);
}
const limit = (name, max, ms) => (req, res, next) => {
  charge(name + ":" + (req.user?.id || req.ip), max, ms);
  next();
};
module.exports = { charge, limit };
