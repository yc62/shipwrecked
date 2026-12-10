<!--
  FARM ISLAND (Vue 3): the food supply.

  Job on the island: Gather food by hand, and show whether the camp will
  starve (food left, days of food, daily food balance).

  Hydration: `client:visible` (set in index.astro). On a phone the Farm sits
  below the Forest, so its JavaScript only downloads and runs once you scroll
  to it. Until then it's plain server HTML. The game keeps running anyway,
  because the clock lives in src/lib/game.ts, not in an island.

  How it talks to the other islands:
    SENDS   doAction('gather') -> $game.food -> everyone eats; Forest's hearts recover
    READS   $workers.forager (set in the Forest), $foodPerDay (alive survivors)
    HEARS   crate / hunger / restart on the event bus

  Vue + nanostores: useStore($x) returns a read-only Vue ref that updates
  when the store changes. In <script> you read `.value`; the template unwraps it.
-->
<script setup lang="ts">
import { useStore } from '@nanostores/vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { ComputedRef, DeepReadonly, Ref, ShallowRef, UnwrapNestedRefs } from 'vue';
import type { GameConfig } from '../config';
import { onGameEvent } from '../lib/events';
import type { Unsubscribe } from '../lib/events';
import type { ClickAction, GameEvent, Job } from '../lib/types';
import {
  $clicksLeft,
  $daysOfFood,
  $food,
  $foodBalance,
  $foodPerDay,
  $isPlaying,
  $workers,
  configureGame,
  doAction,
} from '../stores/game';

/** The exact type @nanostores/vue's useStore returns for a store of T. */
type StoreRef<T> = DeepReadonly<UnwrapNestedRefs<ShallowRef<T>>>;

/** Build-time props from the .astro frontmatter (container -> island). */
interface FarmProps {
  config: GameConfig;
}
const props = defineProps<FarmProps>();

// Must run before the first useStore() (see configureGame for why).
configureGame(props.config);

// --- shared store state (subscriptions) ---
const food: StoreRef<number> = useStore($food);
const daysOfFood: StoreRef<number> = useStore($daysOfFood);
const foodPerDay: StoreRef<number> = useStore($foodPerDay);
const foodBalance: StoreRef<number> = useStore($foodBalance);
const workers: StoreRef<Record<Job, number>> = useStore($workers);
const clicksLeft: StoreRef<Record<ClickAction, number>> = useStore($clicksLeft);
const isPlaying: StoreRef<boolean> = useStore($isPlaying);

// --- hydration gate ------------------------------------------------------
// BUG FIXED: Farm hydrates late (client:visible). By then the game may be on
// day 12 while the server HTML still shows day 1. Vue fixes mismatched TEXT,
// but not classes or attributes ("check-only" in production), so the Gather
// button could stay `disabled` forever. The fix: render the same neutral
// placeholder on the server AND during hydration, then switch to live store
// values once mounted. `hydrated` is false in both of those renders.
const hydrated: Ref<boolean> = ref(false);

type Mood = 'good' | 'warn' | 'danger' | 'neutral';

/** Everything the template shows, in one object, so there's one gate. */
interface FarmView {
  food: string;
  mood: Mood;
  meterPct: number;
  daysLabel: string;
  balanceText: string;
  balanceClass: string;
  foragers: string;
  eaten: string;
  canGather: boolean;
  gatherHint: string;
  /** Empty string = no warning. */
  forageWarning: string;
}

const PLACEHOLDER: FarmView = {
  food: '…',
  mood: 'neutral',
  meterPct: 0,
  daysLabel: '…',
  balanceText: '…',
  balanceClass: '',
  foragers: '…',
  eaten: '…',
  canGather: false,
  gatherHint: 'Loading the farm…',
  forageWarning: '',
};

// Vue computed: re-evaluated only when a ref it reads changes.
const view: ComputedRef<FarmView> = computed((): FarmView => {
  if (!hydrated.value) return PLACEHOLDER;
  const days: number = daysOfFood.value;
  const gatherLeft: number = clicksLeft.value.gather;
  return {
    food: String(food.value),
    mood: days < 1 ? 'danger' : days < 3 ? 'warn' : 'good',
    meterPct: Math.min(100, (days / 5) * 100), // the meter is "full" at 5 days
    daysLabel: Number.isFinite(days) ? `${days} day(s)` : '∞',
    balanceText: `${foodBalance.value >= 0 ? '+' : ''}${foodBalance.value}`,
    balanceClass: foodBalance.value >= 0 ? 'good' : 'danger',
    foragers: String(workers.value.forager),
    eaten: String(foodPerDay.value),
    canGather: isPlaying.value && gatherLeft > 0,
    forageWarning:
      workers.value.forager === 0 && foodBalance.value < 0
        ? 'Nobody is foraging! Give someone the 🍌 Food job in the Forest.'
        : '',
    gatherHint: !isPlaying.value
      ? 'Press Play to start working'
      : gatherLeft > 0
        ? `${gatherLeft} basket(s) left today`
        : 'Baskets are full. More tomorrow.',
  };
});

