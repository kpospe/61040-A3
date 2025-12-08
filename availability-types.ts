// availability-types.ts
//
// Shared types for the availability summarizer.

export interface AvailabilityMessage {
  userId: string;
  message: string;
}

export interface TimeBlock {
  start: string; // ISO 8601
  end: string;   // ISO 8601
}

export interface ParsedAvailability {
  userId: string;
  blocks: TimeBlock[];
}

export interface OverlapWindow {
  start: string;
  end: string;
  availableUserIds: string[];
}

export interface LLMAvailabilityResponse {
  availability: ParsedAvailability[];
  overlaps?: OverlapWindow[];
}
