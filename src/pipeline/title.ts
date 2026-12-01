/**
 * Titles like "Program Description" or "Internship Opportunities" don't say whose they are.
 * Prefix the organisation (provider, or the site's name) when the title is generic.
 */
const GENERIC =
  /^(the )?(program(me)?|internships?|research|faculty|projects?|summer|call for|description|overview|opportunit|learn|join|apply|become|about|welcome|introduction|eligibility|how to|our |students?|scholarships?|fellowships?)\b/i;

function brand(provider: string | null | undefined, url: string): string | null {
  const p = (provider ?? "").trim();
  if (p && p.length <= 40 && !/^unknown/i.test(p)) return p;
  try {
    const parts = new URL(url).hostname.replace(/^www\./, "").split(".");
    const label = parts.length > 2 && /^(ac|co|go|or|edu|gov)$/.test(parts.at(-2)!) ? parts.at(-3)! : parts.at(-2)!;
    if (!label) return null;
    return label.length <= 5 ? label.toUpperCase() : label[0].toUpperCase() + label.slice(1);
  } catch {
    return null;
  }
}

export function displayTitle(title: string, provider: string | null | undefined, url: string): string {
  const t = title.trim().replace(/\s+/g, " ");
  const b = brand(provider, url);
  if (!b || t.toLowerCase().includes(b.toLowerCase())) return t;
  const words = t.split(" ").length;
  return GENERIC.test(t) || words <= 2 ? `${b} — ${t}` : t;
}
