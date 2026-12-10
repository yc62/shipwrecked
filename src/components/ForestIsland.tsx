/**
 * FOREST ISLAND (React): the camp roster.
 *
 * Job on the island: assign every survivor a job, and Chop wood by hand.
 *
 * Hydration: `client:load` (set in index.astro). This is the first thing the
 * player needs: the game starts paused so you can plan jobs, so these
 * buttons must work the moment the page appears.
 *
 * How it talks to the other islands:
 *   SENDS   assignJob() -> $game.survivors -> Farm & Harbor read $workers
 *           doAction('chop') -> $game.wood -> Harbor's Hammer gets wood
 *   READS   $wood (Harbor spends it), $survivors (Farm's food decides health)
 *   HEARS   fever / castaway / death / termites on the event bus
 *
 * React + nanostores: `useStore($x)` subscribes this component to ONE store.
 * It re-renders only when that store's value changes (useSyncExternalStore
 * under the hood), so a food change elsewhere does not re-render the Forest.
 */
import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState } from 'react';
import type { JSX, RefObject } from 'react';
import type { GameConfig } from '../config';
import { onGameEvent } from '../lib/events';
import type { Unsubscribe } from '../lib/events';
import { isAlive, isSick, isWeak } from '../lib/rules';
import { JOBS } from '../lib/types';
import type { ClickAction, GameEvent, GameStatus, Job, Survivor } from '../lib/types';
import {
  $canPlan,
  $clicksLeft,
  $isPlaying,
  $status,
  $survivors,
  $wood,
  $workers,
  assignJob,
  configureGame,
  doAction,
} from '../stores/game';

/** Build-time props from the .astro frontmatter (container -> island). */
interface ForestProps {
  config: GameConfig;
}

/** Local UI state only: which survivor card is flashing, and why. */
type Highlight = 'fever' | 'new' | 'death';

interface JobInfo {
  icon: string;
  label: string;
}

const JOB_INFO: Record<Job, JobInfo> = {
  idle: { icon: '💤', label: 'Rest' },
  woodcutter: { icon: '🪓', label: 'Wood' },
  forager: { icon: '🍌', label: 'Food' },
  builder: { icon: '🔨', label: 'Raft' },
};

const Hearts = ({ health, max }: { health: number; max: number }): JSX.Element => (
  <span className="hearts" aria-label={`${health} of ${max} health`}>
    {Array.from({ length: max }, (_: unknown, i: number): JSX.Element => (
      <span key={i} className={i < health ? 'heart full' : 'heart'}>
        {i < health ? '❤️' : '🤍'}
      </span>
    ))}
  </span>
);

/** One-line status under a survivor's name. */
const statusText = (survivor: Survivor, config: GameConfig): string => {
  if (!isAlive(survivor)) return `☠️ Died on day ${survivor.diedOnDay ?? '?'}`;
  if (isSick(survivor)) return `🤒 Fever: ${survivor.sickDaysLeft ?? 0} day(s) off`;
  if (isWeak(survivor, config)) return '😩 Too weak to work. Needs food!';
  const output: Record<Job, string> = {
    idle: 'Resting. Not helping.',
    woodcutter: `+${config.woodcutterWood} wood / day`,
    forager: `+${config.foragerFood} food / day`,
    builder: `up to ${config.builderRate} wood → raft / day`,
  };
  return output[survivor.job];
};

interface SurvivorCardProps {
  survivor: Survivor;
  config: GameConfig;
  canPlan: boolean;
  highlight?: Highlight;
}

