import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DICTATIONS, RISKY_SENTENCES } from "@/eval/cases";
import { report, updateReadme } from "@/eval/report";
import { runEval, scoreLines } from "@/eval/run";
import { clipSource } from "@/eval/voices";
import { loadDemo } from "@/lib/demo/load";
import { recordDemo } from "@/lib/demo/record";
import { STORY } from "@/lib/demo/story";
import { checkKeys } from "@/lib/key-checks";
import { SarvamError } from "@/lib/sarvam/http";
import { checkNumbers } from "@/lib/talk/checks";
import { findMedicine, strengthsFor } from "@/lib/rx/medicines";
import { emptyFields } from "@/lib/rx/types";
import { chatReply, createSarvamMock, prismAnswers, schemaName, userText } from "./mocks/sarvam";
import { createWorld, mockFetch, TEST_ENV, type World } from "./mocks/world";

const ctx = { apiKey: "test-sarvam-key", sleep: async () => undefined };
const temporary = () => mkdtempSync(path.join(tmpdir(), "vanirx-"));
let world: World;

beforeAll(async () => {
  world = await createWorld();
});

beforeEach(() => {
  world.sarvam = createSarvamMock();
  globalThis.fetch = mockFetch(world.sarvam, world.supabase);
});

describe("make-demo", () => {
  const extracted = {
    items: [
      {
        medicine: "Amoxicillin", strength: "500 mg", form: "capsule", dose_qty: 1, times: ["morning", "afternoon", "night"],
        food: "after", duration_days: 5, as_needed: null, as_needed_reason: null, source_text: STORY.dictation,
        quotes: {
          medicine: "Amoxicillin", strength: "500 mg", form: "capsule", dose_qty: "1 capsule", times: "सुबह, दोपहर और रात",
          food: "खाने के बाद", duration_days: "5 दिन", as_needed: null,
        },
      },
    ],
  };

  function tellTheStory() {
    const queue = STORY.turns.map(({ text }) => text);
    world.sarvam.on("/speech-to-text", () => ({ transcript: queue.shift() }));
    world.sarvam.on("/v2/dictate", () => ({ transcript: STORY.dictation, text: STORY.dictation, corrections: [], degraded: null }));
    world.sarvam.on("/translate", (call) => ({ translated_text: call.json?.input }));
    world.sarvam.on("/v1/chat/completions", (call) => {
      if (schemaName(call) === "prescription_items") return chatReply(extracted);
      if (schemaName(call) === "allergy_mentions") {
        return chatReply({ allergies: [{ substance: "penicillin", quote: "எனக்கு பென்சிலின் ஒவ்வாமை இருக்கிறது" }] });
      }
      return chatReply({ source: userText(call), translation: userText(call) });
    });
  }

  it("records the whole story and the demo page can replay it", async () => {
    tellTheStory();
    const { run, files } = await recordDemo(ctx, new Date("2026-12-28T10:00:00Z"), () => undefined);
    expect(run.kind).toBe("recorded");
    expect(run.draftedFlags.map(({ code }) => code)).toContain("allergy");
    expect(run.approved.medicine_generic).toBe("Azithromycin");
    expect(run.turns.filter(({ speaker }) => speaker === "patient").every((turn) => turn.translatedAudio === null)).toBe(true);

    const file = path.join(temporary(), "run.json");
    writeFileSync(file, JSON.stringify(run));
    expect(loadDemo(file)).toEqual(run);
    const sounds = [run.instructionAudio, run.dictation.audio, ...run.turns.flatMap((t) => [t.spokenAudio, t.translatedAudio])];
    for (const sound of sounds) if (sound) expect(files.has(path.basename(sound))).toBe(true);
  });

  it("holds back the audio of a flagged translation in the demo too", async () => {
    tellTheStory();
    world.sarvam.on("/v2/systemone", (call) => prismAnswers(call, { negation: 0.1 }));
    const { run } = await recordDemo(ctx, new Date(), () => undefined);
    expect(run.turns.every((turn) => turn.status === "flagged" && turn.translatedAudio === null)).toBe(true);
  });

  it("refuses to save a run where the allergy was not found", async () => {
    tellTheStory();
    world.sarvam.on("/v1/chat/completions", (call) =>
      schemaName(call) === "allergy_mentions" ? chatReply({ allergies: [] }) : chatReply({ source: userText(call), translation: userText(call) }),
    );
    await expect(recordDemo(ctx, new Date(), () => undefined)).rejects.toThrow(/penicillin allergy/);
  });

  it("falls back to the scripted example when no run is saved", () => {
    const run = loadDemo(path.join(temporary(), "none.json"));
    expect(run.kind).toBe("scripted");
    expect(run.draftedFlags.some(({ code, severity }) => code === "allergy" && severity === "block")).toBe(true);
    expect(run.instruction).not.toBe("");
    expect(world.sarvam.calls).toHaveLength(0);
  });
});

