<!--
  FARM ISLAND (Vue 3): the food supply.

  Job on the island: Gather food by hand, and show whether there is enough
  food for tonight's meal.

  Hydration: `client:visible` (set in index.astro). On a phone the Farm sits
  below the Forest, so its JavaScript only downloads and runs once you scroll
  to it. Until then it's plain server HTML. The game keeps running anyway,
  because the clock lives in src/lib/game.ts, not in an island.

  How it talks to the other islands:
    SENDS   doAction('gather') -> $game.food -> nobody has to leave the Forest camp
    READS   $workers.forager (set in the Forest), $foodPerDay (survivors in camp)
    HEARS   crate / left / restart on the event bus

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
import type { GameEvent, Job } from '../lib/types';
import {
  $food,
  $handsBusy,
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
const props: Readonly<FarmProps> = defineProps<FarmProps>();

// Must run before the first useStore() (see configureGame for why).
configureGame(props.config);

// --- shared store state (subscriptions) ---
const food: StoreRef<number> = useStore($food);
const foodPerDay: StoreRef<number> = useStore($foodPerDay);
const workers: StoreRef<Record<Job, number>> = useStore($workers);
const isPlaying: StoreRef<boolean> = useStore($isPlaying);
// Shared refill: true for a moment after a click on ANY island's button.
const handsBusy: StoreRef<boolean> = useStore($handsBusy);

// --- hydration gate ------------------------------------------------------
// BUG FIXED: Farm hydrates late (client:visible). By then the game may be on
// day 12 while the server HTML still shows day 1. Vue fixes mismatched TEXT,
// but not classes or attributes ("check-only" in production), so the Gather
// button could stay `disabled` forever. The fix: render the same neutral
// placeholder on the server AND during hydration, then switch to live store
// values once mounted. `hydrated` is false in both of those renders.
const hydrated: Ref<boolean> = ref(false);

type Mood = 'good' | 'danger' | 'neutral';

/** Everything the template shows, in one object, so there's one gate. */
interface FarmView {
  food: string;
  mood: Mood;
  /** "2 forager(s) → +6 food a day · camp eats 4 a day" */
  ledger: string;
  /** Empty string = no warning. */
  warning: string;
  playing: boolean;
  /** The shared click refill is running (drives the button's refill bar). */
  busy: boolean;
  gatherHint: string;
}

const PLACEHOLDER: FarmView = {
  food: '…',
  mood: 'neutral',
  ledger: '…',
  warning: '',
  playing: false,
  busy: false,
  gatherHint: 'Loading the farm…',
};

// Vue computed: re-evaluated only when a ref it reads changes.
const view: ComputedRef<FarmView> = computed((): FarmView => {
  if (!hydrated.value) return PLACEHOLDER;
  const foragers: number = workers.value.forager;
  const short: boolean = food.value < foodPerDay.value;
  return {
    food: String(food.value),
    mood: short ? 'danger' : 'good',
    ledger: `🍌 ${foragers} forager(s) → +${foragers * props.config.foragerFood} food a day · 🍽️ camp eats ${foodPerDay.value} a day`,
    warning: short ? 'Not enough food for tonight: gather, or give someone the 🍌 Food job!' : '',
    playing: isPlaying.value,
    busy: handsBusy.value,
    gatherHint: isPlaying.value ? 'Click as often as you like' : 'Press ▶ Play to work',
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
  off = onGameEvent(['crate', 'left', 'restart'], (event: GameEvent): void => {
    if (event.type === 'crate') {
      crateBounce.value = true;
      later((): void => {
        crateBounce.value = false;
      }, 900);
    } else if (event.type === 'left') {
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
    <p class="subtitle">Everyone eats {{ props.config.foodPerSurvivor }} food each night. Anyone unfed leaves the camp.</p>

    <div class="food-big" :class="[view.mood, { pop: crateBounce, shake: hungerAlarm }]">
      <span class="food-icon" aria-hidden="true">🍌</span>
      <span class="food-count">{{ view.food }}</span>
      <span class="food-unit">food</span>
    </div>

    <p class="ledger">{{ view.ledger }}</p>

    <p class="warning" v-show="view.warning !== ''">{{ view.warning }}</p>
    <p class="alarm" v-show="hungerAlarm" role="status">😢 Someone went hungry and left the camp!</p>

    <div class="action-wrap">
      <button
        type="button"
        class="action-btn btn-coconut"
        :class="{ cooling: view.busy }"
        :style="{ '--cooldown-ms': `${props.config.clickCooldownMs}ms` }"
        :disabled="!view.playing || view.busy"
        @click="gather"
      >
        🧺 Gather food · +{{ props.config.gatherFood }} food
        <span class="cooldown-bar" aria-hidden="true"></span>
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
.food-big.danger { border-color: var(--coral); background: #ffe3dc; }
.food-icon { font-size: 1.8rem; }
.food-count { font-size: 2.6rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.food-unit { color: var(--ink-soft); font-weight: 600; }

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
