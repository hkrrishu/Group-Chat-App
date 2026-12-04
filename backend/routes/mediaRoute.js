const express = require("express");
const router = express.Router();

const authenticate = require("../middleware/auth");
const upload = require("../middleware/upload");
const mediaController = require("../controllers/mediaController");

router.post(
    "/upload",
    authenticate,
    upload.single("file"),
    mediaController.uploadMedia
);

module.exports = router;