describe("evaluation", () => {
  it("has 30 dictations and 10 risky sentences of each kind", () => {
    expect(DICTATIONS).toHaveLength(30);
    expect(RISKY_SENTENCES).toHaveLength(40);
    for (const kind of ["negation", "start_stop", "numbers", "body_side"]) {
      expect(RISKY_SENTENCES.filter((test) => test.kind === kind)).toHaveLength(10);
    }
    expect(new Set([...DICTATIONS, ...RISKY_SENTENCES].map(({ id }) => id)).size).toBe(70);
  });

  it("expects only listed medicines and strengths", () => {
    for (const { id, expected } of DICTATIONS) {
      for (const { medicine, strength } of expected) {
        const match = findMedicine(medicine);
        expect(match, id).not.toBeNull();
        if (match && strength) expect(strengthsFor(match.medicine, null), id).toContain(strength);
      }
    }
  });

  it("scores each detail on its own and reports extra lines", () => {
    const expected = [{ medicine: "Cefixime", strength: "200 mg", times: ["morning" as const] }];
    const wrong = { ...emptyFields(), medicine_generic: "Cefixime", strength: "100 mg" };
    const { lines, extra } = scoreLines(expected, [wrong, { ...emptyFields(), medicine_generic: "Aspirin" }]);
    expect(lines[0]).toMatchObject({ medicine: true, strength: false, schedule: false });
    expect(extra).toEqual(["Aspirin"]);
  });

  it("reuses a voice, prefers a real recording, and says which was used", async () => {
    const recordings = temporary();
    const cache = temporary();
    const clips = clipSource(ctx, recordings, cache);
    expect((await clips("a", "Hello", "en-IN")).synthetic).toBe(true);
    await clips("a", "Hello", "en-IN");
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(1);
    writeFileSync(path.join(recordings, "a.m4a"), "real");
    expect(await clips("a", "Hello", "en-IN")).toMatchObject({ synthetic: false });
  });

  it("writes every failure, the voices and the date", async () => {
    const [dictation, second] = DICTATIONS;
    const [negation] = RISKY_SENTENCES;
    if (!dictation || !second || !negation) throw new Error("no cases");
    world.sarvam.on("/v2/dictate", () => ({ transcript: "nothing useful", text: "nothing useful" }));
    world.sarvam.on("/speech-to-text", () => Response.json({ error: { message: "bad audio", code: "x" } }, { status: 400 }));
    world.sarvam.on("/v1/chat/completions", () => chatReply({ items: [] }));
    const result = await runEval(ctx, clipSource(ctx, temporary(), temporary()), { dictations: [dictation, second], risky: [negation] });
    const text = report(result, new Date("2026-12-28T10:00:00Z"));
    expect(text).toContain("Date: 28 December 2026");
    expect(text).toContain("| Medicine | 0 of 2 lines |");
    expect(text).toContain(`**${dictation.id}**`);
    expect(text).toContain("synthetic Bulbul voice");
    expect(text).toMatch(/could not be scored[\s\S]*bad audio/);
    expect(updateReadme("a\n<!-- eval:start -->\nNot run yet\n<!-- eval:end -->\nb", result)).toContain("0 of 2 lines");
    expect(updateReadme("no markers", result)).toBe("no markers");
  });

  it("reports planted mistakes that were missed and translations held back", async () => {
    const test = RISKY_SENTENCES.find(({ kind }) => kind === "negation");
    if (!test) throw new Error("no cases");
    world.sarvam.on("/speech-to-text", () => ({ transcript: test.text }));
    world.sarvam.on("/v1/chat/completions", (call) => chatReply({ source: userText(call), translation: "x" }));
    world.sarvam.on("/translate", () => ({ translated_text: "came back 5" }));
    const result = await runEval(ctx, clipSource(ctx, temporary(), temporary()), { dictations: [], risky: [test] });
    const text = report(result, new Date());
    expect(result.risky[0]).toMatchObject({ caught: false });
    expect(text).toContain("| Negation | 0 of 1 | 1 of 1 |");
    expect(text).toContain(test.altered);
    expect(text).toContain("came back 5");
  });

  it("stops the whole run when the account is out of credits", async () => {
    world.sarvam.on("/v2/dictate", () => Response.json({}, { status: 402 }));
    const run = runEval(ctx, clipSource(ctx, temporary(), temporary()), { dictations: DICTATIONS.slice(0, 1), risky: [] });
    await expect(run).rejects.toThrow(SarvamError);
  });

  it("catches every planted change to a number in plain code", () => {
    const numbers = RISKY_SENTENCES.filter(({ kind, text, altered }) => kind === "numbers" && !text.includes("4 हफ़्ते") && text !== altered);
    for (const { id, text, altered } of numbers) {
      const caught = checkNumbers({ transcript: text, source: text, translation: altered, back: altered }).length > 0;
      // Swapping two numbers in one sentence keeps the same digits, so only Prism can notice it.
      expect(caught, id).toBe(id !== "risk-25");
    }
  });

  it("has a results file that is either real or says it has not been run", () => {
    expect(readFileSync("eval/results.md", "utf8")).toMatch(/Not run yet|Date: /);
  });
});

