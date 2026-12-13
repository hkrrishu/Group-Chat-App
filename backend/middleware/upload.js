const multer = require("multer");
const os = require("node:os");
const fs = require("node:fs/promises");
const path = require("node:path");
const { assert } = require("../utils/validation");
const { available } = require("../utils/s3");
const sharp = require("sharp");
const allowed = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "application/pdf",
  "application/zip",
  "text/plain",
];
async function validate(file, avatar) {
  assert(file?.size, "Choose a nonempty file.");
  const { fileTypeFromFile } = await import("file-type");
  let mime;
  try {
    mime = (await fileTypeFromFile(file.path))?.mime;
    if (!mime && file.mimetype === "text/plain" && file.size <= 1024 * 1024) {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await fs.readFile(file.path),
      );
      if (!text.includes("\0")) mime = "text/plain";
    }
  } catch {
    assert(false, "Unreadable file.", 415);
  }
  assert(
    allowed.includes(mime) && file.mimetype === mime,
    "File content must match a supported image, video, PDF, ZIP or text file.",
    415,
  );
  if (avatar || mime.startsWith("image/")) {
    assert(mime.startsWith("image/"), "Choose an image.", 415);
    try {
      const image = sharp(file.path, {
        limitInputPixels: 32000000,
        failOn: "error",
      });
      if (avatar) {
        await image
          .rotate()
          .resize(512, 512, { fit: "cover" })
          .webp()
          .toFile(file.path + ".webp");
        file.path += ".webp";
        mime = "image/webp";
      } else await image.resize(32).toBuffer();
    } catch {
      assert(false, "Invalid image or resolution above 32 megapixels.", 415);
    }
  }
  return {
    type: mime.startsWith("video/")
      ? "video"
      : mime.startsWith("image/")
        ? "image"
        : "file",
    mimeType: mime,
    fileName:
      path
        .basename(file.originalname)
        .replace(/[^\p{L}\p{N} ._-]/gu, "_")
        .slice(-160) || "attachment",
  };
}
module.exports = (avatar, handler) => async (req, res) => {
  available(req);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nexchat-"));
  try {
    const upload = multer({
      dest: dir,
      limits: {
        files: 1,
        fileSize: (avatar ? 4 : 20) * 1024 * 1024,
        fields: 6,
        parts: 9,
        fieldSize: 32768,
      },
    }).single("file");
    await new Promise((resolve, reject) =>
      upload(req, res, (e) => (e ? reject(e) : resolve())),
    );
    const meta = await validate(req.file, avatar);
    await handler(req, res, meta);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};
