
const express = require("express");
const messageController = require("../controllers/messageController");
const authenticate = require("../middleware/auth");

const router = express.Router();

router.post("/send", authenticate, messageController.sendMessage);
router.get("/get", authenticate, messageController.getMessages);

module.exports = router;
