import { ref, computed, watch, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { store } from "../store.js";
import { listFixtures } from "../api/fixtures.js";
import { listDaySquads } from "../api/daySquads.js";
import { useLoader } from "../lib/useLoader.js";

// Local date as YYYY-MM-DD (toISOString is UTC, which is a day out just after
// midnight in British Summer Time).
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shortDate(iso) {
  if (!iso) return "";
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
function longDate(iso) {
  if (!iso) return "";
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// Match-day landing page: today's fixture(s), or the next matchday if nothing's
// on today, with one tap into Live scoring. The ‹ › arrows step through the
// season's other matchdays (e.g. back to last week to fix a stat or re-share
// a report). The chosen day is kept in ?d= so coming back from Live scoring
// or the team sheet lands on the same day.
export default {
  name: "TodayView",
  setup() {
    const route = useRoute();
    const router = useRouter();
    const fixtures = ref([]);
    const squads = ref({}); // fixture_id -> [{ id, name, goals, assists, potm }]
    const today = todayStr();

    const { error: loadError, loading, run: load } = useLoader(async () => {
      fixtures.value = await listFixtures({ seasonId: store.currentSeasonId });
    });

    const dates = computed(() => [...new Set(fixtures.value.map((f) => f.match_date))].sort());
    // Default = today or the next matchday; after the season's last game, the last one.
    const defaultDate = computed(() => dates.value.find((d) => d >= today) || dates.value[dates.value.length - 1] || null);
    const targetDate = computed(() => {
      const q = route.query.d;
      return q && dates.value.includes(q) ? q : defaultDate.value;
    });
    const index = computed(() => dates.value.indexOf(targetDate.value));
    const prevDate = computed(() => (index.value > 0 ? dates.value[index.value - 1] : null));
    const nextDate = computed(() => (index.value >= 0 && index.value < dates.value.length - 1 ? dates.value[index.value + 1] : null));
    const isDefault = computed(() => targetDate.value === defaultDate.value);
    const shown = computed(() => fixtures.value.filter((f) => f.match_date === targetDate.value));

    const heading = computed(() => {
      const plural = shown.value.length > 1 ? "es" : "";
      const d = targetDate.value;
      if (!d) return "Next match";
      if (d === today) return `Today's match${plural}`;
      if (d > today) return isDefault.value ? `Next match${plural}` : `Upcoming match${plural}`;
      return dates.value.filter((x) => x < today).pop() === d ? `Last match${plural}` : `Past match${plural}`;
    });

    function goTo(date) {
      const query = { ...route.query };
      if (!date || date === defaultDate.value) delete query.d;
      else query.d = date;
      router.replace({ query });
    }

    // Squads (plus scorers / assists / POTM) for whichever day is showing.
    // Nice-to-have, so a failure here shouldn't hide the fixtures themselves.
    async function loadSquads() {
      try {
        squads.value = await listDaySquads(shown.value.map((f) => f.id));
      } catch (e) {
        console.error("listDaySquads failed:", e);
        squads.value = {};
      }
    }
    watch(() => shown.value.map((f) => f.id).join(","), loadSquads);

    function squadFor(f) {
      return squads.value[f.id] || [];
    }
    // Players picked for more than one of the day's games - same faint 🔁 as the day sheet.
    const doubled = computed(() => {
      const count = {};
      for (const list of Object.values(squads.value)) for (const p of list) count[p.id] = (count[p.id] || 0) + 1;
      return new Set(Object.keys(count).filter((id) => count[id] > 1));
    });
    function isDoubled(pid) {
      return doubled.value.has(pid);
    }

    // Compact "who did what" for one fixture, same wording as the shared
    // match report: "Arlo H x2, og/unknown".
    function withCount(name, n) {
      return name + (n > 1 ? ` x${n}` : "");
    }
    function summaryFor(f) {
      const rows = squadFor(f);
      const scorers = rows.filter((p) => p.goals > 0).map((p) => withCount(p.name, p.goals));
      const logged = rows.reduce((sum, p) => sum + p.goals, 0);
      const unaccounted = (f.our_score ?? 0) - logged;
      if (unaccounted > 0) scorers.push(withCount("og/unknown", unaccounted));
      const assists = rows.filter((p) => p.assists > 0).map((p) => withCount(p.name, p.assists));
      const potm = rows.find((p) => p.potm);
      return { scorers, assists, potm: potm ? potm.name : null };
    }

    watch(() => store.currentSeasonId, load);
    onMounted(load);
    return {
      loading, loadError, load, targetDate, shown, summaryFor, heading, squadFor, isDoubled, doubled,
      prevDate, nextDate, isDefault, goTo, shortDate, longDate,
    };
  },
  template: `
    <main class="container">
      <nav class="today-nav" aria-label="Matchdays">
        <button type="button" class="outline secondary" :disabled="!prevDate" @click="goTo(prevDate)" :aria-label="'Previous matchday ' + shortDate(prevDate)">
          &lsaquo;<span class="today-nav-date">{{ prevDate ? ' ' + shortDate(prevDate) : '' }}</span>
        </button>
        <div class="today-nav-title">
          <h2>{{ heading }}</h2>
          <small v-if="targetDate">{{ longDate(targetDate) }}</small>
        </div>
        <button type="button" class="outline secondary" :disabled="!nextDate" @click="goTo(nextDate)" :aria-label="'Next matchday ' + shortDate(nextDate)">
          <span class="today-nav-date">{{ nextDate ? shortDate(nextDate) + ' ' : '' }}</span>&rsaquo;
        </button>
      </nav>
      <p v-if="targetDate" class="today-back">
        <router-link :to="'/team-sheet-day/' + targetDate">Day sheet</router-link>
        <template v-if="!isDefault"> &middot; <a href="#" @click.prevent="goTo(null)">Back to next match</a></template>
      </p>
      <p v-if="loadError" class="tag warn">{{ loadError }} <a href="#" @click.prevent="load">Retry</a></p>

      <article v-for="f in shown" :key="f.id" :class="{ pitch: f.status === 'played' }">
        <header>
          <strong>{{ f.team_name || 'Team' }}</strong> vs {{ f.opponent }}
          <span class="tag">{{ f.home_away === 'home' ? 'Home' : 'Away' }}</span>
          <span class="tag">{{ f.status }}</span>
        </header>
        <p v-if="f.status === 'played'" class="scoreline">{{ f.our_score ?? 0 }}<span class="vs">&ndash;</span>{{ f.their_score ?? 0 }}</p>
        <div v-if="f.status === 'played'" class="today-highlights">
          <div v-if="summaryFor(f).scorers.length">&#9917; {{ summaryFor(f).scorers.join(', ') }}</div>
          <div v-if="summaryFor(f).assists.length">&#127939; {{ summaryFor(f).assists.join(', ') }}</div>
          <div v-if="summaryFor(f).potm">&#11088; {{ summaryFor(f).potm }}</div>
        </div>
        <details v-if="squadFor(f).length" class="today-squad" :open="f.status !== 'played'">
          <summary>Team ({{ squadFor(f).length }})</summary>
          <ul class="player-list">
            <li v-for="p in squadFor(f)" :key="p.id">{{ p.name }}<span v-if="isDoubled(p.id)" class="also-playing" title="Also playing in another game">&#128257;</span></li>
          </ul>
        </details>
        <p v-else-if="f.status !== 'played'" class="today-squad-empty">No team picked yet.</p>
        <p style="font-size:0.9rem; opacity:0.8;">
          <span v-if="f.kickoff">{{ f.kickoff }} &middot; </span>{{ f.venue }}
        </p>
        <p v-if="(f.coaches || []).length" style="font-size:0.85rem; opacity:0.75;">Coaches: {{ f.coaches.join(', ') }}</p>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.5rem;">
          <router-link :to="'/live/' + f.id"><button style="width:auto;">Live scoring</button></router-link>
          <router-link :to="'/matchday/' + f.match_date"><button class="outline" style="width:auto;">Pick team</button></router-link>
          <router-link :to="'/team-sheet/' + f.id"><button class="outline" style="width:auto;">Team sheet</button></router-link>
        </div>
      </article>

      <p v-if="doubled.size" class="today-key">&#128257; = playing in more than one game</p>
      <p v-if="!loading && !shown.length">No fixtures scheduled this season.</p>
      <p v-if="loading" aria-busy="true">Loading...</p>
    </main>
  `,
};
