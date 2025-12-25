require('dotenv').config();
const admin = require("firebase-admin");
const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

// Load Firebase Service Account from environment variables
const serviceAccount = {
    project_id: process.env.FB_PROJECT_ID,
    private_key: process.env.FB_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    client_email: process.env.FB_CLIENT_EMAIL,
};

// Initialize Firebase only if credentials are provided
if (serviceAccount.project_id && serviceAccount.private_key && serviceAccount.client_email) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
    console.log("Firebase Admin initialized successfully.");
} else {
    console.warn("Firebase credentials missing. Push notifications will fail.");
    // For local testing, fallback to local file if it exists
    try {
        const localDevKey = require("./serviceAccountKey.json");
        admin.initializeApp({ credential: admin.credential.cert(localDevKey) });
        console.log("Using local serviceAccountKey.json for development.");
    } catch (e) {
        console.error("No Firebase credentials found (env or local file).");
    }
}

const app = express();
const port = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY;

if (!API_KEY) {
    console.error("FATAL ERROR: API_KEY environment variable is not defined.");
    process.exit(1);
}

// Security: Rate Limiting
const registrationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per window
    message: { error: "Too many registrations from this IP, please try again later" }
});

const notificationLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 10, // Limit each IP to 10 notification triggers per minute
    message: { error: "Rate limit exceeded. Slow down your tests!" }
});

app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public"));

let deviceTokens = new Map();

app.post("/register-token", registrationLimiter, (req, res) => {
    const { token, appId } = req.body;
    if (!token) return res.status(400).send({ error: "Token required" });
    if (token.length < 20) return res.status(400).send({ error: "Invalid token" });

    deviceTokens.set(token, appId || "unknown");
    console.log(`Token registered for ${appId}: ${token.substring(0, 10)}...`);
    res.status(200).send({ success: true });
});

app.get("/tokens", (req, res) => {
    // Only return tokens if valid API Key is provided (prevents snooping)
    const headerKey = req.headers["x-api-key"];
    if (headerKey !== API_KEY) {
        return res.status(401).send({ error: "Unauthorized" });
    }

    const result = Array.from(deviceTokens.entries()).map(([token, appId]) => ({
        token,
        appId
    }));
    res.status(200).send(result);
});

app.post("/send-notification", notificationLimiter, (req, res) => {
    const headerKey = req.headers["x-api-key"];
    if (headerKey !== API_KEY) {
        return res.status(401).send({ error: "Unauthorized" });
    }

    const { token, title, body } = req.body;
    if (!token || !title || !body) {
        return res.status(400).send({ error: "Missing fields" });
    }

    const message = {
        notification: { title, body },
        token: token
    };

    admin.messaging().send(message)
        .then((response) => {
            res.status(200).send({ success: true, messageId: response });
        })
        .catch((error) => {
            console.error("FCM Error:", error);
            res.status(500).send({ error: error.message });
        });
});

app.listen(port, () => {
    console.log(`Timely Backend running on port ${port}`);
});
