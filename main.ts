import {
  BlockUnit,
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  count_down,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  type CompiledTrial,
  type Resolvable,
  type RuntimeView,
  type StimRef,
  type StimSpec,
  type TrialSnapshot
} from "psyflow-web";

import configText from "./config/config.yaml?raw";
import type { TrialSpec } from "./src/controller";
import { run_trial } from "./src/run_trial";
import { generate_mcgurk_conditions, summarize } from "./src/utils";

const audioBaAsset = new URL("./assets/audio/ba.wav", import.meta.url).href;
const audioDaAsset = new URL("./assets/audio/da.wav", import.meta.url).href;
const audioGaAsset = new URL("./assets/audio/ga.wav", import.meta.url).href;

function patchAudioAssets(stimConfig: Record<string, StimSpec>): void {
  const soundOverrides: Record<string, string> = {
    audio_ba: audioBaAsset,
    audio_da: audioDaAsset,
    audio_ga: audioGaAsset
  };
  Object.entries(soundOverrides).forEach(([label, assetUrl]) => {
    const spec = stimConfig[label];
    if (spec?.type === "sound") {
      stimConfig[label] = {
        ...spec,
        file: assetUrl
      };
    }
  });
}

function buildWaitTrial(
  meta: { trial_id: string; condition: string; trial_index: number },
  blockId: string | null,
  unitLabel: string,
  stimInputs: Array<Resolvable<StimRef | StimSpec | null>>
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: meta.trial_id,
    block_id: blockId,
    trial_index: meta.trial_index,
    condition: meta.condition
  });
  trial.excludeFromReduced();
  trial.unit(unitLabel).addStim(...stimInputs).waitAndContinue();
  return trial.build();
}

export async function run(root: HTMLElement): Promise<void> {
  const parsed = parsePsyflowConfig(configText, import.meta.url);
  patchAudioAssets(parsed.stim_config);
  const assets: Record<string, string> = {
    mouth_neutral: new URL("./assets/visual/neutral.png", import.meta.url).href,
    mouth_dental: new URL("./assets/visual/dental.png", import.meta.url).href,
    mouth_closed: new URL("./assets/visual/closed.png", import.meta.url).href,
    mouth_open: new URL("./assets/visual/open.png", import.meta.url).href
  };
  await Promise.all(Object.entries(assets).map(async ([key, url]) => {
    const spec = parsed.stim_config[key];
    if (spec?.type !== "image") throw new Error("Missing mouth pose " + key);
    spec.image = url;
    const img = new Image();
    img.src = url;
    await img.decode();
  }));
  await Promise.all([audioBaAsset, audioDaAsset, audioGaAsset].map(async url => {
    const response = await fetch(url);
    if (!response.ok || (await response.arrayBuffer()).byteLength !== 28710) {
      throw new Error("Missing or damaged syllable audio");
    }
  }));
  const diagnostic = new URLSearchParams(location.search).get("diagnostic") === "1";
  if (diagnostic) {
    Object.assign(parsed.task_config, { total_blocks: 1, total_trials: 12, trial_per_block: 12 });
  }
  const settings = TaskSettings.from_dict(parsed.task_config);
  const subInfo = new SubInfo(parsed.subform_config);
  const stimBank = new StimBank(parsed.stim_config);
  const controller = parsed.controller_config;

  settings.triggers = parsed.trigger_config;
  settings.controller = parsed.controller_config;

  if (settings.voice_enabled) {
    stimBank.convert_to_voice("instruction_text", {
      voice: String(settings.voice_name ?? "zh-CN-YunyangNeural"),
      rate: 1
    });
  }

  await mountTaskApp({
    root,
    task_id: "H000026-mcgurk",
    task_name: "McGurk Effect Task",
    task_description: "HTML preview aligned to local psyflow McGurk task procedure and parameters.",
    settings,
    subInfo,
    stimBank,
    buildTrials: (): CompiledTrial[] => {
      settings.run_mode = diagnostic ? "qa" : settings.preview_mode === "demo" ? "demo" : "human";
      reset_trial_counter();
      const compiledTrials: CompiledTrial[] = [];
      const totalBlocks = Math.max(1, Number(settings.total_blocks ?? 1));
      const trialPerBlock = Math.max(1, Number(settings.trial_per_block ?? settings.trials_per_block ?? 1));

      const instructionInputs: Array<Resolvable<StimRef | StimSpec | null>> = [stimBank.get("instruction_text")];
      if (settings.voice_enabled) {
        instructionInputs.push(stimBank.get("instruction_text_voice"));
      }
      compiledTrials.push(
        buildWaitTrial(
          { trial_id: "instruction", condition: "instruction", trial_index: -1 },
          null,
          "instruction_text",
          instructionInputs
        )
      );

      for (let blockIndex = 0; blockIndex < totalBlocks; blockIndex += 1) {
        const blockId = `block_${blockIndex}`;
        compiledTrials.push(
          ...count_down({
            seconds: 3,
            block_id: blockId,
            trial_id_prefix: `countdown_${blockId}`,
            stim: { color: "white", height: 56 }
          })
        );

        const block = new BlockUnit({
          block_id: blockId,
          block_idx: blockIndex,
          settings,
          n_trials: trialPerBlock
        }).generate_conditions({
          func: generate_mcgurk_conditions,
          args: [
            controller.syllables,
            controller.incongruent_pairs
          ]
        });

        block.conditions.forEach((condition, trialIndex) => {
          const spec = JSON.parse(condition) as TrialSpec;
          const trial = new TrialBuilder({
            trial_id: next_trial_id(),
            block_id: blockId,
            trial_index: trialIndex,
            condition: spec.condition
          });
          run_trial(trial, spec, {
            settings,
            stimBank,
            block_id: blockId,
            block_idx: blockIndex
          });
          compiledTrials.push(trial.build());
        });

        if (blockIndex < totalBlocks - 1) {
          compiledTrials.push(
            buildWaitTrial(
              {
                trial_id: `block_break_${blockIndex}`,
                condition: "block_break",
                trial_index: block.conditions.length + blockIndex
              },
              blockId,
              "block_break",
              [
                (_snapshot: TrialSnapshot, runtime: RuntimeView) => {
                  const summary = summarize(runtime.getReducedRows(), blockId);
                  return stimBank.get_and_format("block_break", {
                    block_num: blockIndex + 1,
                    total_blocks: totalBlocks,
                    ...summary
                  });
                }
              ]
            )
          );
        }
      }

      compiledTrials.push(
        buildWaitTrial(
          {
            trial_id: "goodbye",
            condition: "goodbye",
            trial_index: Number(settings.total_trials ?? 0)
          },
          null,
          "goodbye",
          [
            (_snapshot: TrialSnapshot, runtime: RuntimeView) => {
              const summary = summarize(runtime.getReducedRows());
              return stimBank.get_and_format("good_bye", {
                ...summary
              });
            }
          ]
        )
      );

      return compiledTrials;
    }
  });
}

export async function main(root: HTMLElement): Promise<void> {
  await run(root);
}

export default main;
