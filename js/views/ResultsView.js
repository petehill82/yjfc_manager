import { ref, computed, watch, onMounted } from "vue";
import { store, currentSeason } from "../store.js";
import { listResults } from "../api/results.js";
import { listAppearancesForFixture } from "../api/appearances.js";
import { playerDisplayName } from "../lib/format.js";
import { useLoader } from "../lib/useLoader.js";
import { strengthLabel } from "../lib/teamStrength.js";

// "28 Nov" - compact enough for a phone-width table (the season is already
// chosen above, so the year isn't needed).
function shortDate(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function outcome(r) {
  const us = r.our_score ?? 0;
  const them = r.their_score ?? 0;
  if (us > them) return "W";
  if (us < them) return "L";
  return "D";
}

export default {
  name: "ResultsView",
  setup() {
    const results = ref([]);

    const { error: loadError, run: load } = useLoader(async () => {
      const seasonId = store.currentSeasonId;
      if (!seasonId) return;
      results.value = await listResults(seasonId);
    });

    watch(() => store.currentSeasonId, load);
    onMounted(load);

    // Search by opposition, e.g. to see how we got on against a club last
    // time when planning the next team.
    const search = ref("");
    const filtering = computed(() => !!search.value.trim());
    const filteredResults = computed(() => {
      const q = search.value.trim().toLowerCase();
      return q ? results.value.filter((r) => (r.opponent || "").toLowerCase().includes(q)) : results.value;
    });

    // Click a column heading to sort by it; click again to flip direction.
    // Newest first by default. A new column starts in its most useful
    // direction (best result / newest first, A-Z for text).
    const sortKey = ref("date");
    const sortDir = ref(-1);
    const FIRST_DIR = { date: -1, score: -1, result: -1, squad: -1 };
    function sortBy(key) {
      if (sortKey.value === key) sortDir.value = -sortDir.value;
      else { sortKey.value = key; sortDir.value = FIRST_DIR[key] ?? 1; }
    }
    function sortIndicator(key) {
      return sortKey.value === key ? (sortDir.value === 1 ? "▲" : "▼") : "";
    }
    function ariaSort(key) {
      return sortKey.value === key ? (sortDir.value === 1 ? "ascending" : "descending") : "none";
    }
    const SQUAD_RANK = { stronger: 3, mixed: 2, development: 1 };
    const OUTCOME_RANK = { W: 3, D: 2, L: 1 };
    // null = "nothing to sort on" (no POTM / no strength): those rows always
    // go to the bottom whichever way the column is sorted.
    function sortValue(r, key) {
      switch (key) {
        case "date": return r.match_date + (r.kickoff || "");
        case "opponent": return (r.opponent || "").toLowerCase();
        case "squad": return SQUAD_RANK[r.team_strength] ?? null;
        case "score": return (r.our_score ?? 0) - (r.their_score ?? 0) + (r.our_score ?? 0) / 1000;
        case "potm": return r.potm_player_id
          ? playerDisplayName({ first_name: r.potm_first_name, last_name: r.potm_last_name, display_name: r.potm_display_name }).toLowerCase()
          : null;
        case "result": return OUTCOME_RANK[outcome(r)];
      }
      return null;
    }
    const shownResults = computed(() => {
      const key = sortKey.value;
      const dir = sortDir.value;
      return [...filteredResults.value].sort((a, b) => {
        const av = sortValue(a, key);
        const bv = sortValue(b, key);
        if (av === null && bv !== null) return 1;
        if (bv === null && av !== null) return -1;
        if (av !== bv && av !== null) return av < bv ? -dir : dir;
        // Ties: newest first, then opponent A-Z, so the order is stable and sensible.
        return sortValue(b, "date").localeCompare(sortValue(a, "date")) || sortValue(a, "opponent").localeCompare(sortValue(b, "opponent"));
      });
    });
    function clearFilters() {
      search.value = "";
    }
    // One-line recap of whatever is currently showing: "3 games: W1 D1 L1 - goals 5-4".
    const summary = computed(() => {
      const rows = shownResults.value;
      const w = rows.filter((r) => outcome(r) === "W").length;
      const l = rows.filter((r) => outcome(r) === "L").length;
      const gf = rows.reduce((n, r) => n + (r.our_score ?? 0), 0);
      const ga = rows.reduce((n, r) => n + (r.their_score ?? 0), 0);
      return `${rows.length} game${rows.length === 1 ? "" : "s"}: W${w} D${rows.length - w - l} L${l} · goals ${gf}–${ga}`;
    });

    // Tap a result card to expand its scorers/assists inline, fetched lazily
    // (only the appearances for that one fixture) and cached so re-tapping
    // an already-viewed match doesn't re-fetch.
    const expandedId = ref(null);
    const detailsByFixture = ref({});
    const detailsLoading = ref(null);
    const detailsError = ref("");

    async function toggleDetails(fixtureId) {
      if (expandedId.value === fixtureId) { expandedId.value = null; return; }
      expandedId.value = fixtureId;
      if (detailsByFixture.value[fixtureId]) return;
      detailsLoading.value = fixtureId;
      detailsError.value = "";
      try {
        const apps = await listAppearancesForFixture(fixtureId);
        detailsByFixture.value[fixtureId] = apps.filter((a) => a.selected);
      } catch (e) {
        detailsError.value = "Couldn't load match details.";
      } finally {
        detailsLoading.value = null;
      }
    }

    function scorersFor(fixtureId) {
      return (detailsByFixture.value[fixtureId] || [])
        .filter((a) => a.goals > 0)
        .map((a) => playerDisplayName(a.players) + (a.goals > 1 ? ` x${a.goals}` : ""));
    }
    function assistsFor(fixtureId) {
      return (detailsByFixture.value[fixtureId] || [])
        .filter((a) => a.assists > 0)
        .map((a) => playerDisplayName(a.players) + (a.assists > 1 ? ` x${a.assists}` : ""));
    }

    return {
      results, shownResults, sortBy, sortIndicator, ariaSort, search, filtering, clearFilters, summary, strengthLabel, shortDate,
      store, currentSeason, outcome, playerDisplayName, loadError, load,
      expandedId, detailsLoading, detailsError, toggleDetails, scorersFor, assistsFor,
    };
  },
  template: `
    <main class="container">
      <h2>Results</h2>
      <p v-if="loadError" class="tag warn">{{ loadError }} <a href="#" @click.prevent="load">Retry</a></p>
      <label v-if="store.seasons.length > 1">Season
        <select v-model="store.currentSeasonId">
          <option v-for="s in store.seasons" :key="s.id" :value="s.id">{{ s.name }} - {{ s.squad_name }}</option>
        </select>
      </label>

      <div class="results-filter">
        <input v-model="search" type="search" placeholder="Search opposition..." aria-label="Search opposition" />
        <a v-if="filtering" href="#" @click.prevent="clearFilters">Clear</a>
      </div>
      <p v-if="filtering && shownResults.length" class="results-summary">{{ summary }}</p>

      <div style="overflow-x:auto; margin-top:0.5rem;">
        <table class="results-table">
          <thead>
            <tr>
              <th class="col-date sortable" :aria-sort="ariaSort('date')" @click="sortBy('date')">Date<i>{{ sortIndicator('date') }}</i></th>
              <th class="col-opponent sortable" :aria-sort="ariaSort('opponent')" @click="sortBy('opponent')">Opponent<i>{{ sortIndicator('opponent') }}</i></th>
              <th class="col-strength sortable" :aria-sort="ariaSort('squad')" @click="sortBy('squad')">Squad<i>{{ sortIndicator('squad') }}</i></th>
              <th class="col-score sortable" :aria-sort="ariaSort('score')" @click="sortBy('score')">Score<i>{{ sortIndicator('score') }}</i></th>
              <th class="col-potm sortable" :aria-sort="ariaSort('potm')" @click="sortBy('potm')">POTM<i>{{ sortIndicator('potm') }}</i></th>
              <th class="col-result sortable" :aria-sort="ariaSort('result')" @click="sortBy('result')">Result<i>{{ sortIndicator('result') }}</i></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="r in shownResults" :key="r.fixture_id">
              <tr class="results-row" :class="{ expanded: expandedId === r.fixture_id }" @click="toggleDetails(r.fixture_id)">
                <td class="col-date" :title="r.match_date">{{ shortDate(r.match_date) }}</td>
                <td class="col-opponent">
                  {{ r.home_away === 'home' ? '' : '@ ' }}{{ r.opponent }}
                  <small v-if="r.team_name">({{ r.team_name }})</small>
                </td>
                <td class="col-strength">
                  <span v-if="r.team_strength" :title="strengthLabel(r.team_strength)">
                    <span class="s-full">{{ strengthLabel(r.team_strength) }}</span><span class="s-short">{{ strengthLabel(r.team_strength).slice(0, 3) }}</span>
                  </span>
                  <span v-else>&ndash;</span>
                </td>
                <td class="col-score"><span class="scoreline compact">{{ r.our_score ?? 0 }}<span class="vs">&ndash;</span>{{ r.their_score ?? 0 }}</span></td>
                <td class="col-potm">
                  <router-link v-if="r.potm_player_id" :to="'/players/' + r.potm_player_id" @click.stop>
                    {{ playerDisplayName({ first_name: r.potm_first_name, last_name: r.potm_last_name, display_name: r.potm_display_name }) }}
                  </router-link>
                  <span v-else>&ndash;</span>
                </td>
                <td class="col-result">
                  <span v-if="outcome(r) === 'W'" class="tag ok">W</span>
                  <span v-else-if="outcome(r) === 'L'" class="tag warn">L</span>
                  <span v-else class="tag">D</span>
                </td>
              </tr>
              <tr v-if="expandedId === r.fixture_id" class="results-detail-row">
                <td colspan="6">
                  <p v-if="detailsLoading === r.fixture_id" aria-busy="true">Loading...</p>
                  <p v-else-if="detailsError" class="tag warn">{{ detailsError }}</p>
                  <template v-else>
                    <p v-if="scorersFor(r.fixture_id).length" style="margin:0.25rem 0; font-size:0.9rem;"><strong>&#9917; Scorers:</strong> {{ scorersFor(r.fixture_id).join(', ') }}</p>
                    <p v-if="assistsFor(r.fixture_id).length" style="margin:0.25rem 0; font-size:0.9rem;"><strong>&#127939; Assists:</strong> {{ assistsFor(r.fixture_id).join(', ') }}</p>
                    <p v-if="!scorersFor(r.fixture_id).length && !assistsFor(r.fixture_id).length" style="opacity:0.7; margin:0.25rem 0; font-size:0.9rem;">
                      No goals or assists recorded for this match.
                    </p>
                  </template>
                  <router-link :to="'/match-stats/' + r.fixture_id">
                    <button type="button" class="outline" style="width:auto; margin:0.5rem 0 0;">Edit score &amp; stats</button>
                  </router-link>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <p v-if="!results.length">No results recorded yet this season.</p>
      <p v-else-if="!shownResults.length">No results match that search. <a href="#" @click.prevent="clearFilters">Clear</a></p>
    </main>
  `,
};
