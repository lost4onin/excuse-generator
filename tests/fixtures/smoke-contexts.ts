import type { Audience, ExcuseContext, Mode, TrafficLevel, WeatherSummary } from "@/lib/domain";

// Twenty situations for `npm run smoke:llm`: every audience, late and absent,
// with and without weather, traffic and a live event.

const dry = (temperatureC: number, description: string, code: number): WeatherSummary => ({
  quality: "live",
  temperatureC,
  precipitationProbability: 5,
  code,
  description,
  isRaining: false,
});
const wet = (temperatureC: number): WeatherSummary => ({
  quality: "live",
  temperatureC,
  precipitationProbability: 90,
  code: 63,
  description: "rain",
  isRaining: true,
});
const traffic = (level: TrafficLevel, rushHour: boolean, reason: string) => ({
  quality: "estimated" as const,
  level,
  rushHour,
  reason,
});

function at(
  time: string,
  weekday: number,
  reason: string,
  audience: Audience,
  mode: Mode,
  extra: Partial<ExcuseContext> = {},
): ExcuseContext {
  return {
    reason,
    mode,
    ...(mode === "late" ? { minutesLate: 15 } : {}),
    time,
    localHour: Number(time.slice(11, 13)),
    weekday,
    audience,
    ...extra,
  };
}

const rushRain = { weather: wet(11), traffic: traffic("heavy", true, "morning rush hour") };
const calm = { weather: dry(8, "overcast", 3), traffic: traffic("light", false, "quiet roads") };
const derby = {
  events: {
    quality: "live" as const,
    events: [{ name: "Derby Night", venue: "the main stadium", startsAt: "2026-11-27T19:00" }],
  },
};

export const SMOKE_CONTEXTS: Record<string, ExcuseContext> = {
  "boss, late, rain and rush hour": at("2026-11-25T08:30", 3, "standup meeting", "boss", "late", {
    place: { city: "Tunis" },
    ...rushRain,
  }),
  "boss, late, calm afternoon": at("2026-11-25T15:00", 3, "client call", "boss", "late", {
    place: { city: "Tunis" },
    ...calm,
  }),
  "boss, absent, bare": at("2026-11-26T09:00", 4, "team offsite", "boss", "absent"),
  "boss, absent, rain": at("2026-11-26T09:00", 4, "quarterly review", "boss", "absent", {
    weather: wet(9),
  }),
  "teacher, late, rush hour": at("2026-11-25T08:00", 3, "physics lecture", "teacher", "late", {
    place: { city: "Sfax" },
    ...rushRain,
  }),
  "teacher, late, calm": at("2026-11-25T14:00", 3, "lab session", "teacher", "late", calm),
  "teacher, absent, bare": at("2026-11-27T10:00", 5, "history exam review", "teacher", "absent"),
  "teacher, absent, dry": at("2026-11-27T10:00", 5, "group project meeting", "teacher", "absent", {
    weather: dry(18, "clear sky", 0),
  }),
  "friend, late, evening traffic": at(
    "2026-11-28T19:30",
    6,
    "drinks at the bar",
    "friend",
    "late",
    {
      weather: dry(14, "mainly clear", 1),
      traffic: traffic("moderate", false, "Saturday evening"),
    },
  ),
  "friend hosting, absent": at("2026-11-28T20:00", 6, "Sam's birthday dinner", "friend", "absent", {
    weather: dry(14, "mainly clear", 1),
  }),
  "friend, late, live event": at("2026-11-27T19:30", 5, "movie night", "friend", "late", {
    place: { city: "Tunis" },
    traffic: traffic("heavy", false, "match crowds"),
    ...derby,
  }),
  "friend, absent, rain": at("2026-11-29T16:00", 0, "football in the park", "friend", "absent", {
    weather: wet(12),
  }),
  "date, late, live event": at("2026-11-27T19:30", 5, "dinner at 8", "date", "late", {
    place: { city: "Tunis" },
    weather: dry(14, "mainly clear", 1),
    traffic: traffic("moderate", false, "evening"),
    ...derby,
  }),
  "date, late, rain": at("2026-11-26T20:00", 4, "first date coffee", "date", "late", {
    weather: wet(10),
  }),
  "date, absent, bare": at("2026-11-29T18:00", 0, "museum visit", "date", "absent"),
  "date, late, calm": at("2026-11-25T13:00", 3, "lunch", "date", "late", calm),
  "family, absent, bare": at(
    "2026-11-29T13:00",
    0,
    "Sunday lunch at grandma's",
    "family",
    "absent",
  ),
  "family, late, rain": at("2026-11-29T13:00", 0, "mum's lunch", "family", "late", {
    weather: wet(13),
    traffic: traffic("moderate", false, "Sunday traffic"),
  }),
  "family, late, calm": at(
    "2026-11-28T18:00",
    6,
    "cousin's engagement party",
    "family",
    "late",
    calm,
  ),
  "family, absent, dry": at("2026-11-28T11:00", 6, "helping dad move house", "family", "absent", {
    weather: dry(22, "clear sky", 0),
  }),
};
