<!--
  HARBOR ISLAND (Svelte 5): the raft, which is the win condition.

  Job on the island: Hammer wood into the raft by hand, and show progress,
  builders at work and the monsoon countdown.

  Hydration: `client:idle` (set in index.astro). The raft matters, but not on
  the very first frame, so its JavaScript runs once the browser is idle
  (requestIdleCallback), after the more urgent Forest.

  How it talks to the other islands:
    SENDS   doAction('hammer') -> spends $game.wood (the Forest's pile shrinks)
            and can WIN the game -> page shows the result, every island locks
    READS   $workers.builder (assigned in the Forest), $wood (cut in the Forest)
    HEARS   storm / calm / won / restart on the event bus

  Svelte 5 + nanostores: nanostores follow Svelte's store contract, so
  `fromStore(stores.$raft)` (from svelte/store) turns a store into a rune-friendly
  object whose `.current` is reactive. Everything else uses runes:
  $props, $state (local), $derived (computed), $effect (side effects).
-->
<script lang="ts">
  import { fromStore } from 'svelte/store';
  import type { GameConfig } from '../config';
  import { onGameEvent } from '../lib/events';
  import type { Unsubscribe } from '../lib/events';
  import type { ClickAction, GameEvent, GameStatus, Job } from '../lib/types';
  // Svelte reserves the `$` prefix (`$x` means "auto-subscribe to store x"),
  // so `import { $raft }` is a compile error. A namespace import sidesteps it:
  // `stores.$raft` is a property access, not a $-prefixed variable.
  import * as stores from '../stores/game';
  import { configureGame, doAction } from '../stores/game';

  /** Build-time props from the .astro frontmatter (container -> island). */
  interface HarborProps {
    config: GameConfig;
  }
  const { config }: HarborProps = $props();

  // Must run before the stores are read (see configureGame for why).
  // Reading only the INITIAL prop value is intended: the config is fixed at
  // build time and never changes, so we tell Svelte not to warn about it.
  // svelte-ignore state_referenced_locally
  configureGame(config);

  // --- shared store state: { current } objects that update reactively ---
  const raft: { readonly current: number } = fromStore(stores.$raft);
  const raftPct: { readonly current: number } = fromStore(stores.$raftPct);
  const raftPerDay: { readonly current: number } = fromStore(stores.$raftPerDay);
  const wood: { readonly current: number } = fromStore(stores.$wood);
  const day: { readonly current: number } = fromStore(stores.$day);
  const status: { readonly current: GameStatus } = fromStore(stores.$status);
  const workers: { readonly current: Record<Job, number> } = fromStore(stores.$workers);
  const clicksLeft: { readonly current: Record<ClickAction, number> } = fromStore(stores.$clicksLeft);
  const isPlaying: { readonly current: boolean } = fromStore(stores.$isPlaying);

  // --- hydration gate (same fix as the Farm) ---
  // Harbor hydrates on idle, which on a slow phone can be after Play was
  // pressed, so the server HTML may be stale. Server render and hydration
  // render both show a neutral placeholder; live values appear after mount.
  let hydrated: boolean = $state(false);
  $effect((): void => {
    hydrated = true; // effects never run on the server, and run after hydration
  });

  // --- $derived: recomputed only when what they read changes ---
  const PLANKS: number = 10;

  interface HarborView {
    raft: string;
    raftPct: number;
    planksDone: number;
    wood: string;
    builders: string;
    raftPerDay: string;
    daysLeft: string;
    monsoonClass: string;
    paceText: string;
    paceClass: string;
    sailing: boolean;
    canHammer: boolean;
    hammerHint: string;
  }

  const PLACEHOLDER: HarborView = {
    raft: '…',
    raftPct: 0,
    planksDone: 0,
    wood: '…',
    builders: '…',
    raftPerDay: '…',
    daysLeft: '…',
    monsoonClass: '',
    paceText: '…',
    paceClass: '',
    sailing: false,
    canHammer: false,
    hammerHint: 'Loading the harbor…',
  };

  const view: HarborView = $derived.by((): HarborView => {
    if (!hydrated) return PLACEHOLDER;
    const daysLeft: number = Math.max(0, config.daysToEscape - day.current + 1);
    const hasWood: boolean = wood.current >= config.hammerWood;
    const swings: number = clicksLeft.current.hammer;
    // Pace check: raft still needed per remaining day vs. what builders plus
    // daily Hammer clicks can manage. Turns the deadline into a readable goal.
    const remaining: number = Math.max(0, config.raftGoal - raft.current);
    const needed: number = daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining;
    const pace: number = raftPerDay.current + config.clicksPerDay * config.hammerWood;
    const onPace: boolean = pace >= needed;
    return {
      raft: String(raft.current),
      raftPct: raftPct.current,
      planksDone: Math.floor(raftPct.current / (100 / PLANKS)),
      wood: String(wood.current),
      builders: String(workers.current.builder),
      raftPerDay: String(raftPerDay.current),
      daysLeft: String(daysLeft),
      monsoonClass: daysLeft <= 5 ? 'danger' : daysLeft <= 12 ? 'warn' : '',
      paceText: remaining === 0 ? 'Raft complete!' : `need ~${needed}/day, making ~${pace}/day ${onPace ? '✅' : '⚠️'}`,
      paceClass: remaining === 0 || onPace ? 'good' : 'danger',
      sailing: status.current === 'won',
      canHammer: isPlaying.current && swings > 0 && hasWood,
      hammerHint: !isPlaying.current
        ? 'Press Play to start working'
        : swings === 0
          ? 'Thumb is sore. More tomorrow.'
          : !hasWood
            ? 'No wood! Send someone to chop in the Forest.'
            : `${swings} hammer swing(s) left today`,
    };
  });

  // --- $state: local UI state only this island cares about ---
  let stormHit: boolean = $state(false);
  let calmSeas: boolean = $state(false);
  let floats: { id: number; text: string; kind: string }[] = $state([]);

  // Plain counter for unique {#each} keys (Date.now() collides on fast clicks).
  let nextFloatId: number = 0;
  const addFloat = (text: string, kind: string): void => {
    nextFloatId += 1;
    const id: number = nextFloatId;
    floats = [...floats, { id, text, kind }];
    setTimeout((): void => {
      floats = floats.filter((f: { id: number }): boolean => f.id !== id);
    }, 900);
  };

  const hammer = (): void => {
    doAction('hammer');
    addFloat(`+${config.hammerWood} 🪵`, 'gain');
  };

  // $effect runs only in the browser, after mount. Returning the
  // unsubscribe function makes Svelte call it when the island is destroyed.
  $effect((): Unsubscribe => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const off: Unsubscribe = onGameEvent(['storm', 'calm', 'restart'], (event: GameEvent): void => {
      if (event.type === 'storm') {
        stormHit = true;
        if ((event.amount ?? 0) > 0) addFloat(`-${event.amount} 🌊`, 'loss');
        timers.push(setTimeout((): void => { stormHit = false; }, 600));
      } else if (event.type === 'calm') {
        calmSeas = true;
        timers.push(setTimeout((): void => { calmSeas = false; }, config.dayLengthMs));
      } else {
        stormHit = false;
        calmSeas = false;
      }
    });
    return (): void => {
      off();
      timers.forEach((timer: ReturnType<typeof setTimeout>): void => clearTimeout(timer));
    };
  });
