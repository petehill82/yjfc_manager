import { strengthLabel } from "./teamStrength.js";

// Our home ground details for the "confirm match details" message to the
// opposition coach. Edit here if anything changes. Each line is kept short
// (about 30 characters) so it fits on one line in WhatsApp on a phone.
export const HOME_GROUND = {
  pitch: "🌱 Grass pitch",
  kit: "🟠 Orange kit",
  parking: "🅿️ Car park at the pitch",
  address: ["📍 Hangstones Park, Stowey Road", "Yatton, BS49 4HS"],
  mapUrl: "https://maps.google.com/?q=Hangstones+Park+BS49+4HS",
  website: "yattonjfc.co.uk",
};

// "7v7" -> "7-a-side"; anything else is shown as typed.
function formatLabel(format) {
  const m = /^\s*(\d+)\s*v\s*\1\s*$/i.exec(format || "");
  return m ? `${m[1]}-a-side` : (format || "").trim();
}

function shortDate(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

// Home fixtures on one day, grouped by opponent: [[opponent, fixtures sorted by kick-off]].
export function homeOpponents(fixtures) {
  const groups = new Map();
  for (const f of fixtures) {
    if (f.home_away !== "home" || !f.opponent) continue;
    if (!groups.has(f.opponent)) groups.set(f.opponent, []);
    groups.get(f.opponent).push(f);
  }
  for (const list of groups.values()) list.sort((a, b) => (a.kickoff || "99").localeCompare(b.kickoff || "99"));
  return [...groups.entries()];
}

// WhatsApp-ready text confirming the day's home games against one opponent:
//
//   📅 Sat 5 Dec · 7-a-side
//
//   Game 1: KO 09:00 Development
//   Game 2: KO 10:00 Stronger
//   ...
//
// Includes the squad strength (Development / Stronger / Mixed) - the one
// place that note is shared, because the opposition need it to match their
// teams. If every game has the same format it goes on the date line;
// otherwise it's added to each game's line.
export function oppositionMessage(games) {
  const formats = [...new Set(games.map((f) => formatLabel(f.format)))];
  const sharedFormat = formats.length === 1 ? formats[0] : "";
  const lines = [["📅 " + shortDate(games[0].match_date), sharedFormat].filter(Boolean).join(" · "), ""];
  games.forEach((f, i) => {
    const label = games.length > 1 ? `Game ${i + 1}:` : "Game:";
    const parts = [label, `KO ${f.kickoff || "TBC"}`, strengthLabel(f.team_strength), sharedFormat ? "" : formatLabel(f.format)];
    lines.push(parts.filter(Boolean).join(" "));
  });
  lines.push(
    "",
    HOME_GROUND.pitch,
    HOME_GROUND.kit,
    HOME_GROUND.parking,
    "",
    ...HOME_GROUND.address,
    HOME_GROUND.mapUrl,
    "",
    HOME_GROUND.website,
  );
  return lines.join("\n");
}

// Games in the message with no strength set - worth fixing before sending.
export function missingStrength(games) {
  return games.filter((f) => !f.team_strength).length;
}
