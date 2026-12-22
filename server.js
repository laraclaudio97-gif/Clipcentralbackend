
const express = require("express");
const cors = require("cors");
const ffmpeg = require("ffmpeg-static");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "ClipCentral AI Backend"
  });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "healthy" });
});

app.post("/api/clip-url", async (req, res) => {
  let folder;

  try {
    const { videoUrl, start, end } = req.body;

    if (!videoUrl || typeof videoUrl !== "string") {
      return res.status(400).json({
        error: "Please provide a video URL."
      });
    }

    const startTime = Number(start);
    const endTime = Number(end);

    if (
      !Number.isFinite(startTime) ||
      !Number.isFinite(endTime) ||
      startTime < 0 ||
      endTime <= startTime ||
      endTime - startTime > 180
    ) {
      return res.status(400).json({
        error: "Choose a valid clip section up to 180 seconds."
      });
    }

    const parsed = new URL(videoUrl);

    if (!["https:", "http:"].includes(parsed.protocol)) {
      return res.status(400).json({
        error: "Use a valid public video URL."
      });
    }

    folder = path.join(
      os.tmpdir(),
      "clipcentral-" + crypto.randomUUID()
    );

    fs.mkdirSync(folder, { recursive: true });

    const inputPath = path.join(folder, "input-video");
    const outputPath = path.join(folder, "clip.mp4");

    const response = await fetch(parsed, {
      signal: AbortSignal.timeout(120000)
    });

    if (!response.ok || !response.body) {
      throw new Error("Could not retrieve the video URL.");
    }

    const contentType =
      response.headers.get("content-type") || "";

    if (!contentType.toLowerCase().startsWith("video/")) {
      throw new Error(
        "That link did not return a direct video file. YouTube watch links are not supported by this endpoint."
      );
    }

    const length = Number(
      response.headers.get("content-length") || 0
    );

    if (length > 500 * 1024 * 1024) {
      throw new Error("Video is larger than the 500 MB limit.");
    }

    let downloaded = 0;

    const limitedStream = new Readable({
      read() {}
    });

    (async () => {
      try {
        for await (const chunk of Readable.fromWeb(response.body)) {
          downloaded += chunk.length;

          if (downloaded > 500 * 1024 * 1024) {
            throw new Error("Video is larger than the 500 MB limit.");
          }

          if (!limitedStream.push(chunk)) {
            // Backpressure is handled by the file pipeline.
          }
        }

        limitedStream.push(null);
      } catch (error) {
        limitedStream.destroy(error);
      }
    })();

    await pipeline(
      limitedStream,
      fs.createWriteStream(inputPath)
    );

    await new Promise((resolve, reject) => {
      const process = spawn(ffmpeg, [
        "-y",
        "-ss", String(startTime),
        "-i", inputPath,
        "-t", String(endTime - startTime),
        "-c:v", "libx264",
        "-c:a", "aac",
        "-movflags", "+faststart",
        outputPath
      ]);

      let errors = "";

      process.stderr.on("data", data => {
        errors += data.toString();
      });

      process.on("error", reject);

      process.on("close", code => {
        if (code === 0) resolve();
        else reject(new Error("Video processing failed: " + errors.slice(-1000)));
      });
    });

    res.download(outputPath, "clipcentral-clip.mp4", () => {
      fs.rm(folder, { recursive: true, force: true }, () => {});
    });

  } catch (error) {
    if (folder) {
      fs.rm(folder, { recursive: true, force: true }, () => {});
    }

    console.error(error);

    res.status(500).json({
      error: error.message || "Could not create the clip."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("ClipCentral backend running on port " + PORT);
});
