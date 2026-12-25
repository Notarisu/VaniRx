import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { envProblems, liveEnv, MissingEnvError } from "@/lib/env";
import { explainLine } from "@/lib/explain";
import { toDictateLanguage } from "@/lib/languages";
import { REQUIRED_PHRASES } from "@/lib/recorded-lines";
import { readRecordedLanguage, recordedLanguages } from "@/lib/recordings";
import { AZITHROMYCIN } from "@/lib/demo/story";

const walk = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    return statSync(file).isDirectory() ? walk(file) : [file];
  });

const code = [...walk("app"), ...walk("components"), ...walk("lib")].filter((file) => /\.tsx?$/.test(file));
const read = (file: string) => readFileSync(file, "utf8");

function resolveImport(from: string, target: string): string | null {
  if (!target.startsWith(".") && !target.startsWith("@/")) return null;
  const base = target.startsWith("@/") ? target.slice(2) : path.join(path.dirname(from), target);
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((file) => code.includes(file)) ?? null;
}

/** Everything a file pulls in at run time. Type-only imports disappear in the build, so they do not count. */
function reaches(start: string, stopAt: (file: string) => boolean = () => false): { files: Set<string>; packages: Set<string> } {
  const files = new Set([start]);
  const packages = new Set<string>();
  for (const file of files) {
    if (file !== start && stopAt(file)) continue;
    for (const [, target] of read(file).matchAll(/^(?:import(?! type)|export)[^;]*?from "([^"]+)"/gm)) {
      const next = resolveImport(file, target ?? "");
      if (next) files.add(next);
      else packages.add(target ?? "");
    }
  }
  return { files, packages };
}

const SERVER_ONLY = /^lib\/(?:sarvam|db|server|auth)\/|^lib\/(?:env|clips|visits|prescriptions|patient-link)\.ts$/;
const isClient = (file: string) => read(file).startsWith('"use client"');

describe("secrets stay on the server", () => {
  it.each(code.filter(isClient))("%s", (file) => {
    const { files, packages } = reaches(file);
    expect([...files].filter((reached) => SERVER_ONLY.test(reached))).toEqual([]);
    expect([...packages].filter((name) => name.startsWith("node:") || name.startsWith("@supabase"))).toEqual([]);
  });
});

describe("the public demo", () => {
  it("cannot reach Sarvam or the database, and makes no requests", () => {
    for (const page of ["app/page.tsx", "app/demo/page.tsx"]) {
      const files = [...reaches(page).files];
      expect(files.filter((file) => SERVER_ONLY.test(file))).toEqual([]);
      expect(files.filter((file) => /\bfetch\(/.test(read(file)))).toEqual([]);
    }
  });

  it("carries both labels word for word", () => {
    const text = read("components/demo/demo-walkthrough.tsx");
    expect(text).toContain('"Scripted example"');
    expect(text).toContain('"Recorded run with an invented patient and synthetic voices"');
  });
});

describe("every screen", () => {
  const screens = code.filter((file) => /^app\/.*(?:page|error|not-found)\.tsx$/.test(file));

  it.each(screens)("%s shows the prototype notice", (screen) => {
    const drawn = [...reaches(screen).files].filter((file) => file.endsWith(".tsx")).map(read);
    expect(read("lib/config.ts")).toContain('"Prototype. Not for clinical use."');
    expect(drawn.some((text) => text.includes("<Shell") || text.includes("{PROTOTYPE_NOTICE}"))).toBe(true);
  });

  it("uses colour tokens, never a colour of its own", () => {
    const offenders = code.filter((file) => /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\(|hsl|gradient|-(?:red|green|blue|gray|slate|orange|amber)-\d/i.test(read(file)));
    expect(offenders).toEqual([]);
    const usesOrange = code.filter((file) => /-logo\b/.test(read(file)));
    expect(usesOrange).toEqual(["components/shell.tsx"]);
  });
});

describe("settings", () => {
  it("names every missing or unusable setting without its value", () => {
    expect(envProblems({}).map(({ name }) => name)).toEqual([
      "SARVAM_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "ACCESS_CODE", "SESSION_SECRET", "DAILY_CALL_LIMIT",
    ]);
    const source = { SARVAM_API_KEY: "secret-value", SUPABASE_URL: "nonsense-url", SESSION_SECRET: "tiny-secret", DAILY_CALL_LIMIT: "lots" };
    expect(() => liveEnv(source)).toThrow(MissingEnvError);
    const text = JSON.stringify(envProblems(source));
    for (const value of Object.values(source)) expect(text).not.toContain(value);
  });

  it("converts Odia only for Dictate", () => {
    expect(toDictateLanguage("od-IN")).toBe("or-IN");
    expect(toDictateLanguage("hi-IN")).toBe("hi-IN");
  });
});

describe("human recordings", () => {
  function record(language: string, missing: string[] = []): string {
    const root = mkdtempSync(path.join(tmpdir(), "vanirx-"));
    const folder = path.join(root, language);
    mkdirSync(folder);
    const phrases = Object.fromEntries(
      REQUIRED_PHRASES.map((id, index) => {
        const file = `${index}.mp3`;
        if (!missing.includes(id)) writeFileSync(path.join(folder, file), "sound");
        return [id, { file, text: `phrase ${index}` }];
      }),
    );
    writeFileSync(path.join(folder, "manifest.json"), JSON.stringify({ reviewed: false, phrases }));
    return root;
  }

  it("offers a language Bulbul cannot speak only when every clip exists", () => {
    expect(recordedLanguages(record("ur-IN"))).toEqual(["ur-IN"]);
    expect(recordedLanguages(record("ur-IN", ["days.3"]))).toEqual([]);
    expect(recordedLanguages(record("ta-IN"))).toEqual([]);
    expect(recordedLanguages("no-such-folder")).toEqual([]);
  });

  it("plays the phrases of a line in order, and nothing when one does not exist", () => {
    const recorded = readRecordedLanguage("ur-IN", record("ur-IN"));
    const spoken = explainLine(AZITHROMYCIN, "ur-IN", recorded);
    expect(spoken.kind === "recorded" && spoken.files).toHaveLength(4);
    const unusual = explainLine({ ...AZITHROMYCIN, duration_days: 11, source_text: "for 11 days" }, "ur-IN", recorded);
    expect(unusual).toEqual({ kind: "original", text: "for 11 days" });
  });
});
