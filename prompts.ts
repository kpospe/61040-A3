// prompts.ts
//
// Prompt templates for natural-language availability parsing.

export const minimalPrompt = (messagesJson: string, timezone: string) => `
You are a scheduling assistant.

Parse the following JSON array of messages into availability time blocks.

Each element has:
- "userId": a string identifier for the person
- "message": a natural-language description of availability

Assume timezone: ${timezone}.

Return ONLY a JSON object with this exact shape:

{
  "availability": [
    {
      "userId": "same as input userId",
      "blocks": [
        { "start": "ISO 8601 datetime", "end": "ISO 8601 datetime" }
      ]
    }
  ]
}

Messages:
${messagesJson}
`.trim();

export const basePrompt = (
  messagesJson: string,
  timezone: string,
  candidateWindowDescription: string
) => `
You are an assistant that translates natural-language availability into precise time blocks,
and identifies overlaps for group scheduling.

INPUT:
- A JSON array of messages, each with:
  - "userId": string id
  - "message": natural-language availability description
- Timezone: ${timezone}
- We care about the window: ${candidateWindowDescription}.

TASKS:
1. For each message, infer one or more availability blocks.
   - Use ISO 8601 datetimes with timezone.
   - If a day is mentioned without times, treat "evening" as 18:00–22:00 and "afternoon" as 13:00–17:00.
   - If the message is too vague ("whenever"), leave "blocks" as an empty array.

2. Compute candidate overlapping windows where AT LEAST TWO people are available.

3. Return ONLY a JSON object with this structure:

{
  "availability": [
    {
      "userId": "string",
      "blocks": [
        { "start": "ISO 8601 datetime", "end": "ISO 8601 datetime" }
      ]
    }
  ],
  "overlaps": [
    {
      "start": "ISO 8601 datetime",
      "end": "ISO 8601 datetime",
      "availableUserIds": ["u1", "u2", "..."]
    }
  ]
}

Be conservative: if the text is ambiguous, prefer fewer, shorter blocks
rather than inventing extra availability.

MESSAGES JSON:
${messagesJson}
`.trim();

export const maximalPrompt = (
  messagesJson: string,
  timezone: string,
  candidateWindowDescription: string
) => `
You are a careful scheduling assistant helping a university dance team find rehearsal times.

CONTEXT:
- People write availability in casual language like "after lunch", "most evenings", "can't do Tuesdays".
- You infer concrete time blocks, then compute overlap windows where the group can meet.
- Timezone: ${timezone}.
- Desired overall window for scheduling: ${candidateWindowDescription}.

INTERPRETATION RULES (IMPORTANT):
- "Morning" = 09:00–12:00, "afternoon" = 13:00–17:00, "evening" = 18:00–22:00, "night" = 21:00–23:59.
- "After X" means 1 hour after X (e.g., "after lunch" ≈ 13:00).
- "Before Npm" = from 09:00 up to N:00.
- If a day is mentioned without times ("free Thursday"), assume 13:00–17:00 unless contradicted.
- If the text says "except", subtract those times or days.
- If the text is too vague to convert into precise times (e.g. "whenever"), you MUST return an empty blocks array for that user.

OVERLAP RULES:
- A group window is valid if:
  - It is at least 30 minutes long, AND
  - At least 2 people are available in that window.
- You may split large overlaps into multiple windows if availability changes.

OUTPUT FORMAT (STRICT):
Return ONLY a JSON object (no commentary) shaped exactly like:

{
  "availability": [
    {
      "userId": "string",
      "blocks": [
        { "start": "ISO 8601 datetime", "end": "ISO 8601 datetime" }
      ]
    }
  ],
  "overlaps": [
    {
      "start": "ISO 8601 datetime",
      "end": "ISO 8601 datetime",
      "availableUserIds": ["user1", "user2"]
    }
  ]
}

- Datetimes MUST be valid ISO 8601 strings with timezone offset.
- All "userId" values must exactly match the input "userId" values.
- Do NOT invent users or fields.
- Do NOT add explanatory text outside the JSON.

INPUT MESSAGES (JSON array):
${messagesJson}
`.trim();
