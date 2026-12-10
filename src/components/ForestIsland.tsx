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
 *   READS   $wood (Harbor spends it), $survivors (Farm's food decides who stays)
 *   HEARS   fever / left on the event bus
 *
 * React + nanostores: `useStore($x)` subscribes this component to ONE store.
 * It re-renders only when that store's value changes (useSyncExternalStore
 * under the hood), so a food change elsewhere does not re-render the Forest.
 */
import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, JSX, RefObject } from 'react';
import type { GameConfig } from '../config';
import { onGameEvent } from '../lib/events';
import type { Unsubscribe } from '../lib/events';
import { isInCamp, isSick } from '../lib/rules';
import { WORK_JOBS } from '../lib/types';
import type { GameEvent, GameStatus, Job, Survivor } from '../lib/types';
import {
  $canPlan,
  $handsBusy,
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
type Highlight = 'fever' | 'left';

interface JobInfo {
  icon: string;
  label: string;
}

const JOB_INFO: Record<Job, JobInfo> = {
  idle: { icon: '💤', label: 'Idle' },
  woodcutter: { icon: '🪓', label: 'Wood' },
  forager: { icon: '🍌', label: 'Food' },
  builder: { icon: '🔨', label: 'Raft' },
};

/** One plain sentence under a survivor's name: what they do for the camp. */
const statusText = (survivor: Survivor, config: GameConfig): string => {
  if (!isInCamp(survivor)) return `🚶 Left the camp on day ${survivor.leftOnDay ?? '?'}`;
  if (isSick(survivor)) return `🤒 Fever: ${survivor.sickDaysLeft ?? 0} day(s) off`;
  const output: Record<Job, string> = {
    idle: '💤 Idle: pick a job',
    woodcutter: `🪓 +${config.woodcutterWood} wood a day`,
    forager: `🍌 +${config.foragerFood} food a day`,
    builder: `🔨 up to ${config.builderRate} wood → planks a day`,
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
  const inCamp: boolean = isInCamp(survivor);
  const classes: string[] = ['survivor'];
  if (!inCamp) classes.push('gone');
  else if (isSick(survivor)) classes.push('unwell');
  else if (survivor.job === 'idle') classes.push('idle');
  if (highlight !== undefined) classes.push(`flash-${highlight}`, highlight === 'left' ? 'shake' : 'glow');

  return (
    <li className={classes.join(' ')}>
      <strong>{survivor.name}</strong>
      <p className="survivor-status">{statusText(survivor, config)}</p>
      {inCamp && (
        <div className="job-picker" role="radiogroup" aria-label={`Job for ${survivor.name}`}>
          {WORK_JOBS.map(
            (job: Job): JSX.Element => (
              <button
                key={job}
                type="button"
                role="radio"
                aria-checked={survivor.job === job}
                className={survivor.job === job ? 'job selected' : 'job'}
                disabled={!canPlan}
                onClick={(): void => assignJob(survivor.id, job)}
              >
                <span aria-hidden="true">{JOB_INFO[job].icon}</span>
                <span className="job-label">{JOB_INFO[job].label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </li>
  );
};

const ForestIsland = ({ config }: ForestProps): JSX.Element => {
  // Must run before the first useStore() (see configureGame for why).
  configureGame(config);

  // --- shared store state (subscriptions) ---
  const survivors: Survivor[] = useStore($survivors);
  const wood: number = useStore($wood);
  const isPlaying: boolean = useStore($isPlaying);
  const canPlan: boolean = useStore($canPlan);
  const workers: Record<Job, number> = useStore($workers);
  const status: GameStatus = useStore($status);
  // Shared refill: true for a moment after a click on ANY island's button.
  const handsBusy: boolean = useStore($handsBusy);

  // --- local component state (only this island cares) ---
  const [highlights, setHighlights] = useState<Record<number, Highlight>>({});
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
      ['fever', 'left', 'restart'],
      (event: GameEvent): void => {
        if (event.type === 'restart') {
          setHighlights({});
          return;
        }
        const id: number | undefined = event.survivorId;
        if (id === undefined) return;
        const kind: Highlight = event.type === 'fever' ? 'fever' : 'left';
        setHighlights((current: Record<number, Highlight>): Record<number, Highlight> => ({ ...current, [id]: kind }));
        later(
          (): void =>
            setHighlights((current: Record<number, Highlight>): Record<number, Highlight> => {
              const { [id]: _removed, ...rest }: Record<number, Highlight> = current;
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
    window.setTimeout((): void => setFloats((current: number[]): number[] => current.filter((f: number): boolean => f !== id)), 700);
  };

  const canChop: boolean = isPlaying && !handsBusy;
  const chopHint: string = isPlaying ? 'Click as often as you like' : 'Press ▶ Play to work';
  const inCampCount: number = survivors.filter(isInCamp).length;
  const idleCount: number = survivors.filter((s: Survivor): boolean => isInCamp(s) && s.job === 'idle').length;

  // Coaching hint: a first-time player's biggest question is "what do I do?"
  const hint: string | null =
    idleCount === 0
      ? null
      : status === 'ready' && idleCount === inCampCount
        ? '👇 Start here: give each survivor a job, then press Play.'
        : `💤 ${idleCount} survivor(s) idle. They still eat!`;

  return (
    <section className="island-card forest" aria-labelledby="forest-title">
      <h2 id="forest-title">
        🌲 Forest Camp <span className="framework-tag">React</span>
      </h2>
      <p className="subtitle">Give each survivor a job. Jobs work automatically every day.</p>

      <div className="stat-row">
        <span className="stat">
          🪵 {wood} <small>wood</small>
        </span>
        <span className="stat">
          🪓 {workers.woodcutter} woodcutter(s) → +{workers.woodcutter * config.woodcutterWood} wood a day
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
          className={handsBusy ? 'action-btn btn-jungle cooling' : 'action-btn btn-jungle'}
          style={{ '--cooldown-ms': `${config.clickCooldownMs}ms` } as CSSProperties}
          disabled={!canChop}
          onClick={chop}
        >
          🪓 Chop wood · +{config.chopWood} wood
          <span className="cooldown-bar" aria-hidden="true" />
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
        .forest .survivor.idle { border-style: dashed; }
        .forest .survivor.gone { opacity: 0.55; filter: grayscale(1); }
        .forest .survivor.flash-fever { --glow-color: #f08a3c; }
        .forest .survivor-status { margin: 0; font-size: 0.8rem; color: var(--ink-soft); min-height: 1.2em; }
        .forest .job-picker { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.25rem; }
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
