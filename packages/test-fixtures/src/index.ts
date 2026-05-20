import { generateDeterministicPack } from "@frontier-forge/generator-core";
import type { AdventureBrief, ContentPack } from "@frontier-forge/schemas";

export type FixturePackKey =
  | "singing_mine_minimal"
  | "invalid_dead_end_pack"
  | "invalid_missing_reference_pack"
  | "invalid_missing_finale_pack"
  | "invalid_claim_without_finale_pack"
  | "invalid_conflict_without_environment_pack"
  | "invalid_clue_without_payoff_pack"
  | "invalid_export_private_fields_pack";

export const FIXTURE_PACK_KEYS: readonly FixturePackKey[] = [
  "singing_mine_minimal",
  "invalid_dead_end_pack",
  "invalid_missing_reference_pack",
  "invalid_missing_finale_pack",
  "invalid_claim_without_finale_pack",
  "invalid_conflict_without_environment_pack",
  "invalid_clue_without_payoff_pack",
  "invalid_export_private_fields_pack"
];

export const DEFAULT_FIXTURE_BRIEF: AdventureBrief = {
  title: "Singing Mine",
  premise:
    "A frontier mine sings at night, witnesses vanish, and the town needs a playable investigation before panic wins.",
  tone: "frontier mystery",
  playerLevel: 1,
  targetRunMinutes: 90
};

export function getFixturePack(key: FixturePackKey): ContentPack {
  const pack = generateDeterministicPack(DEFAULT_FIXTURE_BRIEF);

  switch (key) {
    case "singing_mine_minimal":
      return pack;
    case "invalid_dead_end_pack":
      return {
        ...pack,
        edges: pack.edges.filter((edge) => edge.from !== "archive")
      };
    case "invalid_missing_reference_pack":
      return {
        ...pack,
        activities: pack.activities.map((activity) =>
          activity.id === "read_tracks"
            ? {
                ...activity,
                options: activity.options.map((option) => ({
                  ...option,
                  successEffects: option.successEffects.map((effect) =>
                    effect.type === "unlockClue"
                      ? { ...effect, targetId: "clue_missing" }
                      : effect
                  )
                }))
              }
            : activity
        )
      };
    case "invalid_missing_finale_pack":
      return {
        ...pack,
        finalOutcomes: pack.finalOutcomes.filter(
          (outcome) => outcome.id !== "finale_saved"
        )
      };
    case "invalid_claim_without_finale_pack":
      return {
        ...pack,
        finalOutcomes: pack.finalOutcomes.map((outcome) => ({
          ...outcome,
          requiredClaimIds: outcome.requiredClaimIds.filter(
            (claimId) => claimId !== "claim_witness"
          )
        }))
      };
    case "invalid_conflict_without_environment_pack":
      return {
        ...pack,
        activities: pack.activities.map((activity) =>
          activity.type === "conflict"
            ? { ...activity, environmentPropIds: [] }
            : activity
        )
      };
    case "invalid_clue_without_payoff_pack":
      return {
        ...pack,
        clues: pack.clues.map((clue) =>
          clue.id === "clue_escape" ? { ...clue, supportsClaimIds: [] } : clue
        )
      };
    case "invalid_export_private_fields_pack":
      return {
        ...pack,
        provenance: {
          ...pack.provenance,
          workflowVersion: "deterministic-frontier-v1-private_note"
        }
      };
  }
}
