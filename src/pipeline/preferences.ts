import type { EligibilityResult, Extracted, Lead } from "../types.js";
import { trackFor, type Track } from "../lib/track.js";

/**
 * YOUR PREFERENCES (updated 1 Dec 2026). These override everything else.
 *
 *  Scholarships  → FULLY FUNDED, ENGINEERING (electrical/computer first), studying ABROAD in a
 *                  country on your list. Undergraduate degrees (you apply as a KCSE graduate) or
 *                  exchange / research programmes (student track). Master's/PhD ignored.
 *  Jobs / remote → part-time / freelance / contract within reach (no full-time, no senior,
 *                  no licensed professions, no 3+ years). Kenya remote/hybrid preferred.
 *  Everything else → must fund TRAVEL or BUILD you.
 *  Never         → AI-training work, bootcamps, unpaid online courses, ANY application fee.
 */

export interface PreferenceResult {
  drop: string | null; // reason the item is excluded
  notes: string[]; // shown with the item
  boost: number; // added to the score
  track: Track;
}

const NEVER: [RegExp, string][] = [
  [/\b(ai|llm|model) ?(trainer|training (jobs?|work|tasks?)|tutor|rater|evaluator)\b|\btrain(ing)? (ai|llms?|models?)\b|\brlhf\b|\b(ai|llm) coding tasks\b|\bdata (annotat|label)|\bannotat(or|ion) (jobs?|work|specialist)\b|\bsearch (quality )?rater\b|\bprompt (writer|engineer(ing)? tasks)\b|\boutlier\.ai\b|\bdataannotation\b|\bexpert talent pool\b|\b(ai|llm) (expert|specialist) (network|pool)\b|\b(rl|reinforcement learning) environments?\b/i, "AI-training / annotation work (you said no)"],
  [/\bboot ?camps?\b/i, "bootcamp (you said no)"],
  [/\b(mooc|e-?learning|self-paced|free online (course|training)|online (course|courses|training|certificate|certification|learning programme|learning program))\b|\bonline (and|or) (free|self)/i, "online course (you said no unpaid online courses)"],
];

const PAID = /\b(stipend|salary|paid (internship|role|position|fellowship)|allowance|honorari|per (month|hour|week)|\$\s?\d|usd\s?\d|kes\s?\d|ksh\s?\d|€\s?\d|£\s?\d)/i;
/** Pages that say outright there is no pay (e.g. UN internships: "Interns are not financially remunerated"). */
const UNPAID = /\b(not (financially )?remunerated|unpaid|no (stipend|salary|remuneration)|without (pay|remuneration|a stipend))\b[^.]*/i;
/** "Costs and arrangements for travel, visas, accommodation… are the responsibility of interns." */
const SELF_FUNDED_TRAVEL = /\b(travel|visas?|accommodation|living expenses)\b[^.]{0,120}\b(responsibility of (the )?(interns?|participants?|applicants?|candidates?)|at (their|your) own (cost|expense)|(is|are) not (covered|provided|funded))/i;
const FULLY_FUNDED_CLAIM = /\b(fully[- ]funded|full scholarships?|full tuition (waiver )?(and|&|\+) (a )?(monthly )?(stipend|living)|covers? (all|full) (costs|expenses))\b/i;
const EE_CE = /\b(electr\w*|computer|comput\w*|software|ict|information (and communication )?technolog\w*|telecom\w*|embedded|robotic\w*|mechatronic\w*|automation|power systems?|data science|artificial intelligence|cyber\w*|stem|engineering|technology)\b/i;
const ALL_FIELDS = /\b(all|any|various|multiple|every) (fields?|disciplines?|subjects?|areas?|programmes?|programs?)\b|\bopen to all\b/i;
const BUSINESS = /\b(mba|business (school|administration)|management (program|programme)|said business|global management|executive education|finance)\b/i;
/** Roles that need a professional qualification you don't have (degree/licence in another field). */
const LICENSED = /\b(nurse|nursing|physician|doctor|surgeon|dentist|pharmacist|pharmac\w*|attorney|lawyer|paralegal|counsel|legal|cpa|accountant|bookkeep\w*|actuar\w*|auditor|therapist|psycholog\w*|counsel+or|clinical|patient|medical|endocrinolog\w*|cardiolog\w*|radiolog\w*|veterinar\w*|licensed|registered (nurse|dietitian)|social worker|teacher certification)\b/i;
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|head of|director|vp|vice president|manager|architect|chief)\b/i;
const TRAVEL = /\b(travel|flights?|airfare|air ticket|visa (fees|costs|support)|accommodation|in[- ]person|on[- ]site|onsite|held in|hosted in|conference|summit|exchange|study tour|abroad|relocation|residential)\b/i;
const GROWTH = /\b(fellowships?|mentor\w*|internships?|research|leadership|award|prize|competition|hackathon|challenge|accelerator|incubat\w*|summer (school|program|programme)|exchange|grant|apprentice\w*|residency|open source|scholars? program)\b/i;