// --- local component state (only this island cares) ---
const crateBounce: Ref<boolean> = ref(false);
const hungerAlarm: Ref<boolean> = ref(false);
const floats: Ref<number[]> = ref([]);
// Plain counter for unique v-for keys (Date.now() collides on fast clicks).
let nextFloatId: number = 0;

const timers: number[] = [];
const later = (fn: () => void, ms: number): void => {
  timers.push(window.setTimeout(fn, ms));
};

const gather = (): void => {
  doAction('gather');
  nextFloatId += 1;
  const id: number = nextFloatId;
  floats.value = [...floats.value, id];
  later((): void => {
    floats.value = floats.value.filter((f: number): boolean => f !== id);
  }, 700);
};

// Event bus subscription: subscribe after mount, unsubscribe on unmount.
// (onMounted never runs on the server, so no listeners leak during the build.)
let off: Unsubscribe | null = null;
onMounted((): void => {
  hydrated.value = true; // from now on, show live store values
  off = onGameEvent(['crate', 'hunger', 'restart'], (event: GameEvent): void => {
    if (event.type === 'crate') {
      crateBounce.value = true;
      later((): void => {
        crateBounce.value = false;
      }, 900);
    } else if (event.type === 'hunger') {
      hungerAlarm.value = true;
      later((): void => {
        hungerAlarm.value = false;
      }, 1200);
    } else {
      crateBounce.value = false;
      hungerAlarm.value = false;
    }
  });
});
onUnmounted((): void => {
  off?.();
  timers.forEach((timer: number): void => window.clearTimeout(timer));
});
</script>

<template>
  <!--
    The template reads only from `view` (see the hydration gate above) and
    keeps the SAME structure in every state: v-show instead of v-if.
  -->
  <section class="island-card farm" :class="{ glow: crateBounce }" aria-labelledby="farm-title">
    <h2 id="farm-title">🌴 Coconut Farm <span class="framework-tag">Vue</span></h2>
    <p class="subtitle">Keep bellies full. Hungry survivors get weak, then die.</p>

    <div class="food-big" :class="[view.mood, { pop: crateBounce, shake: hungerAlarm }]">
      <span class="food-icon" aria-hidden="true">🍌</span>
      <span class="food-count">{{ view.food }}</span>
      <span class="food-unit">food</span>
    </div>

    <div class="meter" :class="view.mood" role="meter" aria-label="Days of food left"
      :aria-valuenow="Math.round(view.meterPct)" aria-valuemin="0" aria-valuemax="100">
      <div class="meter-fill" :style="{ width: `${view.meterPct}%` }"></div>
    </div>

    <div class="stat-row">
      <span class="stat" :class="view.mood">⏳ {{ view.daysLabel }} <small>of food left</small></span>
      <span class="stat" :class="view.balanceClass">
        {{ view.balanceText }} <small>/ day from jobs</small>
      </span>
    </div>

    <p class="ledger">
      🍌 {{ view.foragers }} forager(s) × {{ props.config.foragerFood }}
      − 🍽️ {{ view.eaten }} eaten
    </p>

    <p class="warning" v-show="view.forageWarning !== ''">{{ view.forageWarning }}</p>
    <p class="alarm" v-show="hungerAlarm" role="status">😩 Someone went to bed hungry!</p>

    <div class="action-wrap">
      <button type="button" class="action-btn btn-coconut" :disabled="!view.canGather" @click="gather">
        🧺 Gather food (+{{ props.config.gatherFood }})
      </button>
      <span v-for="id in floats" :key="id" class="float-text" aria-hidden="true">
        +{{ props.config.gatherFood }} 🍌
      </span>
      <p class="clicks-left">{{ view.gatherHint }}</p>
    </div>
  </section>
</template>

<style scoped>
/* `scoped` adds a unique data attribute so these rules only hit this island. */
.food-big {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.6rem;
  border-radius: 14px;
  background: #fff8e6;
  border: 3px solid var(--jungle-light);
  font-family: var(--font-display);
}
.food-big.warn { border-color: var(--sun); }
.food-big.danger { border-color: var(--coral); background: #ffe3dc; }
.food-icon { font-size: 1.8rem; }
.food-count { font-size: 2.6rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.food-unit { color: var(--ink-soft); font-weight: 600; }

.meter {
  height: 14px;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.1);
  overflow: hidden;
}
.meter-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--jungle-light);
  transition: width 400ms ease, background-color 400ms ease;
}
.meter.warn .meter-fill { background: var(--sun); }
.meter.danger .meter-fill { background: var(--coral); }

.ledger { margin: 0; font-size: 0.85rem; color: var(--ink-soft); }
.alarm { margin: 0; font-weight: 700; color: #8f2414; }
.warning {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: 12px;
  background: #fff1cf;
  border: 2px dashed var(--sun);
  font-weight: 700;
  font-size: 0.85rem;
}

.action-wrap { position: relative; display: flex; flex-direction: column; gap: 0.35rem; margin-top: auto; }
.float-text {
  position: absolute; left: 50%; top: 0; pointer-events: none;
  font-weight: 800; color: #c0702f; animation: float-up 700ms ease-out forwards;
}
.farm.glow { --glow-color: var(--sun); }
</style>
