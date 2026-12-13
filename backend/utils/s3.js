const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { createReadStream } = require("node:fs");
const { stat } = require("node:fs/promises");
const { Cleanup } = require("../model");
const { Op } = require("sequelize");
const { assert } = require("./validation");
const env = process.env;
const Bucket = env.AWS_BUCKET_NAME;
const enabled = !!(Bucket && env.AWS_REGION);
const client =
  enabled && new S3Client({ region: env.AWS_REGION, maxAttempts: 2 });
async function put(Key, path, ContentType) {
  const { size } = await stat(path);
  await client.send(
    new PutObjectCommand({
      Bucket,
      Key,
      Body: createReadStream(path),
      ContentLength: size,
      ContentType,
      ServerSideEncryption: "AES256",
    }),
    { abortSignal: AbortSignal.timeout(45000) },
  );
}
async function sign(Key, mime) {
  const inline =
    /^(image\/(jpeg|webp|gif|png)|video\/(mp4|webm|quicktime))$/.test(mime);
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket,
      Key,
      ResponseContentType: inline ? mime : "application/octet-stream",
      ResponseContentDisposition: inline ? "inline" : "attachment",
    }),
    { expiresIn: 300 },
  );
}
const remove = (Key) =>
  client.send(new DeleteObjectCommand({ Bucket, Key }), {
    abortSignal: AbortSignal.timeout(8000),
  });
async function cleanup(storage) {
  if (!storage.enabled) return;
  const rows = await Cleanup.findAll({
    where: { createdAt: { [Op.lt]: new Date(Date.now() - 3600000) } },
    limit: 50,
  });
  for (const row of rows)
    try {
      await storage.remove(row.key);
      await row.destroy();
    } catch {
      console.warn("Object cleanup deferred");
    }
}
function available(req) {
  assert(
    req.app.locals.storage.enabled,
    "File storage is unavailable. Please try again later.",
    503,
  );
  return req.app.locals.storage;
}
module.exports = { enabled, put, sign, remove, available, cleanup };