const COUNTRY =
  /\b(usa|us|united states|canada|mexico|brazil|argentina|colombia|chile|peru|uk|united kingdom|ireland|spain|portugal|france|germany|netherlands|poland|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|romania|ukraine|india|pakistan|bangladesh|philippines|indonesia|vietnam|singapore|malaysia|thailand|japan|korea|china|hong kong|taiwan|australia|new zealand|israel|turkey|uae|saudi arabia|egypt|nigeria|south africa|latam|apac|europe|north america)\b/i;
/** Common words in Portuguese/Spanish/French/German job titles (local-language roles). */
const NON_ENGLISH_TITLE = /\b(analista|desarrollador|desenvolvedor|ingeniero|engenheiro|júnior|pleno|vaga|práctica|estagiário|stagiaire|ingénieur|développeur|entwickler|werkstudent|praktikum)\b/i;

/** Countries with stronger education systems that you chose (1 Dec 2026), with their web domains. */
const DESTINATIONS: [string, RegExp, string[]][] = [
  ["USA", /\b(united states|u\.s\.a?\.?|usa|america)\b/i, ["edu"]],
  ["Canada", /\b(canada|canadian)\b/i, ["ca"]],
  ["UK", /\b(united kingdom|uk|britain|british|england|scotland|wales|chevening|commonwealth scholarship commission)\b/i, ["uk"]],
  ["Ireland", /\b(ireland|irish)\b/i, ["ie"]],
  ["Germany", /\b(germany|german|daad|deutschland)\b/i, ["de"]],
  ["Netherlands", /\b(netherlands|dutch|holland|delft|eindhoven|twente)\b/i, ["nl"]],
  ["Switzerland", /\b(switzerland|swiss|eth zurich|epfl)\b/i, ["ch"]],
  ["Austria", /\b(austria|austrian)\b/i, ["at"]],
  ["Belgium", /\b(belgium|belgian|ku leuven|vlir)\b/i, ["be"]],
  ["France", /\b(france|french|eiffel)\b/i, ["fr"]],
  ["Sweden", /\b(sweden|swedish)\b/i, ["se"]],
  ["Norway", /\b(norway|norwegian)\b/i, ["no"]],
  ["Denmark", /\b(denmark|danish)\b/i, ["dk"]],
  ["Finland", /\b(finland|finnish)\b/i, ["fi"]],
  ["Italy", /\b(italy|italian)\b/i, ["it"]],
  ["Spain", /\b(spain)\b/i, ["es"]],
  ["Hungary", /\b(hungary|hungarian|stipendium hungaricum)\b/i, ["hu"]],
  ["Czechia", /\b(czechia|czech republic|czech)\b/i, ["cz"]],
  ["Poland", /\b(poland)\b/i, ["pl"]],
  ["Japan", /\b(japan|japanese|mext|oist|monbukagakusho)\b/i, ["jp"]],
  ["South Korea", /\b(south korea|korea|korean|gks|kaist|postech)\b/i, ["kr"]],
  ["China", /\b(china|chinese government|csc scholarship|campus ?china)\b/i, ["cn"]],
  ["Taiwan", /\b(taiwan|taiwanese)\b/i, ["tw"]],
  ["Hong Kong", /\b(hong kong|hku|hkust|cuhk)\b/i, ["hk"]],
  ["Singapore", /\b(singapore|nus|ntu singapore)\b/i, ["sg"]],
  ["Australia", /\b(australia|australian)\b/i, ["au"]],
  ["New Zealand", /\b(new zealand|manaaki)\b/i, ["nz"]],
  ["Israel", /\b(israel|israeli|technion|weizmann)\b/i, ["il"]],
  ["Türkiye", /\b(t[üu]rkiye|turkey|t[üu]rkiye burslar[ıi])\b/i, ["tr"]],
  ["Saudi Arabia (KAUST)", /\bkaust\b/i, []],
];
/** Places not on your list (study in Africa, South/South-East Asia, Gulf, Russia…). */
const OTHER_DESTINATION =
  /\b(kenya|uganda|rwanda|tanzania|ethiopia|nigeria|ghana|south africa|egypt|morocco|mauritius|botswana|zambia|india|pakistan|bangladesh|sri lanka|malaysia|indonesia|thailand|philippines|vietnam|brunei|russia|belarus|kazakhstan|uae|dubai|qatar|kuwait|oman|bahrain|cyprus|serbia|romania|bulgaria|ukraine|georgia|azerbaijan|mexico|brazil|morocco|algeria|tunisia)\b/i;
