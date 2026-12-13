const assert = (ok, message = "Invalid request.", status = 400) => {
  if (!ok) throw Object.assign(Error(message), { public: true, status });
};
function problem(e) {
  if (e.public) return { status: e.status, message: e.message };
  if (e.name === "SequelizeUniqueConstraintError")
    return {
      status: 409,
      message: "Username, email or phone is already in use.",
    };
  if (e.code === "LIMIT_FILE_SIZE" || e.type === "entity.too.large")
    return { status: 413, message: "Upload or request is too large." };
  if (e.name === "MulterError" || e.type === "entity.parse.failed")
    return { status: 400, message: "Invalid request format." };
  console.error(
    JSON.stringify({
      event: "request_failure",
      kind: e.name,
      code: e.original?.code,
    }),
  );
  return {
    status: 503,
    message: "Service temporarily unavailable. Please retry.",
  };
}
function field(value, max, min = 0) {
  assert(
    typeof value === "string" &&
      value.trim().length >= min &&
      value.length <= max,
    `Use between ${min} and ${max} characters.`,
  );
  return value.trim();
}
function id(value) {
  assert(
    ((typeof value === "string" && /^[1-9]\d*$/.test(value)) ||
      typeof value === "number") &&
      Number.isSafeInteger(+value) &&
      +value > 0 &&
      +value <= 2147483647,
    "Invalid identifier.",
  );
  return +value;
}
function username(value) {
  assert(
    typeof value === "string" && /^[a-z0-9_.]{3,24}$/i.test(value),
    "Use 3–24 letters, digits, periods or underscores.",
  );
  const handle = value.toLowerCase();
  assert(
    ![
      "admin",
      "administrator",
      "system",
      "support",
      "official",
      "nexchat",
      "root",
      "moderator",
    ].includes(handle),
    "This username is reserved.",
  );
  return handle;
}
function phone(value) {
  const digits = value.replace(/[ ()+-]/g, "");
  assert(
    /^\+?[\d ()-]+$/.test(value) && /^\d{7,15}$/.test(digits),
    "Enter a valid phone number.",
  );
  return digits;
}
function password(value) {
  assert(
    typeof value === "string" &&
      value.trim().length >= 8 &&
      Buffer.byteLength(value) <= 72,
    "Choose at least 8 characters, up to 72 UTF-8 bytes.",
  );
  return value;
}
const direct = (a, b) => "dm-" + Math.min(a, b) + "-" + Math.max(a, b);
module.exports = {
  assert,
  problem,
  field,
  id,
  username,
  phone,
  password,
  direct,
};
