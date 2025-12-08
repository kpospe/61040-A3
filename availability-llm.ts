// availability-llm.ts
//
// Core logic for the AI-augmented Availability concept:
// - builds prompts
// - calls Gemini
// - validates and normalizes the JSON response
// - (optionally) recomputes overlaps as a safety net

import { LLMClient } from "./gemini-llm";
import {
  AvailabilityMessage,
  LLMAvailabilityResponse,
  ParsedAvailability,
  OverlapWindow,
  TimeBlock,
} from "./availability-types";
import { basePrompt, minimalPrompt, maximalPrompt } from "./prompts";

export type PromptLevel = "minimal" | "base" | "maximal";

export interface AvailabilityPlannerOptions {
  timezone: string;
  windowDescription: string;
  promptLevel: PromptLevel;
}

export class AvailabilityPlanner {
  private llm: LLMClient;

  constructor(llm: LLMClient) {
    this.llm = llm;
  }

  buildPrompt(
    messages: AvailabilityMessage[],
    options: AvailabilityPlannerOptions
  ): string {
    const messagesJson = JSON.stringify(messages, null, 2);
    const { timezone, windowDescription, promptLevel } = options;

    if (promptLevel === "minimal") {
      return minimalPrompt(messagesJson, timezone);
    } else if (promptLevel === "base") {
      return basePrompt(messagesJson, timezone, windowDescription);
    } else {
      return maximalPrompt(messagesJson, timezone, windowDescription);
    }
  }

  /**
   * High-level API: given messages + options, call LLM and return validated result.
   */
  async plan(
    messages: AvailabilityMessage[],
    options: AvailabilityPlannerOptions
  ): Promise<LLMAvailabilityResponse> {
    const prompt = this.buildPrompt(messages, options);
    const rawText = await this.llm.generate(prompt);
    const parsed = this.parseAndValidate(rawText, messages);
    const overlaps = parsed.overlaps?.length
      ? parsed.overlaps
      : computeOverlaps(parsed.availability);

    return {
      availability: parsed.availability,
      overlaps,
    };
  }

  /**
   * Parse the LLM JSON, enforce shape and basic invariants.
   * Throws if invalid.
   */
  parseAndValidate(
    rawText: string,
    originalMessages: AvailabilityMessage[]
  ): LLMAvailabilityResponse {
    let json: unknown;
    try {
      json = JSON.parse(stripJsonGarbage(rawText));
    } catch (err) {
      throw new Error(
        `LLM output was not valid JSON. Raw text:\n${rawText}\nError: ${String(
          err
        )}`
      );
    }

    if (
      typeof json !== "object" ||
      json === null ||
      !("availability" in json)
    ) {
      throw new Error("LLM JSON missing `availability` field");
    }

    const obj = json as any;

    if (!Array.isArray(obj.availability)) {
      throw new Error("`availability` must be an array");
    }

    const originalIds = new Set(originalMessages.map((m) => m.userId));

    const availability: ParsedAvailability[] = obj.availability.map(
      (entry: any, idx: number) => {
        if (typeof entry !== "object" || entry === null) {
          throw new Error(`availability[${idx}] must be an object`);
        }
        const { userId, blocks } = entry;
        if (typeof userId !== "string" || !originalIds.has(userId)) {
          throw new Error(
            `availability[${idx}].userId must be a string from the input set`
          );
        }
        if (!Array.isArray(blocks)) {
          throw new Error(`availability[${idx}].blocks must be an array`);
        }

        const cleanBlocks: TimeBlock[] = blocks.map(
          (b: any, blockIdx: number) => {
            if (
              typeof b !== "object" ||
              b === null ||
              typeof b.start !== "string" ||
              typeof b.end !== "string"
            ) {
              throw new Error(
                `availability[${idx}].blocks[${blockIdx}] must have string start/end`
              );
            }

            // Basic ISO-ish check
            if (!looksLikeIso(b.start) || !looksLikeIso(b.end)) {
              throw new Error(
                `blocks[${blockIdx}] start/end must look like ISO 8601 datetimes`
              );
            }

            const startMs = Date.parse(b.start);
            const endMs = Date.parse(b.end);
            if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
              throw new Error(
                `blocks[${blockIdx}] must have end > start and both parsable`
              );
            }

            return { start: b.start, end: b.end };
          }
        );

        return { userId, blocks: cleanBlocks };
      }
    );

