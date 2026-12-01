import { describe, expect, it } from "vitest";
import { displayTitle } from "../src/pipeline/title.js";
import { runStats, statsLine, whyNot } from "../src/pipeline/why.js";
import { activePlans, focusLine, isDone, planButtons, planText, PLANS, planEntry } from "../src/apply/plans.js";
import { weekRuns } from "../src/jobs/alerts.js";
import type { Opportunity } from "../src/types.js";

describe("clear titles", () => {
  it("prefixes the organisation when a title is generic", () => {
    expect(displayTitle("Program Description", null, "https://www.oist.jp/research-internship")).toBe("OIST — Program Description");
    expect(displayTitle("Internship Opportunities", "Kaust", "https://x.example")).toBe("Kaust — Internship Opportunities");
    expect(displayTitle("Faculty & Research Internship Project Availability", null, "https://vsrp.kaust.edu.sa/x")).toBe("KAUST — Faculty & Research Internship Project Availability");
  });
  it("leaves specific titles alone", () => {
    expect(displayTitle("Stipendium Hungaricum Scholarship 2027", null, "https://stipendiumhungaricum.hu")).toBe("Stipendium Hungaricum Scholarship 2027");
    expect(displayTitle("Frontend Developer at Acme", "Acme", "https://acme.com")).toBe("Frontend Developer at Acme");
  });
});

describe("why items were left out", () => {
  it("turns reasons into plain words", () => {
    expect(whyNot(["your preferences: not fully funded"])).toBe("not fully funded");
    expect(whyNot(["rejected by scam filter: charges an application/registration fee"])).toBe("asks for a fee / scam signs");
    expect(whyNot(["your preferences: study destination not on your country list (Malaysia)"])).toBe("study country not on your list");
    expect(whyNot(["your preferences: full-time job (you said no full-time jobs)"])).toBe("full-time job");
  });
  it("summarises a run", () => {
    const o = (verdict: "eligible" | "check" | "ineligible", r: string) => ({ eligibility: { verdict, reasons: [r] } }) as unknown as Opportunity;
    const s = runStats("2026-12-02", 140, 90, [o("ineligible", "your preferences: not fully funded"), o("ineligible", "your preferences: not fully funded"), o("check", "x"), o("eligible", "y")]);
    expect(s).toMatchObject({ listings: 140, screened: 90, read: 4, leads: 1, maybes: 1 });
    expect(statsLine(s)).toContain("not fully funded (2)");
    expect(weekRuns([s, s])[0]).toContain("280 new listings");
  });
});

describe("application plans", () => {
  const sh = planEntry("stipendium_hungaricum")!;
  it("is active while Hungary's window is open", () => {
    expect(activePlans(new Date("2026-12-02T05:00:00Z")).map((e) => e.id)).toContain("stipendium_hungaricum");
    expect(activePlans(new Date("2027-03-01T05:00:00Z"), 21).map((e) => e.id)).not.toContain("stipendium_hungaricum");
  });
  it("document steps tick themselves when the scans are in the vault", () => {
    const i = PLANS.stipendium_hungaricum.findIndex((s) => s.docs);
    expect(isDone(PLANS.stipendium_hungaricum[i], i, [], ["passport", "kcse", "kcse_results", "leaving_cert"])).toBe(true);
    expect(isDone(PLANS.stipendium_hungaricum[i], i, [], ["passport"])).toBe(false);
  });
  it("shows progress, the next step and tick buttons", () => {
    const now = new Date("2026-12-02T05:00:00Z");
    expect(planText(sh, [0], [], now)).toContain("1/10 steps done");
    expect(focusLine(sh, [0], [], now)).toContain("Next: Pick up to 2");
    expect(planButtons(sh, [0], []).flat().filter((b) => b.callback_data?.startsWith("pl:"))).toHaveLength(10);
    expect(planText(sh, [], [], now)).toContain("official guide wins");
  });
  it("plans contain no Master's/PhD steps", () => {
    for (const steps of Object.values(PLANS)) for (const s of steps) expect(s.text).not.toMatch(/master'?s|phd/i);
  });
});
