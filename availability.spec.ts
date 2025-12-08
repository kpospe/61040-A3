// availability.spec.ts
//
// Test suite for AvailabilityPlanner and computeOverlaps.
//
// These are written in a Jest-style API (describe/it/expect). If your
// repo uses Vitest or Mocha+Chai, the structure is still compatible;
// imports may need to be tweaked

import { describe, it, expect } from "vitest"; // or 'jest'
import { AvailabilityPlanner, computeOverlaps } from "./availability-llm";
import { AvailabilityMessage } from "./availability-types";

class FakeLLM {
  private text: string;

  constructor(text: string) {
    this.text = text;
  }

  async generate(): Promise<string> {
    return this.text;
  }
}

describe("AvailabilityPlanner.parseAndValidate", () => {
  const baseMessages: AvailabilityMessage[] = [
    { userId: "u1", message: "free Wed afternoon" },
    { userId: "u2", message: "free Wed 2-4pm" },
  ];

  it("accepts valid JSON with availability only", () => {
    const llmOutput = JSON.stringify({
      availability: [
        {
          userId: "u1",
          blocks: [
            {
              start: "2025-09-24T13:00:00-04:00",
              end: "2025-09-24T17:00:00-04:00",
            },
          ],
        },
        {
          userId: "u2",
          blocks: [
            {
              start: "2025-09-24T14:00:00-04:00",
              end: "2025-09-24T16:00:00-04:00",
            },
          ],
        },
      ],
    });

    const planner = new AvailabilityPlanner(new FakeLLM(llmOutput));
    const parsed = planner.parseAndValidate(llmOutput, baseMessages);
    expect(parsed.availability).toHaveLength(2);
    expect(parsed.availability[0].userId).toBe("u1");
    expect(parsed.availability[1].blocks[0].start).toBe(
      "2025-09-24T14:00:00-04:00"
    );
  });

  it("rejects outputs missing required fields", () => {
    const badOutput = JSON.stringify({
      availability: [
        {
          userId: "u1",
          // blocks missing
        },
      ],
    });

    const planner = new AvailabilityPlanner(new FakeLLM(badOutput));
    expect(() =>
      planner.parseAndValidate(badOutput, baseMessages)
    ).toThrow(/blocks must be an array/);
  });

  it("rejects availability entries for users not in input", () => {
    const badOutput = JSON.stringify({
      availability: [
        {
          userId: "evil-user",
          blocks: [],
        },
      ],
    });
    const planner = new AvailabilityPlanner(new FakeLLM(badOutput));
    expect(() =>
      planner.parseAndValidate(badOutput, baseMessages)
    ).toThrow(/must be a string from the input set/);
  });

  it("rejects non-ISO-ish timestamps or end <= start", () => {
    const badOutput = JSON.stringify({
      availability: [
        {
          userId: "u1",
          blocks: [
            {
              start: "not-a-date",
              end: "also-bad",
            },
          ],
        },
      ],
    });

    const planner = new AvailabilityPlanner(new FakeLLM(badOutput));
    expect(() =>
      planner.parseAndValidate(badOutput, baseMessages)
    ).toThrow(/ISO 8601/);
  });
});

describe("computeOverlaps", () => {
  it("computes a simple overlap for two users", () => {
    const availability = [
      {
        userId: "u1",
        blocks: [
          {
            start: "2025-09-24T13:00:00Z",
            end: "2025-09-24T15:00:00Z",
          },
        ],
      },
      {
        userId: "u2",
        blocks: [
          {
            start: "2025-09-24T14:00:00Z",
            end: "2025-09-24T16:00:00Z",
          },
        ],
      },
    ];

    const overlaps = computeOverlaps(availability, 2, 30);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0].start).toBe("2025-09-24T14:00:00.000Z");
    expect(overlaps[0].end).toBe("2025-09-24T15:00:00.000Z");
    expect(overlaps[0].availableUserIds).toEqual(["u1", "u2"]);
  });

  it("returns empty when no overlap meets minUsers", () => {
    const availability = [
      {
        userId: "u1",
        blocks: [
          {
            start: "2025-09-24T13:00:00Z",
            end: "2025-09-24T13:20:00Z",
          },
        ],
      },
      {
        userId: "u2",
        blocks: [
          {
            start: "2025-09-24T13:10:00Z",
            end: "2025-09-24T13:25:00Z",
          },
        ],
      },
    ];

    const overlaps = computeOverlaps(availability, 2, 30);
    expect(overlaps).toHaveLength(0);
  });
});
