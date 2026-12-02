import { supabase } from "../supabase.js";
import { formatTime } from "../lib/format.js";

// Played fixtures with score and Player of the Match, newest first.
export async function listResults(seasonId) {
  let q = supabase
    .from("v_fixture_results")
    .select("*")
    .eq("status", "played")
    .order("match_date", { ascending: false })
    .order("home_away", { ascending: true })
    .order("opponent", { ascending: true })
    .order("kickoff", { ascending: false });
  if (seasonId) q = q.eq("season_id", seasonId);
  const { data, error } = await q;
  if (error) throw error;

  // Squad strength (stronger / development / mixed) lives on the fixtures
  // table, not the results view, so fetch it alongside and merge by id. It's
  // a coach-only note - this page is never shared or printed.
  let sq = supabase.from("fixtures").select("id, team_strength");
  if (seasonId) sq = sq.eq("season_id", seasonId);
  const { data: strengths, error: strengthError } = await sq;
  if (strengthError) throw strengthError;
  const strengthById = Object.fromEntries(strengths.map((f) => [f.id, f.team_strength]));

  return data.map((r) => ({ ...r, kickoff: formatTime(r.kickoff), team_strength: strengthById[r.fixture_id] || null }));
}
