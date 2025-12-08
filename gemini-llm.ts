// gemini-llm.ts
//
// Thin wrapper around Google's Gemini API for this assignment.
// Uses @google/generative-ai and reads the API key either from
// environment (GEMINI_API_KEY) or from config.json:

import { GoogleGenerativeAI } from "@google/generative-ai";
import fs from "fs";
import path from "path";

function loadApiKey(): string {
  const envKey = process.env.GEMINI_API_KEY;
  if (envKey && envKey.trim().length > 0) {
    return envKey.trim();
  }

  const configPath = path.join(process.cwd(), "config.json");
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, "utf8");
    try {
      const parsed = JSON.parse(raw) as { apiKey?: string };
      if (parsed.apiKey && parsed.apiKey.trim().length > 0) {
        return parsed.apiKey.trim();
      }
    } catch (e) {
      throw new Error(
        `Could not parse config.json. Expected { "apiKey": "..." }. Error: ${String(
          e
        )}`
      );
    }
  }

  throw new Error(
    "Missing Gemini API key. Set GEMINI_API_KEY env var or create config.json with { \"apiKey\": \"...\" }."
  );
}

const API_KEY = loadApiKey();
const genAI = new GoogleGenerativeAI(API_KEY);

const model = genAI.getGenerativeModel({ 
                model: "gemini-2.5-flash-lite",
                generationConfig: {
                    maxOutputTokens: 800,
                }
            });
/**
 * Call Gemini with a plain-text prompt and return the text response.
 */
export async function callGeminiText(prompt: string): Promise<string> {
  const result = await model.generateContent(prompt);
  const response = result.response;
  const text = response.text();
  if (!text || text.trim().length === 0) {
    throw new Error("Gemini returned an empty response");
  }
  return text;
}

/**
 * Call Gemini and parse the response as JSON.
 * Automatically strips ```json fences if present.
 */
export async function callGeminiJson<T = any>(prompt: string): Promise<T> {
  const text = await callGeminiText(prompt);
  const cleaned = stripJsonFences(text);
  try {
    return JSON.parse(cleaned) as T;
  } catch (e) {
    throw new Error(
      `Gemini response was not valid JSON.\nRaw response:\n${text}\nError: ${String(
        e
      )}`
    );
  }
}

// Simple LLM client interface used by the availability planner.
export interface LLMClient {
  generate(prompt: string): Promise<string>;
}

/**
 * Create a Gemini-backed LLM client that satisfies LLMClient.
 * This lets other modules depend on a small interface rather than
 * the concrete Gemini SDK.
 */
export function createGeminiClient(): LLMClient {
  return {
    async generate(prompt: string): Promise<string> {
      return callGeminiText(prompt);
    },
  };
}

/**
 * Many LLMs wrap JSON in ```json ... ``` fences.
 * This helper strips them if present.
 */
function stripJsonFences(s: string): string {
  let t = s.trim();
  if (t.startsWith("```")) {
    // remove leading ``` or ```json
    t = t.replace(/^```[a-zA-Z]*\s*/, "");
  }
  if (t.endsWith("```")) {
    t = t.slice(0, -3);
  }
  return t.trim();
}
