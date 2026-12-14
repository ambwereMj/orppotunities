/** UN Careers (careers.un.org) internships, added 14 Dec 2026. Fixture: real API reply, trimmed. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnCareers } from "../src/sources/parsers.js";
import { fromOfficialText } from "../src/pipeline/process.js";
import { applyPreferences } from "../src/pipeline/preferences.js";
import type { SourceConfig } from "../src/types.js";
import { extracted, lead, profile } from "./helpers.js";

const json = readFileSync(new URL("./fixtures/uncareers.json", import.meta.url), "utf8");
const src: SourceConfig = { id: "un_careers", kind: "uncareers", url: "https://careers.un.org/api/public/opening/jo/list/filteredV2/en", type: "internship", enabled: true };

describe("UN Careers parser", () => {
  const leads = parseUnCareers(json, src);
  it("keeps internships only", () => {
    expect(leads).toHaveLength(2);
    expect(leads.every((l) => l.type === "internship")).toBe(true);
    expect(leads.map((l) => l.title).join(" ")).not.toMatch(/Security Coordination Officer/);
  });
  it("links to the official job page and carries the full official text", () => {
    expect(leads[0].url).toMatch(/^https:\/\/careers\.un\.org\/jobSearchDescription\/\d+\?language=en$/);
    expect(leads[0].aggregator).toBe(false);
    expect(leads[0].officialText!.length).toBeGreaterThan(1000);
    expect(leads[0].officialText).toMatch(/Deadline: \d{4}-\d{2}-\d{2}\./);
    expect(leads[0].location).toBe("Geneva");
  });
  it("tolerates an empty reply", () => {
    expect(parseUnCareers(JSON.stringify({ status: 1, data: { list: [] } }), src)).toEqual([]);
  });
});

describe("UN internships through the pipeline", () => {
  it("are built from the official text without fetching the JavaScript page, and marked unpaid", () => {
    const [first] = parseUnCareers(json, src);
    const out = fromOfficialText(first, profile, {});
    expect(out.kind).toBe("stored");
    if (out.kind !== "stored") return;
    expect(out.opp.lead.url).toContain("careers.un.org");
    expect(out.opp.eligibility.reasons.join(" ")).toContain("Unpaid (the page says so)");
  });
});

describe("unpaid label on internships", () => {
  const judge = (page: string) =>
    applyPreferences(lead({ type: "internship", title: "Software Engineering Intern" }), extracted({ title: "Software Engineering Intern" }), { verdict: "check", reasons: [] }, page).notes.join(" ");
  it("says unpaid when the page says so", () => {
    expect(judge("Interns are not financially remunerated by the United Nations.")).toContain("Unpaid (the page says so)");
  });
  it("says probably unpaid when no pay is stated", () => {
    expect(judge("Join our team for six months in Nairobi.")).toContain("probably unpaid");
  });
  it("says nothing when a stipend is stated", () => {
    expect(judge("Interns receive a monthly stipend of USD 1,000.")).not.toMatch(/unpaid/i);
  });
});

describe("final-year rule (UN internships)", () => {
  const withGrad = (y: number | null) => ({
    ...profile,
    education: y ? [{ level: "undergraduate", qualification: "BSc", institution: "JKUAT", current: true, expected_graduation: y }] : [],
  });
  const reasons = (y: number | null) => {
    const [first] = parseUnCareers(json, src);
    const out = fromOfficialText(first, withGrad(y), {});
    return out.kind === "stored" ? out.opp : null;
  };
  it("rules you out until your final year, and says when to look again", () => {
    const opp = reasons(new Date().getFullYear() + 3)!;
    expect(opp.eligibility.verdict).toBe("ineligible");
    expect(opp.eligibility.reasons.join(" ")).toMatch(/needs final-year students \(you finish \d{4}, so look again from \d{4}\)/);
  });
  it("asks you to confirm when your graduation year isn't in the profile", () => {
    expect(reasons(null)!.eligibility.reasons.join(" ")).toContain("confirm you qualify");
  });
  it("doesn't claim UN internships fund travel", () => {
    expect(reasons(null)!.eligibility.reasons.join(" ")).not.toContain("Funds travel");
  });
});
