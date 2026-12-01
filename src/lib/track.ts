import type { Profile } from "./config.js";
import type { OppType } from "../types.js";

/**
 * Two application tracks (agreed 1 Dec 2026):
 *  "hs"      — undergraduate degree scholarships and most other applications: you apply as a
 *              KCSE graduate. Your current university is left out of the CV and letters, but
 *              any form question about university study is a stop point you answer truthfully.
 *  "student" — exchange, summer research, visiting-student and attachment programmes, which
 *              require current enrolment: your university enrolment is stated (never grades).
 */
export type Track = "hs" | "student";

const STUDENT_PROGRAMME =
  /\b(exchange|summer (research|school|program|programme|internship)|research (internship|program|programme|fellowship)|undergraduate research|visiting (student|research)|vsrp|industrial (attachment|training)|attachment|currently enrolled|enrolled (university|undergraduate) students|university students)\b/i;

export function trackFor(type: OppType, text: string): Track {
  if (type === "remote_work" || type === "skills") return "hs";
  return STUDENT_PROGRAMME.test(text) ? "student" : "hs";
}

/** The profile as used on a track: on "hs", the current university entry is removed. */
export function profileForTrack(p: Profile, track: Track): Profile {
  if (track === "student") return p;
  return { ...p, education: p.education.filter((e) => !e.current && !/^(undergraduate|bachelor|university)/i.test(e.level)) };
}

export const TRACK_LABEL: Record<Track, string> = {
  hs: "🎓 Applying as a KCSE graduate",
  student: "🏛 Student track (states your university enrolment, not grades)",
};
