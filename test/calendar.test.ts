import { describe, expect, it } from "vitest";
import { CALENDAR, cycleKey, daysToOpen, isOpen } from "../src/pipeline/calendar.js";
import { calendarText } from "../src/jobs/alerts.js";

const sh = CALENDAR.find((e) => e.id === "stipendium_hungaricum")!;
const mext = CALENDAR.find((e) => e.id === "mext_japan")!;

describe("scholarship calendar", () => {
  it("handles windows that cross New Year (Hungary: Nov – 15 Jan)", () => {
    expect(isOpen(sh, new Date("2026-12-01T06:00:00Z"))).toBe(true);
    expect(isOpen(sh, new Date("2027-01-10T06:00:00Z"))).toBe(true);
    expect(isOpen(sh, new Date("2027-03-01T06:00:00Z"))).toBe(false);
  });
  it("counts days to the next opening", () => {
    expect(daysToOpen(mext, new Date("2027-04-01T00:00:00Z"))).toBe(19);
    expect(daysToOpen(mext, new Date("2027-04-25T00:00:00Z"))).toBe(0);
    expect(daysToOpen(mext, new Date("2027-06-01T00:00:00Z"))).toBeGreaterThan(300);
  });
  it("one reminder per stage per cycle (Dec and Jan are the same Hungary cycle)", () => {
    expect(cycleKey(sh, "open", new Date("2026-12-01T00:00:00Z"))).toBe(cycleKey(sh, "open", new Date("2027-01-10T00:00:00Z")));
    expect(cycleKey(sh, "open", new Date("2027-11-05T00:00:00Z"))).not.toBe(cycleKey(sh, "open", new Date("2026-12-01T00:00:00Z")));
  });
  it("only undergraduate/exchange programmes; every entry says to confirm", () => {
    for (const e of CALENDAR) expect(`${e.name} ${e.note}`).not.toMatch(/master'?s|phd/i);
    expect(calendarText(new Date("2026-12-01T06:00:00Z"))).toContain("confirm");
    expect(calendarText(new Date("2026-12-01T06:00:00Z"))).toContain("open now");
  });
});