describe("check:keys", () => {
  it("reports OK for every service with one call each", async () => {
    world.sarvam.on("/speech-to-text", () => ({ transcript: "Hello" }));
    world.sarvam.on("/v2/dictate", () => ({ transcript: "Hello", text: "Hello" }));
    world.sarvam.on("/v1/chat/completions", () => chatReply({ ok: true }));
    world.sarvam.on("/translate", () => ({ translated_text: "नमस्ते" }));
    const checks = await checkKeys(TEST_ENV);
    expect(checks.filter(({ problem }) => problem)).toEqual([]);
    expect(checks).toHaveLength(8);
    expect(world.sarvam.calls).toHaveLength(6);
  });

  it("names what is wrong without showing a value", async () => {
    world.sarvam.on("/text-to-speech", () => Response.json({}, { status: 402 }));
    world.sarvam.on("/v1/chat/completions", () => Response.json({}, { status: 403 }));
    const source = { ...TEST_ENV, ACCESS_CODE: "short", SESSION_SECRET: "" };
    const text = (await checkKeys(source)).map(({ name, problem }) => `${name}: ${problem ?? "OK"}`).join("\n");
    expect(text).toContain("ACCESS_CODE must be at least 8 characters");
    expect(text).toContain("SESSION_SECRET is not set");
    expect(text).toContain("out of credits");
    expect(text).toContain("Sarvam 105B: Sarvam did not accept the API key.");
    for (const value of [TEST_ENV.SARVAM_API_KEY, TEST_ENV.SUPABASE_SECRET_KEY, "short:"]) expect(text).not.toContain(value);
  });
});