const SurvivorCard = ({ survivor, config, canPlan, highlight }: SurvivorCardProps): JSX.Element => {
  const alive: boolean = isAlive(survivor);
  const classes: string[] = ['survivor'];
  if (!alive) classes.push('dead');
  else if (isSick(survivor) || isWeak(survivor, config)) classes.push('unwell');
  if (highlight !== undefined) classes.push(`flash-${highlight}`, highlight === 'death' ? 'shake' : 'glow');

  return (
    <li className={classes.join(' ')}>
      <div className="survivor-head">
        <strong>{survivor.name}</strong>
        <Hearts health={survivor.health} max={config.maxHealth} />
      </div>
      <p className="survivor-status">{statusText(survivor, config)}</p>
      <div className="job-picker" role="radiogroup" aria-label={`Job for ${survivor.name}`}>
        {JOBS.map(
          (job: Job): JSX.Element => (
            <button
              key={job}
              type="button"
              role="radio"
              aria-checked={survivor.job === job}
              className={survivor.job === job ? 'job selected' : 'job'}
              disabled={!alive || !canPlan}
              onClick={(): void => assignJob(survivor.id, job)}
              title={JOB_INFO[job].label}
            >
              <span aria-hidden="true">{JOB_INFO[job].icon}</span>
              <span className="job-label">{JOB_INFO[job].label}</span>
            </button>
          ),
        )}
      </div>
    </li>
  );
};

