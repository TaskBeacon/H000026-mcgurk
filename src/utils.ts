import { PythonRandom, type ReducedTrialRow } from "psyflow-web";
import type { TrialSpec } from "./controller";

export function generate_mcgurk_conditions(
  n: number, labels: string[], syllables: string[], pairs: string[][], seed: number
): string[] {
  if ([...labels].sort().join() !== "audio_only,congruent,incongruent" ||
      [...syllables].sort().join() !== "ba,da,ga" ||
      pairs.map(pair => pair.join("+")).sort().join() !== "ba+ga,ga+ba") {
    throw new Error("Unsupported McGurk stimulus inventory");
  }
  const rng = new PythonRandom(seed);
  const decks: Record<string, TrialSpec[]> = {
    congruent: syllables.map(s => ({
      condition: "congruent", audio_syllable: s, visual_syllable: s, expected_percept: s
    })),
    audio_only: syllables.map(s => ({
      condition: "audio_only", audio_syllable: s, visual_syllable: "none", expected_percept: s
    })),
    incongruent: pairs.map(([a, v]) => ({
      condition: "incongruent", audio_syllable: a, visual_syllable: v, expected_percept: null
    }))
  };
  const schedule: string[] = [];
  labels.forEach((label, i) => {
    const deck = rng.shuffle(decks[label]);
    const count = Math.ceil((n - i) / labels.length);
    for (let j = 0; j < count; j++) schedule.push(JSON.stringify(deck[j % deck.length]));
  });
  return rng.shuffle(schedule);
}

export function summarize(rows: ReducedTrialRow[], blockId?: string) {
  const trials = rows.filter(row => row.reported_syllable != null && (!blockId || row.block_id === blockId));
  const responded = trials.filter(row => row.decision_timed_out === false);
  const rts = responded.map(row => row.decision_rt).filter((r): r is number => typeof r === "number");
  return {
    total_trials: trials.length,
    responded_trials: responded.length,
    response_rate: trials.length ? responded.length / trials.length : 0,
    mean_rt_label: rts.length ? Math.round(1000 * rts.reduce((a,b) => a + b, 0) / rts.length) + " ms" : "无"
  };
}
