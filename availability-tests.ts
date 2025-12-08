// availability-tests.ts
//
// Driver for A3 experiments: runs concrete scenarios against the
// AI-augmented AvailabilityPlanner and prints the results.
//
// Usage (after `npm run build`):
//   node dist/availability-tests.js            # defaults to scenario1 + base
//   node dist/availability-tests.js scenario2 minimal
//   node dist/availability-tests.js scenario3 maximal
//
// This file is meant to support the “3 test cases + 3 prompt variants”
// section of Assignment 3. You can map your written experiment
// descriptions directly to the scenarios below.

import { createGeminiClient } from "./gemini-llm";
import {
  AvailabilityPlanner,
  AvailabilityPlannerOptions,
  PromptLevel,
} from "./availability-llm";
import { AvailabilityMessage } from "./availability-types";

// ---------- Scenarios ----------
//
// Each scenario is a full “story” of user messages that the planner
// will feed to the LLM. These should line up with the 3 experiments
// you describe in the README.

/**
 * Scenario 1 – Clear, mostly well-structured availability.
 * - Tests whether the LLM cleanly handles fairly literal phrases and
 *   finds a small set of obvious overlaps.
 */
const scenario1Messages: AvailabilityMessage[] = [
  {
    userId: "bre",
    message:
      "I’m free most weeknights after 6pm except Wednesday. Prefer 7–9pm.",
  },
  {
    userId: "alex",
    message:
      "Tuesday and Thursday evenings after 5:30pm are good. I cannot do Fridays.",
  },
  {
    userId: "kim",
    message:
      "This week I’m only free Tue or Thu between 6pm and 8pm, and Sunday 3–6pm.",
  },
];

/**
 * Scenario 2 – Vague/ambiguous language and partial ranges.
 * - Tests how conservative the LLM is when phrases like “late
 *   afternoon” or “after lunch” appear.
 */
const scenario2Messages: AvailabilityMessage[] = [
  {
    userId: "bre",
    message:
      "I can do anything after lunch on Wednesday and Friday, but not too late at night.",
  },
  {
    userId: "alex",
    message:
      "I’m slammed Wed afternoon, but free later in the evening. Friday I’m open after 3pm.",
  },
  {
    userId: "drew",
    message:
      "Anytime Wednesday before my 5pm rehearsal works. Friday only early afternoon.",
  },
];

/**
 * Scenario 3 – Conflicting/edge-case availability.
 * - Tests how the planner/LLM behave when availability is tight,
 *   includes exceptions, and overlaps are short.
 */
const scenario3Messages: AvailabilityMessage[] = [
  {
    userId: "bre",
    message:
      "I have class 9–12 and 1–3 every weekday. I’m only free 8–9am or 3–5pm, except Thursday 3–4pm.",
  },
  {
    userId: "alex",
    message:
      "I’m in lab Mon/Wed/Fri 2–6pm. I can do 7–9am or anything after 6:30pm on those days, plus Tue/Thu 3–5pm.",
  },
  {
    userId: "sam",
    message:
      "My only consistent free blocks are 7–9am Tue/Thu and 4–6pm on Fridays.",
  },
];

// Bundle scenarios so we can address them by name from the CLI.
const scenarios: Record<
  string,
  {
    label: string;
    messages: AvailabilityMessage[];
    windowDescription: string;
  }
> = {
  scenario1: {
    label: "Scenario 1 – clear weekday evenings",
    messages: scenario1Messages,
    windowDescription: "this week (Mon–Sun) evenings",
  },
  scenario2: {
    label: "Scenario 2 – vague afternoon/evening phrases",
    messages: scenario2Messages,
    windowDescription: "this week, Wed–Fri afternoons and evenings",
  },
  scenario3: {
    label: "Scenario 3 – tight availability with exceptions",
    messages: scenario3Messages,
    windowDescription: "this week, weekday mornings and late afternoons",
  },
};

// ---------- Runner ----------

async function runSingleExperiment(
  scenarioKey: string,
  promptLevel: PromptLevel
) {
  const scenario = scenarios[scenarioKey];
  if (!scenario) {
    const keys = Object.keys(scenarios).join(", ");
    throw new Error(
      `Unknown scenario "${scenarioKey}". Valid options: ${keys}`
    );
  }

  const llm = createGeminiClient();
  const planner = new AvailabilityPlanner(llm);

  const options: AvailabilityPlannerOptions = {
    timezone: "America/New_York",
    windowDescription: scenario.windowDescription,
    promptLevel,
  };

  console.log("========================================");
  console.log(`Running ${scenario.label}`);
  console.log(`Prompt level: ${promptLevel}`);
  console.log("----------------------------------------");
  console.log("Input messages:");
  console.log(JSON.stringify(scenario.messages, null, 2));
  console.log("----------------------------------------");

  const result = await planner.plan(scenario.messages, options);

  console.log("LLM-normalized availability + overlaps:");
  console.log(JSON.stringify(result, null, 2));
  console.log("========================================\n");
}

/**
 * Main: pick scenario + prompt level from CLI args.
 *
 *   node dist/availability-tests.js
 *   node dist/availability-tests.js scenario2 minimal
 *   node dist/availability-tests.js scenario3 maximal
 *
 * Defaults:
 *   scenarioKey  = "scenario1"
 *   promptLevel  = "base"
 */
async function main() {
  const scenarioKey = process.argv[2] ?? "scenario1";
  const promptArg = (process.argv[3] ?? "base").toLowerCase();

  const promptLevel: PromptLevel =
    promptArg === "minimal" || promptArg === "maximal"
      ? (promptArg as PromptLevel)
      : "base";

  await runSingleExperiment(scenarioKey, promptLevel);
}

// If run directly: execute main().
// (Safe with module: "commonjs" in tsconfig.)
if (require.main === module) {
  main().catch((err) => {
    console.error("Experiment runner failed:", err);
    process.exit(1);
  });
}