const ForestIsland = ({ config }: ForestProps): JSX.Element => {
  // Must run before the first useStore() (see configureGame for why).
  configureGame(config);

  // --- shared store state (subscriptions) ---
  const survivors: Survivor[] = useStore($survivors);
  const wood: number = useStore($wood);
  const clicksLeft: Record<ClickAction, number> = useStore($clicksLeft);
  const isPlaying: boolean = useStore($isPlaying);
  const canPlan: boolean = useStore($canPlan);
  const workers: Record<Job, number> = useStore($workers);
  const status: GameStatus = useStore($status);

  // --- local component state (only this island cares) ---
  const [highlights, setHighlights] = useState<Record<number, Highlight>>({});
  const [woodShake, setWoodShake] = useState<boolean>(false);
  const [floats, setFloats] = useState<number[]>([]);
  // A ref survives re-renders without causing them: perfect for an id counter.
  // (Bug fixed: Date.now() ids collided on fast double-clicks -> duplicate keys.)
  const nextFloatId: RefObject<number> = useRef<number>(0);

  // Subscribe to one-off events. The effect's cleanup unsubscribes, so React
  // StrictMode's double-mount in dev never leaves a duplicate listener behind.
  useEffect((): (() => void) => {
    const timers: number[] = [];
    const later = (fn: () => void, ms: number): void => {
      timers.push(window.setTimeout(fn, ms));
    };

    const off: Unsubscribe = onGameEvent(
      ['fever', 'castaway', 'death', 'termites', 'restart'],
      (event: GameEvent): void => {
        if (event.type === 'restart') {
          setHighlights({});
          return;
        }
        if (event.type === 'termites') {
          setWoodShake(true);
          later((): void => setWoodShake(false), 500);
          return;
        }
        const id: number | undefined = event.survivorId;
        if (id === undefined) return;
        const kind: Highlight = event.type === 'fever' ? 'fever' : event.type === 'castaway' ? 'new' : 'death';
        setHighlights((current: Record<number, Highlight>): Record<number, Highlight> => ({ ...current, [id]: kind }));
        later(
          (): void =>
            setHighlights((current: Record<number, Highlight>): Record<number, Highlight> => {
              const { [id]: _removed, ...rest } = current;
              return rest;
            }),
          2000,
        );
      },
    );

    return (): void => {
      off();
      timers.forEach((timer: number): void => window.clearTimeout(timer));
    };
  }, []);

  const chop = (): void => {
    doAction('chop');
    nextFloatId.current += 1;
    const id: number = nextFloatId.current;
    setFloats((current: number[]): number[] => [...current, id]);
    window.setTimeout((): void => setFloats((current: number[]): number[] => current.filter((f) => f !== id)), 700);
  };

  const canChop: boolean = isPlaying && clicksLeft.chop > 0;
  const chopHint: string = !isPlaying ? 'Press Play to start working' : clicksLeft.chop > 0 ? `${clicksLeft.chop} swing(s) left today` : 'Arms are tired. More tomorrow.';
  const aliveCount: number = survivors.filter(isAlive).length;
  const restingCount: number = survivors.filter((s: Survivor): boolean => isAlive(s) && s.job === 'idle').length;

  // Coaching hint: a first-time player's biggest question is "what do I do?"
  const hint: string | null =
    status === 'ready' && restingCount === aliveCount
      ? '👇 Start here: give each survivor a job, then press Play.'
      : canPlan && restingCount > 0
        ? `💤 ${restingCount} survivor(s) resting. They still eat!`
        : null;

  return (
    <section className="island-card forest" aria-labelledby="forest-title">
      <h2 id="forest-title">
        🌲 Forest Camp <span className="framework-tag">React</span>
      </h2>
      <p className="subtitle">Assign jobs. Every survivor eats {config.foodPerSurvivor} food a day.</p>

      <div className="stat-row">
        <span className={woodShake ? 'stat shake danger' : 'stat'}>
          🪵 {wood} <small>wood</small>
        </span>
        <span className="stat" title="Survivors able to work, by job">
          🪓 {workers.woodcutter} · 🍌 {workers.forager} · 🔨 {workers.builder}
          <small>working of {aliveCount}</small>
        </span>
      </div>

      {hint !== null && (
        <p className={status === 'ready' ? 'hint pulse-hint' : 'hint'} role="status">
          {hint}
        </p>
      )}

      <ul className="roster">
        {survivors.map(
          (survivor: Survivor): JSX.Element => (
            <SurvivorCard
              key={survivor.id}
              survivor={survivor}
              config={config}
              canPlan={canPlan}
              highlight={highlights[survivor.id]}
            />
          ),
        )}
      </ul>

      <div className="action-wrap">
        <button
          type="button"
          className="action-btn btn-jungle"
          disabled={!canChop}
          onClick={chop}
        >
          🪓 Chop wood (+{config.chopWood})
        </button>
        {floats.map(
          (id: number): JSX.Element => (
            <span key={id} className="float-text" aria-hidden="true">
              +{config.chopWood} 🪵
            </span>
          ),
        )}
        <p className="clicks-left">{chopHint}</p>
      </div>

      <style>{`
        .forest .roster {
          list-style: none; margin: 0; padding: 0;
          display: grid; gap: 0.6rem;
          grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
        }
        .forest .survivor {
          background: #fffaf0; border: 2px solid var(--sand-dark); border-radius: 14px;
          padding: 0.6rem 0.7rem; display: flex; flex-direction: column; gap: 0.35rem;
        }
        .forest .survivor.unwell { border-color: var(--sun); background: #fff4d8; }
        .forest .survivor.dead { opacity: 0.55; filter: grayscale(1); }
        .forest .survivor.flash-fever { --glow-color: #f08a3c; }
        .forest .survivor.flash-new { --glow-color: var(--ocean-light); }
        .forest .survivor-head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
        .forest .hearts { font-size: 0.8rem; letter-spacing: -2px; white-space: nowrap; }
        .forest .survivor-status { margin: 0; font-size: 0.8rem; color: var(--ink-soft); min-height: 1.2em; }
        .forest .job-picker { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.25rem; }
        .forest .job {
          border: 2px solid var(--sand-dark); background: #fff; border-radius: 10px;
          padding: 0.3rem 0.1rem; cursor: pointer; display: flex; flex-direction: column;
          align-items: center; font-size: 1rem; line-height: 1.1; color: var(--ink);
        }
        .forest .job-label { font-size: 0.65rem; font-weight: 600; color: var(--ink-soft); }
        .forest .job.selected { border-color: var(--jungle); background: #dff0d8; box-shadow: inset 0 -3px 0 var(--jungle-light); }
        .forest .job:disabled { cursor: not-allowed; opacity: 0.6; }
        .forest .job:focus-visible { outline: 3px solid var(--sun); outline-offset: 1px; }
        .forest .hint {
          margin: 0; padding: 0.5rem 0.75rem; border-radius: 12px;
          background: #fff1cf; border: 2px dashed var(--sun); font-weight: 700; font-size: 0.9rem;
        }
        .forest .pulse-hint { animation: pop 1.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .forest .pulse-hint { animation: none; } }
        .forest .action-wrap { position: relative; display: flex; flex-direction: column; gap: 0.35rem; }
        .forest .float-text {
          position: absolute; left: 50%; top: 0; pointer-events: none;
          font-weight: 800; color: var(--jungle); animation: float-up 700ms ease-out forwards;
        }
      `}</style>
    </section>
  );
};

export default ForestIsland;