</script>

<section class="island-card harbor" class:shake={stormHit} aria-labelledby="harbor-title">
  <h2 id="harbor-title">⚓ Harbor <span class="framework-tag">Svelte</span></h2>
  <p class="subtitle">Finish the raft before the monsoon.</p>

  <div class="sea" class:calm={calmSeas} class:sailing={view.sailing}>
    <div class="raft" aria-hidden="true">
      {#each Array.from({ length: PLANKS }) as _, i (i)}
        <span class="plank" class:built={i < view.planksDone}></span>
      {/each}
      <span class="sail">⛵</span>
    </div>
    {#each floats as float (float.id)}
      <span class="float-text {float.kind}" aria-hidden="true">{float.text}</span>
    {/each}
    <span class="calm-badge" aria-hidden="true">☀️ Calm seas ×{config.calmSeasMultiplier}</span>
  </div>

  <div class="progress" role="progressbar" aria-label="Raft progress"
    aria-valuenow={view.raftPct} aria-valuemin={0} aria-valuemax={100}>
    <div class="progress-fill" style:width="{view.raftPct}%"></div>
    <span class="progress-label">{view.raft} / {config.raftGoal} raft ({view.raftPct}%)</span>
  </div>

  <div class="stat-row">
    <span class="stat">🪵 {view.wood} <small>wood</small></span>
    <span class="stat">🔨 {view.builders} <small>builder(s), ~{view.raftPerDay} raft/day</small></span>
    <span class="stat {view.monsoonClass}">🌧️ {view.daysLeft} <small>day(s) to monsoon</small></span>
    <span class="stat {view.paceClass}" title="Raft needed per day to beat the monsoon, vs. builders + Hammer clicks">
      📈 <small>{view.paceText}</small>
    </span>
  </div>

  <div class="action-wrap">
    <button type="button" class="action-btn btn-ocean" disabled={!view.canHammer} onclick={hammer}>
      🔨 Hammer a plank (−{config.hammerWood} wood)
    </button>
    <p class="clicks-left">{view.hammerHint}</p>
  </div>
</section>

<style>
  /* Svelte styles are scoped to this component automatically. */
  .sea {
    position: relative;
    height: 96px;
    border-radius: 14px;
    overflow: hidden;
    background:
      radial-gradient(circle at 20% 30%, rgb(255 255 255 / 0.25) 0 6px, transparent 7px),
      radial-gradient(circle at 70% 60%, rgb(255 255 255 / 0.2) 0 5px, transparent 6px),
      linear-gradient(180deg, var(--ocean-light), var(--ocean));
    display: flex;
    align-items: center;
    justify-content: center;
    transition: filter 400ms ease;
  }
  .sea.calm { filter: saturate(1.4) brightness(1.1); }

  .raft {
    position: relative;
    display: grid;
    grid-template-columns: repeat(10, 14px);
    gap: 3px;
    padding: 6px;
    animation: bob 2.4s ease-in-out infinite;
  }
  .sea.sailing .raft { animation: sail-away 3s ease-in forwards; }

  .plank {
    height: 34px;
    border-radius: 4px;
    border: 2px dashed rgb(255 255 255 / 0.55);
  }
  .plank.built {
    border: none;
    background: linear-gradient(90deg, var(--wood), var(--wood-light));
    box-shadow: inset 0 -4px 0 rgb(0 0 0 / 0.2);
  }
  .sail {
    position: absolute;
    top: -22px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 1.6rem;
    opacity: 0;
    transition: opacity 400ms ease;
  }
  .sea.sailing .sail { opacity: 1; }

  .calm-badge {
    position: absolute;
    top: 6px;
    right: 8px;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--ink);
    background: var(--sun);
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    opacity: 0;
    transition: opacity 300ms ease;
  }
  .sea.calm .calm-badge { opacity: 1; }

  .progress {
    position: relative;
    height: 26px;
    border-radius: 999px;
    background: rgb(0 0 0 / 0.1);
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--wood), var(--wood-light));
    transition: width 400ms ease;
  }
  .progress-label {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--ink);
    text-shadow: 0 1px 0 rgb(255 255 255 / 0.6);
  }

  .action-wrap { display: flex; flex-direction: column; gap: 0.35rem; margin-top: auto; }

  .float-text {
    position: absolute;
    left: 50%;
    top: 40%;
    font-weight: 800;
    pointer-events: none;
    animation: float-up 900ms ease-out forwards;
  }
  .float-text.gain { color: #fff; }
  .float-text.loss { color: #ffd2c8; font-size: 1.2rem; }

  @keyframes bob {
    0%, 100% { transform: translateY(0) rotate(-1deg); }
    50% { transform: translateY(-4px) rotate(1deg); }
  }
  @keyframes sail-away {
    to { transform: translateX(160%) rotate(4deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .raft { animation: none; }
  }
</style>
