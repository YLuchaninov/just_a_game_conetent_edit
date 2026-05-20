# Validation Rules

Validation currently checks:

- content pack schema shape and schema version;
- duplicate entity IDs;
- edge, activity, clue, claim, finale, recap, and environment prop references;
- graph reachability from the start node;
- exactly one start node and at least one finale node;
- non-finale dead-end nodes;
- failed activity options that do not advance progress;
- conflicts without a non-combat option;
- claims that do not affect a final outcome;
- claims that are never granted by an activity;
- clues without claim support or discovery paths;
- conflict activities without environment props;
- environment props without state transitions;
- recap coverage below the product target.
- export safety for private notes, chain-of-thought, and secret-key material.

Any `critical` or `error` issue fails validation. `warning` issues reduce score but do not block approval/export.