const OTHER_TLD = /\.(ke|ug|rw|tz|et|ng|gh|za|eg|ma|mu|bw|zm|in|pk|bd|lk|my|id|th|ph|vn|bn|ru|by|kz|ae|qa|kw|om|bh|cy|rs|ro|bg|ua|ge|az|mx|br)$/i;

export interface Destination {
  ok: boolean | null; // null = not stated
  country: string | null;
}

/** Where you would study, from the title, provider, official web address and "study in X" text. */
export function destination(title: string, provider: string, url: string, pageText = ""): Destination {
  const head = `${title} ${provider}`;
  const tld = (() => {
    try {
      return new URL(url).hostname.split(".").pop() ?? "";
    } catch {
      return "";
    }
  })();
  for (const [name, re] of DESTINATIONS) if (re.test(head)) return { ok: true, country: name };
  const other = head.match(OTHER_DESTINATION);
  if (other && /\b(in|study in|universit\w* (of|in)|government|scholarships? (in|at|for study in))\b/i.test(head)) return { ok: false, country: other[0] };
  for (const [name, , tlds] of DESTINATIONS) if (tlds.includes(tld)) return { ok: true, country: name };
  if (OTHER_TLD.test(`.${tld}`)) return { ok: false, country: `.${tld} site` };
  const studyIn = pageText.slice(0, 6000).match(/\b(?:study|studies|studying|hosted|held|takes? place)\s+(?:\w+\s+){0,2}in\s+([A-Z][a-zA-Zü]+(?: [A-Z][a-z]+)?)/);
  if (studyIn) {
    for (const [name, re] of DESTINATIONS) if (re.test(studyIn[1])) return { ok: true, country: name };
    if (OTHER_DESTINATION.test(studyIn[1])) return { ok: false, country: studyIn[1] };
  }
  return { ok: null, country: null };
}

