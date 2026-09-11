import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const globalsCssPath = path.resolve(process.cwd(), "src/app/globals.css");
const tailwindConfigPath = path.resolve(process.cwd(), "tailwind.config.js");
const buttonPath = path.resolve(process.cwd(), "src/components/ui/button.tsx");
const togglePath = path.resolve(process.cwd(), "src/components/topnav/ThemeSegmentToggle.tsx");

function extractCssVariables(block: string): Map<string, string> {
  const vars = new Map<string, string>();
  const varRegex = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let match: RegExpExecArray | null;
  while ((match = varRegex.exec(block)) !== null) {
    vars.set(match[1], match[2].trim());
  }
  return vars;
}

describe("M-TOKENS — Semantic Tokens & Theme Unification", () => {
  const globalsContent = fs.readFileSync(globalsCssPath, "utf-8");
  const tailwindContent = fs.readFileSync(tailwindConfigPath, "utf-8");
  const buttonContent = fs.readFileSync(buttonPath, "utf-8");
  const toggleContent = fs.readFileSync(togglePath, "utf-8");

  it("1. tailwind.config.js 에 9개 시맨틱 색 키 존재", () => {
    const semanticKeys = [
      "primary",
      "secondary",
      "muted",
      "accent",
      "destructive",
      "card",
      "popover",
      "input",
      "ring",
    ];
    for (const key of semanticKeys) {
      const regex = new RegExp(`\\b${key}\\s*:`);
      expect(tailwindContent).toMatch(regex);
    }
  });

  it("2. 각 매핑이 <alpha-value> 를 포함", () => {
    const tokensToCheck = [
      "background",
      "foreground",
      "primary",
      "secondary",
      "muted",
      "accent",
      "destructive",
      "card",
      "popover",
      "border",
      "input",
      "ring",
    ];
    for (const token of tokensToCheck) {
      const regex = new RegExp(`\\b${token}\\s*:[^,}]*<alpha-value>`);
      expect(tailwindContent).toMatch(regex);
    }
  });

  it("3. globals.css 의 :root 와 .dark 가 같은 변수 집합을 정의", () => {
    const rootBlockMatch = globalsContent.match(/:root\s*\{([\s\S]*?)\}/);
    expect(rootBlockMatch).not.toBeNull();
    const rootVars = extractCssVariables(rootBlockMatch![1]);

    const darkBlockMatch = globalsContent.match(/(?:^|\n)\.dark\s*\{([\s\S]*?)\}/);
    expect(darkBlockMatch).not.toBeNull();
    const darkVars = extractCssVariables(darkBlockMatch![1]);

    const rootKeys = [...rootVars.keys()].filter((k) => k !== "--radius-md");
    const darkKeys = [...darkVars.keys()];

    const missingInDark = rootKeys.filter((k) => !darkVars.has(k));
    const missingInRoot = darkKeys.filter((k) => !rootVars.has(k));

    expect(missingInDark).toEqual([]);
    expect(missingInRoot).toEqual([]);
  });

  it("4. 변수 값이 HSL 삼중값 형식", () => {
    const rootBlockMatch = globalsContent.match(/:root\s*\{([\s\S]*?)\}/);
    const darkBlockMatch = globalsContent.match(/(?:^|\n)\.dark\s*\{([\s\S]*?)\}/);
    const rootVars = extractCssVariables(rootBlockMatch![1]);
    const darkVars = extractCssVariables(darkBlockMatch![1]);

    const allEntries = [
      ...[...rootVars.entries()].filter(([k]) => k !== "--radius-md"),
      ...darkVars.entries(),
    ];

    const hslTripleRegex = /^\d+\s+\d+%\s+\d+%$/;
    for (const [name, rawVal] of allEntries) {
      const cleanVal = rawVal.replace(/\/\*[\s\S]*?\*\//g, "").trim();
      expect(cleanVal).not.toMatch(/#[0-9a-fA-F]{3,6}/);
      expect(cleanVal, `Variable ${name} value '${cleanVal}' should match HSL triple`).toMatch(
        hslTripleRegex
      );
    }
  });

  it("5. @media (prefers-color-scheme: dark) 가 globals.css 에 없다", () => {
    expect(globalsContent).not.toMatch(/prefers-color-scheme/);
  });

  it("6. body 가 hsl(var(--background)) 를 쓴다", () => {
    expect(globalsContent).toMatch(/body\s*\{[\s\S]*?background:\s*hsl\(var\(--background\)\);/);
    expect(globalsContent).not.toMatch(/background:\s*var\(--background\);/);
  });

  it("7. ThemeSegmentToggle 에 classList 직접 조작과 theme_preference 가 없다", () => {
    expect(toggleContent).not.toContain("classList");
    expect(toggleContent).not.toContain("theme_preference");
  });

  it("8. ThemeSegmentToggle 이 useTheme 을 import 한다", () => {
    expect(toggleContent).toMatch(
      /import\s*\{[^}]*useTheme[^}]*\}\s*from\s*['"]next-themes['"]/
    );
  });

  it("9. cobil 팔레트 6색이 살아 있다", () => {
    expect(tailwindContent).toContain("cobil:");
    const cobilShades = ["50", "100", "500", "600", "900", "950"];
    for (const shade of cobilShades) {
      const regex = new RegExp(`\\b${shade}\\s*:`);
      expect(tailwindContent).toMatch(regex);
    }
  });

  it("10. button.tsx 에 color-mix 가 없다", () => {
    expect(buttonContent).not.toContain("color-mix");
  });
});
