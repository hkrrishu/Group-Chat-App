
const { GoogleGenAI } = require("@google/genai");

const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY
    })
    : null;

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

// Generate suggestions using Gemini
async function generateAIResponse(prompt) {

    if (!ai) {
        const error = new Error("Gemini API key is missing");
        error.statusCode = 503;
        throw error;
    }

    const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
            temperature: 0.7,
            responseMimeType: "application/json"
        }
    });

    return JSON.parse(response.text);
}


// 1. PREDICTIVE TYPING
exports.getPredictiveSuggestions = async (req, res) => {

    try {

        const text = typeof req.body.text === "string"
            ? req.body.text.trim()
            : "";

        const recentMessages = Array.isArray(req.body.recentMessages)
            ? req.body.recentMessages
                .filter(item => typeof item === "string")
                .slice(-5)
            : [];

        const style = ["casual", "formal", "friendly"].includes(req.body.style)
            ? req.body.style
            : "casual";

        if (text.length < 3) {
            return res.status(200).json({
                success: true,
                suggestions: []
            });
        }

        if (text.length > 500) {
            return res.status(400).json({
                success: false,
                message: "Message draft is too long"
            });
        }

        const prompt = `
You are an AI typing assistant for a chat application.

The user is currently typing:
"${text}"

Recent conversation:
${recentMessages.join("\n")}

User's preferred tone: ${style}

Generate exactly 3 short and relevant continuations.

Rules:
1. Suggest the next words or phrases.
2. Do not repeat the existing message.
3. Do not complete the entire message.
4. Each suggestion should be under 8 words.
5. Keep suggestions natural and conversational.
6. Avoid inappropriate content.

Return ONLY valid JSON:
{
    "suggestions": [
        "suggestion 1",
        "suggestion 2",
        "suggestion 3"
    ]
}
`;

        const result = await generateAIResponse(prompt);

        const suggestions = Array.isArray(result.suggestions)
            ? result.suggestions
                .filter(item => typeof item === "string")
                .map(item => item.trim())
                .filter(item => item.length > 0 && item.length <= 100)
                .slice(0, 3)
            : [];

        return res.status(200).json({
            success: true,
            suggestions: suggestions
        });

    } catch (err) {

        console.log("Typing suggestion error:", err);

        return res.status(err.statusCode || 500).json({
            success: false,
            message: "Unable to generate suggestions"
        });

    }

};


// 2. SMART REPLIES
exports.getSmartReplies = async (req, res) => {

    try {

        const message = typeof req.body.message === "string"
            ? req.body.message.trim()
            : "";

        const recentMessages = Array.isArray(req.body.recentMessages)
            ? req.body.recentMessages
                .filter(item => typeof item === "string")
                .slice(-5)
            : [];

        const style = ["casual", "formal", "friendly"].includes(req.body.style)
            ? req.body.style
            : "casual";

        if (!message || message.length > 1000) {
            return res.status(400).json({
                success: false,
                message: "A valid message is required"
            });
        }

        const prompt = `
You are an AI smart reply assistant for a chat application.

The other person sent this message:
"${message}"

Recent conversation:
${recentMessages.join("\n")}

User's preferred tone: ${style}

Generate exactly 3 short replies.

Rules:
1. Replies must match the incoming message.
2. Give different possible responses.
3. Keep each reply under 12 words.
4. Do not invent facts about the user.
5. Avoid inappropriate content.

Return ONLY valid JSON:
{
    "replies": [
        "reply 1",
        "reply 2",
        "reply 3"
    ]
}
`;

        const result = await generateAIResponse(prompt);

        const replies = Array.isArray(result.replies)
            ? result.replies
                .filter(item => typeof item === "string")
                .map(item => item.trim())
                .filter(item => item.length > 0 && item.length <= 100)
                .slice(0, 3)
            : [];

        return res.status(200).json({
            success: true,
            replies: replies
        });

    } catch (err) {

        console.log("Smart replies error:", err);

        return res.status(err.statusCode || 500).json({
            success: false,
            message: "Unable to generate smart replies"
        });

    }

};
