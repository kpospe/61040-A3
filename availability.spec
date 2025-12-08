concept Availability[User, TimeWindow]

purpose
    capture up-to-date availability windows per user from either manual time ranges or natural-language descriptions interpreted by an LLM

principle
    a user can update their availability either by:
        1. manually selecting concrete TimeWindows, or
        2. typing natural-language descriptions of when they are free to be interpretted by an LLM
    The user can review and confirm these suggestions before they replace their snapshot.


state
    a set of Snapshot with  
        an owner User 
        a windows set of TimeWindow  
        a version Number

actions

    updateSnapshot (owner: User, windows: Set<TimeWindow>, version: Number): (snapshot: Snapshot)
        requires for all window in windows, window.start < window.end
        effects
                if a Snapshot exists for owner and version >= current.version then
                    update its windows and version
                else
                    create a new Snapshot for owner with these windows and version
                return that Snapshot

    clear (owner: User)
        requires a snapshot for owner exists
        effects  remove the snapshot for owner

    get (owner: User): (windows: Set<TimeWindow>)
        requires a snapshot for owner exists
        effects  return windows for that snapshot (no mutation)

    aiInterpretAvailability (owner: User, message: String, referenceRange: TimeWindow?) : (windows: Set<TimeWindow>, explanation: String)
        requires
            message is non-empty  
            referenceRange, if provided, has referenceRange.start < referenceRange.end  
        effects 
            no state mutation  
            returns:  
                windows: a set of candidate TimeWindows inferred from the message and referenceRange, respecting obvious semantics  
                explanation: a short textual explanation of how the message was interpreted

    aiUpdateSnapshotFromText (owner: User, message: String, version: Number, referenceRange: TimeWindow?) : (snapshot: Snapshot, explanation: String)
        requires
            same as `aiInterpretAvailability`  
            version ≥ current.version for owner, if a snapshot already exists  
        effects 
            calls LLM to infer a set of windows from message and referenceRange  
            if the inferred windows are valid (non-overlapping, within referenceRange, etc.),  
                update or create the snapshot for owner as in updateSnapshot 
            returns the updated snapshot and a human-readable explanation of how the text was mapped to windows