    let overlaps: OverlapWindow[] | undefined;
    if (Array.isArray(obj.overlaps)) {
      overlaps = obj.overlaps.map((w: any, idx: number) => {
        if (
          typeof w !== "object" ||
          w === null ||
          typeof w.start !== "string" ||
          typeof w.end !== "string" ||
          !Array.isArray(w.availableUserIds)
        ) {
          throw new Error(
            `overlaps[${idx}] must have start, end, availableUserIds`
          );
        }
        w.availableUserIds.forEach((id: any, j: number) => {
          if (typeof id !== "string" || !originalIds.has(id)) {
            throw new Error(
              `overlaps[${idx}].availableUserIds[${j}] must be input user IDs`
            );
          }
        });
        return {
          start: w.start,
          end: w.end,
          availableUserIds: [...new Set(w.availableUserIds)],
        };
      });
    }

    return { availability, overlaps };
  }
}

/**
 * Basic overlap computation as a fallback if the LLM doesn't provide overlaps.
 * Very simple sweep algorithm.
 */
export function computeOverlaps(
  availability: ParsedAvailability[],
  minUsers = 2,
  minMinutes = 30
): OverlapWindow[] {
  type Endpoint = {
    time: number;
    userId: string;
    kind: "start" | "end";
  };

  const endpoints: Endpoint[] = [];
  for (const entry of availability) {
    for (const block of entry.blocks) {
      const startMs = Date.parse(block.start);
      const endMs = Date.parse(block.end);
      if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) continue;
      endpoints.push({ time: startMs, userId: entry.userId, kind: "start" });
      endpoints.push({ time: endMs, userId: entry.userId, kind: "end" });
    }
  }

  endpoints.sort((a, b) => a.time - b.time || (a.kind === "end" ? -1 : 1));

  const active = new Set<string>();
  const overlaps: OverlapWindow[] = [];
  let lastChangeTime: number | null = null;

  for (const ep of endpoints) {
    if (lastChangeTime !== null && active.size >= minUsers) {
      const durationMinutes = (ep.time - lastChangeTime) / 60000;
      if (durationMinutes >= minMinutes) {
        overlaps.push({
          start: new Date(lastChangeTime).toISOString(),
          end: new Date(ep.time).toISOString(),
          availableUserIds: Array.from(active).sort(),
        });
      }
    }

    if (ep.kind === "start") {
      active.add(ep.userId);
    } else {
      active.delete(ep.userId);
    }
    lastChangeTime = ep.time;
  }

  return mergeAdjacentOverlaps(overlaps);
}

function mergeAdjacentOverlaps(windows: OverlapWindow[]): OverlapWindow[] {
  if (windows.length === 0) return [];
  const sorted = [...windows].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start)
  );
  const result: OverlapWindow[] = [];
  let current = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];
    if (
      current.end === next.start &&
      sameUsers(current.availableUserIds, next.availableUserIds)
    ) {
      current = {
        ...current,
        end: next.end,
      };
    } else {
      result.push(current);
      current = next;
    }
  }
  result.push(current);
  return result;
}

function sameUsers(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = new Set(a);
  for (const x of b) {
    if (!sa.has(x)) return false;
  }
  return true;
}

function looksLikeIso(s: string): boolean {
  // Super loose ISO-ish check: contains "T" and either "Z" or "+/-hh"
  return /T.+(Z|[+-]\d{2}:?\d{2})$/.test(s);
}

function stripJsonGarbage(text: string): string {
  // Many LLMs wrap JSON in ```json ... ```; strip if present.
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    const withoutFence = trimmed.replace(/^```[a-zA-Z]*\s*/, "").replace(
      /```$/,
      ""
    );
    return withoutFence.trim();
  }
  return trimmed;
}