const LATER_DEGREE = /\b(master'?s|masters|msc|m\.sc|meng|mba|llm|ph\.?d|doctoral|doctorate|postgraduate|post-graduate|postdoc\w*)\b/i;
const UNDERGRAD = /\b(undergraduate|bachelor'?s?|bsc|b\.sc|beng|first degree|all levels|any level)\b/i;
const OTHER_ENGINEERING = /\b(engineering|engineer|mechanical|civil|chemical|aerospace|materials|industrial|biomedical engineering|mining|petroleum|structural)\b/i;
const FULL_TIME = /\b(full[- ]time|fulltime|40 ?h(ours)?( per|\/) ?week|permanent( role| position)?)\b/i;
const PART_TIME = /\b(part[- ]time|freelance|contract(or)?|project[- ]based|flexible hours|hourly|gig|per task)\b/i;
const LATER_COSTS =
  /\b(ielts|toefl|duolingo english test|medical (examination|exam|check|report)|visa (application )?fee|health insurance (is )?(not covered|at your own cost)|police clearance)\b/gi;

/** Years of experience the posting asks for (largest number stated), or null. */
export function yearsRequired(text: string): number | null {
  let max: number | null = null;
  for (const m of text.matchAll(/\b(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?)(?:'|’)?\s+(?:of\s+)?(?:\w+\s+){0,4}?experience\b/gi)) {
    const n = Number(m[1]);
    if (n <= 20) max = Math.max(max ?? 0, n);
  }
  return max;
}

export function applyPreferences(lead: Lead, x: Extracted, el: EligibilityResult, pageText = ""): PreferenceResult {
  const notes: string[] = [];
  let boost = 0;
  const title = `${x.title || lead.title}`;
  const text = `${title} ${lead.summary ?? ""} ${x.fundingDetails.value ?? ""} ${x.howToApply.value ?? ""}`;
  const all = `${text} ${pageText.slice(0, 20000)}`;
  const track = trackFor(lead.type, `${title} ${lead.summary ?? ""} ${x.studyLevels.value.join(" ")}`);
  const result = (drop: string | null): PreferenceResult => ({ drop, notes, boost, track });

  for (const [re, why] of NEVER) if (re.test(`${title} ${lead.summary ?? ""}`)) return result(why);

  // Master's / PhD: ignored (you said so). Fellowships for graduates too.
  const levels = x.studyLevels.value.join(" ");
  const laterOnly = (LATER_DEGREE.test(title) && !UNDERGRAD.test(title)) || (LATER_DEGREE.test(levels) && !UNDERGRAD.test(`${title} ${levels}`));
  if ((lead.type === "scholarship" || lead.type === "program") && laterOnly)
    return result("Master's / PhD level (you said ignore)");

  // Costs that come later (not application fees, which are rejected by the scam filter).
  const later = [...new Set([...all.matchAll(LATER_COSTS)].map((m) => m[0].toUpperCase().startsWith("IELTS") || /toefl|duolingo/i.test(m[0]) ? "English test" : m[0].toLowerCase()))];
  if (later.length && lead.type !== "remote_work") notes.push(`⚠️ Possible later cost (not an application fee): ${later.join(", ")}.`);

  if (lead.type === "scholarship") {
    const f = x.funding.value;
    if (f === "partial" || f === "none") return result("not fully funded");
    if (f !== "full") {
      if (FULLY_FUNDED_CLAIM.test(text)) notes.push("Listed as fully funded, but the official page doesn't spell out tuition + living costs — confirm before applying.");
      else return result("funding not stated as full");
    }
    if (BUSINESS.test(title)) return result("business / management programme");

    // Abroad, in a country on your list.
    const dest = destination(title, `${x.provider} ${lead.provider ?? ""}`, x.officialUrl || lead.url, pageText);
    if (dest.ok === false) return result(`study destination not on your country list (${dest.country})`);
    if (dest.ok) {
      notes.push(`Destination: ${dest.country}.`);
      boost += 5;
    } else notes.push("Study country isn't stated — confirm it's one on your list.");

    // Engineering: electrical/computer first, any engineering accepted.
    const fields = x.fields.value.join(" ");
    const fieldText = `${title} ${fields}`;
    if (fields && !ALL_FIELDS.test(fields) && !EE_CE.test(fields) && !OTHER_ENGINEERING.test(fields)) return result(`not an engineering field (${fields})`);
    if (/\b(electr\w*|computer|comput\w*|software|telecom\w*|embedded|mechatronic\w*)\b/i.test(fieldText)) boost += 12;
    else if (OTHER_ENGINEERING.test(fieldText) || EE_CE.test(fieldText)) boost += 6;
    else if (!fields) notes.push("Field of study isn't stated — confirm engineering is covered.");

    if (/\b(travel|air ?(fare|ticket)|flights?|visa|insurance)\b/i.test(x.fundingDetails.value ?? "")) boost += 3;
    return result(null);
  }

  if (lead.type === "remote_work" || (lead.type === "internship" && PAID.test(all) && !GROWTH.test(title))) {
    if (SENIOR.test(title)) return result("senior role");
    const where = /,\s*([A-Z][a-zA-Z ]+)\s*$/.exec(title)?.[1] ?? "";
    if (where && !/kenya|nairobi|africa|remote|worldwide|global|anywhere|emea/i.test(where) && COUNTRY.test(where)) return result(`based in ${where}`);
    if (NON_ENGLISH_TITLE.test(title)) return result("posting not in English (local-language role)");
    const loc = lead.location ?? "";
    if (loc && COUNTRY.test(loc) && !/kenya|africa|worldwide|anywhere|global|emea|remote|unspecified/i.test(loc)) return result(`limited to ${loc}`);
    if (LICENSED.test(title)) return result("needs a professional licence");
    if (/\b(adjunct|lecturer|professor|faculty|instructor|tutor - (multiple|graduate))\b/i.test(title)) return result("teaching role that needs a degree");
    const yrs = yearsRequired(all);
    if (yrs !== null && yrs >= 3) return result(`asks for ${yrs}+ years of experience`);
    if (yrs !== null && yrs > 0) notes.push(`Asks for ${yrs} year(s) of experience — your projects and Moringa training may count; check.`);
    if (/\b(junior|entry[- ]level|graduate|intern|trainee|associate)\b/i.test(title)) boost += 6;
    if (/\b(kenya|nairobi)\b/i.test(`${loc} ${title}`) || /\bhybrid\b/i.test(`${title} ${loc}`)) {
      boost += 5;
      notes.push("Kenya-based / hybrid.");
    }
    const tags = `${title} ${lead.summary ?? ""} ${(lead.tags ?? []).join(" ")} ${pageText.slice(0, 8000)}`;
    if (PART_TIME.test(tags)) {
      boost += 8;
      notes.push("Part-time / flexible — fits your ~2 hours a day.");
    } else if (FULL_TIME.test(tags) && lead.type === "remote_work") {
      return result("full-time job (you said no full-time jobs)");
    }
    return result(null);
  }

  // Programmes, fellowships, competitions, internships, skills: travel or growth.
  if (/\b(senior|mid-career|executive|postdoc\w*)\b/i.test(title)) return result("for senior / mid-career people");
  const travel = TRAVEL.test(all) && /(funded|covered|paid|provided|sponsored|reimburs|free of charge|at no cost)/i.test(all) && !SELF_FUNDED_TRAVEL.test(all);
  const growth = GROWTH.test(`${title} ${lead.summary ?? ""}`) || lead.type === "internship";
  if (lead.type === "skills" && !PAID.test(all)) return result("training without pay/stipend");
  if (!travel && !growth) return result("doesn't fund travel or build skills/career");
  if (travel) {
    notes.push("Funds travel.");
    boost += 6;
    const dest = destination(title, `${x.provider} ${lead.provider ?? ""}`, x.officialUrl || lead.url, pageText);
    if (dest.ok) {
      notes.push(`Destination: ${dest.country}.`);
      boost += 3;
    }
  }
  if (lead.type === "internship" && /\b(kenya|nairobi)\b/i.test(`${lead.location ?? ""} ${title}`)) boost += 4;
  if (lead.type === "internship" && !PAID.test(all.replace(new RegExp(UNPAID.source, "gi"), ""))) {
    if (UNPAID.test(all)) notes.push("💸 Unpaid (the page says so). Check who pays for travel, visa and living costs.");
    else notes.push("💸 No pay or stipend is stated, so it's probably unpaid.");
  }
  if (/\b(prize|award|cash|\$\s?\d)/i.test(text)) boost += 2;
  return result(null);
}
