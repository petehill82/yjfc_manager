import { supabase } from "../supabase.js";

// Scorers / assists / POTM for a handful of fixtures in one query - only the
// appearance rows that actually have something to show.
export async function listMatchHighlights(fixtureIds) {
  if (!fixtureIds.length) return [];
  const { data, error } = await supabase
    .from("appearances")
    .select("fixture_id, player_id, goals, assists, potm, players(first_name, last_name, display_name)")
    .in("fixture_id", fixtureIds)
    .or("goals.gt.0,assists.gt.0,potm.eq.true");
  if (error) throw error;
  return data;
}
