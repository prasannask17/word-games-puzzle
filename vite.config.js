import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function wordsApiPlugin() {
  return {
    name: "words-api",
    configureServer(server) {
      server.middlewares.use("/api/topics", async (req, res) => {
        try {
          const { generateTopicIdeas } = await import("./api/topics.js");
          const url = new URL(req.url || "/", "http://localhost");
          const category = (url.searchParams.get("category") || "").trim();
          const topics = await generateTopicIdeas(category);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify({ topics }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: err.message }));
        }
      });

      server.middlewares.use("/api/words", async (req, res) => {
        try {
          const { generateTopicWords } = await import("./api/_lib/words.js");
          const url = new URL(req.url || "/", "http://localhost");
          const topic = (url.searchParams.get("topic") || "").trim();
          const easy = parseInt(url.searchParams.get("easy") || "0", 10);
          const medium = parseInt(url.searchParams.get("medium") || "0", 10);
          const hard = parseInt(url.searchParams.get("hard") || "0", 10);
          const tricky = parseInt(url.searchParams.get("tricky") || "0", 10);
          const ageCategory = (url.searchParams.get("ageCategory") || "").trim();
          const excludeParam = (url.searchParams.get("exclude") || "").trim();
          const exclude = excludeParam ? excludeParam.split(",").map((w) => w.trim().toUpperCase()).filter(Boolean) : [];

          if (!topic) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Missing topic" }));
            return;
          }

          const difficultyCounts = (easy || medium || hard || tricky) ? { easy, medium, hard, tricky } : null;
          const totalCount = difficultyCounts ? (easy + medium + hard + tricky) : 16;
          const result = await generateTopicWords(topic, { count: totalCount, difficultyCounts, ageCategory, exclude });
          const payload = Array.isArray(result)
            ? { words: result, fact: "" }
            : { words: result.words || [], fact: result.fact || "" };
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: err.message || "Failed to generate words" }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  Object.assign(process.env, env);

  return {
    plugins: [react(), wordsApiPlugin()],
  };
});
