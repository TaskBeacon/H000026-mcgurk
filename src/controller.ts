export interface TrialSpec {
  condition: string;
  audio_syllable: string;
  visual_syllable: string;
  expected_percept: string | null;
}

export function poses(spec: TrialSpec): string[] {
  const first: Record<string, string> = { ba: "closed", da: "dental", ga: "neutral", none: "neutral" };
  return [first[spec.visual_syllable], spec.visual_syllable === "none" ? "neutral" : "open", "neutral"];
}

export function score(spec: TrialSpec, report: string | null) {
  const eligible = spec.audio_syllable === "ba" && spec.visual_syllable === "ga";
  return {
    fusion_eligible: eligible,
    fusion_da: report && eligible ? report === "da" : null,
    matches_expected: report && spec.expected_percept ? report === spec.expected_percept : null
  };
}
