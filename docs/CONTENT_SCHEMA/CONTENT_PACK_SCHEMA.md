# Content Pack Schema

The product content pack schema version is `0.4.0`.

Required pack areas:

- `brief`
- `crisis`
- `nodes`
- `edges`
- `activities`
- `environmentProps`
- `clues`
- `claims`
- `finalOutcomes`
- `recapAtoms`
- `storyBadges`
- `provenance`

The deterministic test fixture generator currently emits:

- 7 graph nodes;
- at least 8 activities;
- at least 2 conflict activities with environment props;
- state transitions for every environment prop;
- 8 clues;
- 4 claims;
- 3 final outcomes;
- 10 recap atoms.

Schemas live in `packages/schemas` and are implemented with Zod. Export uses canonical JSON ordering before files are placed into the ZIP.
