# Assignment 3: An AI-Augmented Concept

## Augmenting the Design of a Concept

**Reminder:**
Type Definitions (generic types used below)

- **User** — An abstract identifier for a person (e.g., team member).  
- **TimeWindow** — A half-open interval with fields `start` and `end` where `start < end`.  
- **Location** — A simple descriptor for where a session happens (e.g., room name, address).  
- **Code** — A short authentication token (e.g., 4–6 digit string) used for check-in.  

These are generic types so the implementation can later bind them to specific representations (e.g., a particular time library or ID type).

---

### Concept Selection

**Concept chosen:**
I have decided to augment my `Availability[User, TimeWindow]` concept from [Assignment 2](https://github.com/kpospe/61040-portfolio/blob/main/assignments/assignment2.md).

**Original intent (manual version):**

Availability stores, for each user, a snapshot of their free TimeWindows (“I’m free Saturday 2–5pm”) that other concepts (e.g., scheduling polls) can use to compute overlaps.
Users update these snapshots by manually specifying concrete time ranges.

**Augmentation idea:**  

In practice, teammates rarely provide structured windows;
they write things like “free after lab Thursday” or “any time before 3 on Friday” in group chats.
The AI augmentation uses an LLM to interpret these free-form messages into precise TimeWindows, so users can type naturally while still ending up with structured availability that the rest of the system can consume.

---

### Original Concept Spec

**concept** Availability[User, TimeWindow]

**Purpose**  
Capture up-to-date availability windows per user for later composition.

**Principle**  
Users (or an importer) post availability windows,
Each user has a current “snapshot” that can be replaced wholesale.
Individual historical edits are not tracked.

**State**

```text
a set of Snapshot with
  an owner User
  a windows set of TimeWindow
  a version Number
```

**Invariants**

For any snapshot:

- Windows are pairwise non-overlapping.  
- For every `window in windows`, `window.start < window.end`.

**Actions**

```text
updateSnapshot (owner: User, windows: Set<TimeWindow>, version: Number): (snapshot: Snapshot)
  requires for all window in windows, window.start < window.end
  effects
           if a Snapshot exists for owner and version >= current.version then
             update its windows and version
           else
             create a new Snapshot for owner with these windows and version
           return that Snapshot
```

```text
clear (owner: User)
  requires a snapshot for owner exists
  effects  remove the snapshot for owner
```

```text
get (owner: User): (windows: Set<TimeWindow>)
  requires a snapshot for owner exists
  effects  return windows for that snapshot (no mutation)
```

---

### My AI-Augmented Concept Spec

As specified later in the assignment, the file [availability.spec](availability.spec) contains my AI-Augmented Concept Specification.
The Concept is also replicated below with some extra notes that helped me put it together (e.g. invariants, intention).

### Concept: `Availability[User, TimeWindow]` — AI-Augmented Version

**purpose**  
capture up-to-date availability windows per user from either manual time ranges or natural-language descriptions interpreted by an LLM

**principle**

- a user can update their availability either by:

  1. manually selecting concrete TimeWindows; or  
  2. typing natural-language descriptions of when they are free, which the system passes to an LLM along with scheduling context to infer candidate TimeWindows.

- The user can review and confirm these suggestions before they replace their snapshot, so the concept still stores only validated, structured windows.

- The augmented version preserves all manual behavior: users can still call `updateSnapshot` directly with explicit TimeWindows if they prefer.

**state**

```text
a set of Snapshot with  
  an owner User 
  a windows set of TimeWindow  
  a version Number
```

*(unchanged from the original; AI suggestions are returned from actions but not stored as separate state — only confirmed windows are committed into snapshots.)*

**invariants**

- for any snapshot, windows are pairwise non-overlapping  
- for every window in windows, window.start < window.end

*(unchanged)*

**actions**

```text
updateSnapshot (owner: User, windows: Set<TimeWindow>, version: Number): (snapshot: Snapshot)
  requires for all window in windows, window.start < window.end
  effects
           if a Snapshot exists for owner and version >= current.version then
             update its windows and version
           else
             create a new Snapshot for owner with these windows and version
           return that Snapshot
```

```text
clear (owner: User)
  requires a snapshot for owner exists
  effects  remove the snapshot for owner
```

```text
get (owner: User): (windows: Set<TimeWindow>)
  requires a snapshot for owner exists
  effects  return windows for that snapshot (no mutation)
```

*(manual, unchanged)*

---

### NEW AI-POWERED ACTIONS**

**AI Interpret Availability**

*Intended implementation:*
internally calls an LLM with:

- the raw message,  
- optional referenceRange,  
- the user’s time zone,
- any known constraints (if available).

```text
aiInterpretAvailability (owner: User, message: String, referenceRange: TimeWindow?) : (windows: Set<TimeWindow>, explanation: String)
  requires
      - message is non-empty  
      - referenceRange, if provided, has referenceRange.start < referenceRange.end  
  effects 
      - no state mutation  
      - returns:  
        - windows: a set of candidate TimeWindows inferred from the message and referenceRange
        - explanation: a short textual explanation of how the message was interpreted
```

**AI Update Snapshot From Text**

*Intended implementation:*
  - uses aiInterpretAvailability to infer windows
  - validates that inferred windows are well-formed and non-overlapping
  - then applies updateSnapshot with those windows

```text
aiUpdateSnapshotFromText(owner: User, message: String, version: Number, referenceRange: TimeWindow?) : (snapshot: Snapshot, explanation: String)
  requires
  - same as `aiInterpretAvailability`  
  - version ≥ current.version for owner, if a snapshot already exists  

  effects 
  - calls LLM to infer a set of windows from message and referenceRange  
  - if the inferred windows are valid (non-overlapping, within referenceRange, etc.),  
    - update or create the snapshot for owner as in updateSnapshot
    - else, leave the existing snapshot unchanged
  - returns the updated snapshot and a human-readable explanation of how the text was mapped to windows  
```

---

---

## Designing the User Interaction

In a full UI, the typical flow would be:

1. call `aiInterpretAvailability` to preview suggestions
2. show suggested blocks + explanation to the user
3. if accepted, call `aiUpdateSnapshotFromText` (or equivalent) to commit the changes.

### Annotated UI Sketches

Here are some UI Sketches I made to demonstrate my AI-augmentation.
They show a full use case of vague/informal user input going to the LLM which interprets it and outputs timeWindows that the user can edit, accept, or cancel.

![NLP Availability](assets/NLP_Availability.pdf)

![AI Interpreted TimeWindow](assets/AI_Interpreted_TimeWindow.pdf)

![Final Availability Review](assets/Final_Availability_Review.pdf)

---

### Brief User Journey

Bre enters:

```text
“I’m free after lunch Thursday and anytime before 3 on Friday.”
```

The system sends this to the LLM, which proposes two windows:

```code
Thu 1–6pm

Fri 9am–3pm
```

The validator confirms the times are well-formed.
Brianna notices Thursday should end at 5pm instead of 6pm, edits it, and saves. The snapshot updates.

Meanwhile, QuorumPoll for Saturday rehearsals refreshes feasible slots based on new availability.
A slot that previously had insufficient members now meets the minimum cohort threshold.
Brianna sees this reflected automatically in the feasibility view.

The AI thus reduces the overhead of parsing and interpreting availability while keeping the user in full control.

---

---

## Implementing My Concept

### Code Repo for the Augmented Concept

The following code files collectively implement my augmented concept:

- [availability-types.ts](availability-types.ts)
- [prompts.ts](prompts.ts)
- [availability-llm.ts](availability-llm.ts)
- [gemini-llm.ts](gemini-llm.ts)

---

### Driver to Execute Test Cases

The driver to execute my test cases is my [availability-tests.ts](availability-tests.ts) file.
It's tied in with [package.json](package.json) so I used it to run experiment 1 like this:

```code
npm run build
npm run exp1
```

Additionally, I temporarily set up a small HTTP server in `server.ts` during development, but my primary driver for the experiments is `availability-tests.ts`.

---

### The Concept Specification File

As stated earlier in the PSET, the file [availability.spec](availability.spec) contains my AI-Augmented Concept Specification.

---

---

## Exploring Richer Test Cases and Prompts

### Test Cases & Scenarios

See [availability-tests.ts](availability-tests.ts) and [availability.spec.ts](availability.spec.ts) for the concrete inputs and validation checks for the scenario and test cases.

### Scenario for Test Case 1 — Clear

Three users describe relatively consistent weekday-evening availability, expressed as:

- “free most weeknights after 6pm except Wednesday”
- “Tuesday and Thursday after 5:30pm”
- “Only Tue/Thu 6–8pm, plus Sunday 3–6pm”

The goal of this test case is to observe whether the LLM can interpret structured but slightly varied descriptions and produce a complete, well-formed availability + overlaps JSON.

---

### Scenario for Test Case 2 — Vague

Users provide intentionally ambiguous phrases, such as:

- “after lunch,” “not too late at night”
- “slammed in the afternoon,” “free later in the evening”
- “early afternoon,” “before my rehearsal”

This case tests whether the LLM can normalize vague natural language into concrete time blocks while still producing syntactically valid JSON.

---

### Scenario for Test Case 3 — Dense

This scenario contains tight constraints + exceptions:

- Repeating daily class blocks
- Lab blocks on specific days
- Exception overrides (“except Thursday 3–4pm”)
- Narrow morning windows (7–9am)
- Scattered free time on different weekdays

This scenario tests scale, complexity, and whether the model can still produce a fully valid JSON structure when instructions ask for many explicit blocks.

---

---

### Prompt Variants

**1. Base Prompt**

Adds moderate guidance:

- Example formatting
- Clarification that blocks must be explicit and sorted
- Mild constraints on how vague phrases should be interpreted

Goal: test reliability under a typical, moderately-instructed scenario.

**2. Minimal Prompt**

A lightweight specification:

- define the JSON structure and format but give minimal interpretation heuristics.

Goal: test how well the LLM can infer reasonable time ranges on its own.

**3. Maximal Prompt**

Provides very detailed instructions:

- How to merge or avoid splitting blocks
- How to treat exceptions
- How to normalize recurring weekly patterns
- Strict schema constraints

Goal: push the LLM to produce highly systematic, expanded schedules.

---

### Describing the Experiments

### Experimenting with Scenario 1 (Clear) + Base Prompt

**My approach:**

I gave the model a moderately detailed prompt including block-formatting rules, overlap instructions, and clearer constraints.
The goal was to obtain more consistent, less ambiguous interpretations while still keeping the output compact.

**What worked:**

The semantic interpretation was excellent.
Even the partially returned JSON showed the correct structure:

- Clear per-user availability blocks
- Correct timestamp formatting
- Reasonable overlaps for Tue/Thu evenings
- The model clearly understood the structure and task.

**What went wrong:**

The model truncated its JSON mid-array, causing JSON.parse to fail.

Example failure:

  ```text
  "availableUserIds": ["bre",
  ```

This caused a hard failure in my planner’s validation (intended behavior).

**What issues remain:**

The base prompt tends to produce outputs that are too long, increasing the chance of cutoff.
The model still sometimes generates long expansions even for simple weekly schedules.

I'd need a:

- retry strategy,
- shorter expected window, or
- “prefer fewer, larger blocks” constraint
to stabilize output.

---

### Experimenting with Scenario 2 (Vague) + Minimal Prompt

**My approach:**

I provided the LLM only the essential JSON schema and asked it to translate vague natural-language messages into discrete availability blocks.
I intentionally avoided giving it interpretation rules like “after lunch = 1pm” so I could observe its default reasoning.

**What worked:**

A lot!
The model produced fully valid JSON on the first attempt.
It interpreted ambiguous expressions reasonably:

- “after lunch” → roughly 1pm onward
- “not too late at night” → capped at ~8pm

My validation pipeline (parseAndValidate) passed the output with no changes.
Overlap detection behaved correctly with the normalized blocks.

**What went wrong:**

Without guidance, some interpretations were arbitrary (e.g., whether “evening” ends at 20:00 or later).
Users could find some of these interpretations surprising without explanations.

**What issues remain:**

Minimal prompting yields semantic drift across runs.
Small phrasing differences could change the entire schedule.
For a real system, I’d need to expose explanations or let users correct windows.

---

### Experimenting with Scenario 3 (Dense) + Maximal Prompt

**My approach:**

I used the most detailed prompt variant, giving the LLM dense instructions about:

- splitting vs. merging blocks
- exception handling
- consistent formatting
- how to treat repeating weekday patterns

My goal was to see whether “maximum structure” produced maximum correctness.

**What worked:**

The beginning of the model’s output shows extremely accurate interpretation:

- It enumerated morning windows, afternoon windows, and the exceptions correctly.
- It used ISO timestamps consistently.
- It expanded repeated weekday patterns as requested.

**What went wrong:**

The JSON response was so long that it again truncated mid-object, failing validation.
The maximal prompt led the model to produce dozens of tiny windows across Mon–Fri, which increased output size dramatically.

**What issues remain:**

Highly constrained prompts can backfire by causing the model to generate massive outputs.

The system needs:

- either compression constraints (“limit JSON to <400 tokens”),
- or a two-step design (LLM -> intermediate semantics -> planner expands).

This experiment highlights that more instruction does not always mean more reliability.

---

---

## Adding Validators to My Code

Issue 1: **LLM returns malformed or truncated JSON**

Corresponding Validator:

- parseAndValidate() first strips fences,
  then does a strict JSON.parse, and
  throws an error if the response is invalid.
- This ensures that no partial or ambiguous data enters the system.

Issue 2: **LLM may return blocks with inverted or invalid times**

Corresponding Validator:

- After parsing, I verify start < end for every block;
  discard (or error on) blocks violating this constraint.
- This protects against subtle LLM mistakes like identical timestamps or reversed ranges.

Issue 3: **LLM may return overlaps that are inconsistent or missing**

Corresponding Validator:

In parseAndValidate, I require that each overlap has:

- string start / end
- availableUserIds that are all valid input user IDs.

In plan, if the LLM returns no overlaps (or drops the field), I compute overlaps myself from the validated availability using a local helper.
This ensures we either:

- have type-safe overlaps from the model, or
- fall back to a deterministic, local overlap computation.
