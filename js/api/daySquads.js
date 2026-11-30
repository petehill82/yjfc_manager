import { supabase } from "../supabase.js";
import { playerDisplayName } from "../lib/format.js";
import { POSITIONS } from "../lib/positions.js";

// Earliest (most senior) preferred position in POSITIONS order; none set sorts last.
function positionRank(positions) {
  let best = POSITIONS.length;
  for (const pos of positions || []) {
    const idx = POSITIONS.indexOf(pos);
    if (idx !== -1 && idx < best) best = idx;
  }
  return best;
}

// Selected squads for a handful of fixtures in one query, each player with
// their goals / assists / POTM. Returns fixture_id -> players sorted by
// position then name (same order as the day team sheet).
export async function listDaySquads(fixtureIds) {
  if (!fixtureIds.length) return {};
  const { data, error } = await supabase
    .from("appearances")
    .select("fixture_id, player_id, goals, assists, potm, players(first_name, last_name, display_name, preferred_positions)")
    .in("fixture_id", fixtureIds)
    .eq("selected", true);
  if (error) throw error;

  const byFixture = {};
  for (const a of data) {
    (byFixture[a.fixture_id] ||= []).push({
      id: a.player_id,
      name: playerDisplayName(a.players),
      positions: a.players?.preferred_positions || [],
      goals: a.goals || 0,
      assists: a.assists || 0,
      potm: !!a.potm,
    });
  }
  for (const list of Object.values(byFixture)) {
    list.sort((a, b) => positionRank(a.positions) - positionRank(b.positions) || a.name.localeCompare(b.name));
  }
  return byFixture;
}
