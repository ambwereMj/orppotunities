import { describe, expect, it } from "vitest";
import { afterTap } from "../src/telegram/handler.js";
import { chunks } from "../src/telegram/morning.js";

describe("one daily message", () => {
  it("splits long days into Telegram-sized parts on section boundaries", () => {
    const parts = chunks(["head", "a".repeat(3000), "b".repeat(3000), "tail"], 3900);
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.length <= 3900)).toBe(true);
    expect(parts[0].startsWith("head")).toBe(true);
    expect(parts[1].endsWith("tail")).toBe(true);
  });
  it("a tap changes only that item's row in the morning message", () => {
    const kb = [
      [{ text: "✅ 1 Apply", callback_data: "apply:a" }, { text: "💾 1 Save", callback_data: "save:a" }, { text: "🚫 1", callback_data: "ni:a" }],
      [{ text: "✅ 2 Apply", callback_data: "apply:b" }, { text: "💾 2 Save", callback_data: "save:b" }, { text: "🚫 2", callback_data: "ni:b" }],
    ];
    const out = afterTap(kb, "b", "✔ Saved", "https://x");
    expect(out[0]).toEqual(kb[0]);
    expect(out[1]).toEqual([{ text: "2. ✔ Saved", callback_data: "src:b" }]);
  });
  it("single-item messages still get the full confirmation keyboard", () => {
    const kb = [[{ text: "✅ Apply", callback_data: "apply:a" }, { text: "💾 Save", callback_data: "save:a" }]];
    expect(afterTap(kb, "a", "✔ Saved", "https://x")).toHaveLength(2);
  });
});
