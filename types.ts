export type Mode = "solo" | "duo";
export type Action = "guess" | "give-up" | "ready" | "next";
export interface Match {
  id: string;
  day: number;
  mode: Mode;
  revision: number;
  phase: "handoff" | "guess" | "reveal" | "done";
  round: number;
  total: number;
  misses: number;
  scores: number[];
  tier: "easy" | "tricky" | "zoomer";
  maxScore: number;
  reveal?: string;
  image?: string;
  answer?: string;
  points?: number;
}
export interface Today {
  day: number;
  now: number;
  reset: number;
  match?: Match;
  previous?: Match;
  photos: { id: string; url: string }[];
}
