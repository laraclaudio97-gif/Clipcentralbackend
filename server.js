const express = require("express");
const cors = require("cors");
const multer = require("multer");

const app = express();

app.use(cors());
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 500 * 1024 * 1024
  }
});

// Check if backend is running
app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "ClipCentral AI Backend"
  });
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "healthy" });
});

// Receive a video upload
app.post("/api/upload", upload.single("video"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: "Please upload a video."
    });
  }

  res.json({
    success: true,
    message: "Video received successfully!",
    filename: req.file.originalname,
    size: req.file.size,
    nextStep: "AI video analysis needs to be connected."
  });
});

// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`ClipCentral backend running on port ${PORT}`);
});