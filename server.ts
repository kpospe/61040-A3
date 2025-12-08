// server.ts
//
// Minimal Express server exposing the AI-augmented planner as a JSON API.

import express from "express";
import { createGeminiClient } from "./gemini-llm";
import { AvailabilityPlanner } from "./availability-llm";
import { AvailabilityMessage } from "./availability-types";

const app = express();
app.use(express.json());

const llm = createGeminiClient();
const planner = new AvailabilityPlanner(llm);

/**
 * POST /api/availability/plan
 * Body: {
 *   "messages": [{ "userId": "u1", "message": "..." }, ...],
 *   "timezone": "America/New_York",
 *   "windowDescription": "this week, Wed–Sun evenings",
 *   "promptLevel": "minimal" | "base" | "maximal"
 * }
 */
app.post("/api/availability/plan", async (req, res) => {
  try {
    const {
      messages,
      timezone = "America/New_York",
      windowDescription = "this week",
      promptLevel = "base",
    } = req.body ?? {};

    if (!Array.isArray(messages)) {
      return res
        .status(400)
        .json({ error: "`messages` must be an array of {userId,message}" });
    }

    const castMessages: AvailabilityMessage[] = messages.map((m: any) => ({
      userId: String(m.userId),
      message: String(m.message ?? ""),
    }));

    const result = await planner.plan(castMessages, {
      timezone,
      windowDescription,
      promptLevel,
    });

    res.json(result);
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: String(err?.message ?? err) });
  }
});

const port = process.env.PORT ?? 3000;
app.listen(port, () => {
  console.log(`Availability planner server listening on http://localhost:${port}`);
});
