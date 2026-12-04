
const express = require("express");

const router = express.Router();

const authenticate = require("../middleware/auth");

const aiController = require("../controllers/aiController");

router.post(
    "/typing-suggestions",
    authenticate,
    aiController.getPredictiveSuggestions
);

router.post(
    "/smart-replies",
    authenticate,
    aiController.getSmartReplies
);

module.exports = router;
