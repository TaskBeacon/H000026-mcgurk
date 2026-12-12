import { expect, it } from "vitest";
import { poses, score, type TrialSpec } from "../src/controller";
import { generate_mcgurk_conditions, summarize } from "../src/utils";

const plan = (n: number, seed = 73105): TrialSpec[] => generate_mcgurk_conditions(
  n, ["congruent", "incongruent", "audio_only"], ["ba", "da", "ga"], [["ba", "ga"], ["ga", "ba"]], seed
).map(row => JSON.parse(row));

it("matches the native seeded schedule and balances directions", () => {
  expect(plan(12).map(r => r.audio_syllable + "+" + r.visual_syllable).join()).toBe(
    "da+da,ba+ba,ba+none,ga+ba,ba+ga,da+none,ba+ba,ga+none,da+none,ga+ba,ga+ga,ba+ga"
  );
  for (let seed = 0; seed < 100; seed++) {
    expect(plan(30, seed).filter(r => score(r, "da").fusion_eligible)).toHaveLength(5);
  }
});

it("separates the control and the reverse pairing from eligible /da/ reports", () => {
  for (const row of plan(12)) {
    expect(new Set(poses(row)).size === 1).toBe(row.condition === "audio_only");
    expect(score(row, null).fusion_da).toBeNull();
    expect(score(row, "da").fusion_da).toBe(
      row.condition === "incongruent" && row.audio_syllable === "ba" ? true : null
    );
  }
  expect(summarize([]).mean_rt_label).toBe("无");
});
