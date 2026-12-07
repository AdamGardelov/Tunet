import { memo, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryLow,
  Bot,
  Car,
  Download,
  ListChecks,
  WifiOff,
  Wrench,
  X,
} from '../../icons';
import { getDeviceRegistry, getEntityRegistry } from '../../services/haClient';
import { buildHomeTasks, visibleHomeTasks } from '../../utils/homeTasks';

const ICONS = {
  battery: BatteryLow,
  part: Bot,
  problem: AlertTriangle,
  car: Car,
  update: Download,
  repairs: Wrench,
  offline: WifiOff,
};

// Registries and repairs change rarely; read them again now and then.
const REFRESH_MS = 10 * 60 * 1000;

const fill = (template, values = {}) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

/** Registries and open repairs from Home Assistant, or null until read. */
function useHomeTaskSources(conn) {
  const [sources, setSources] = useState({
    entityRegistry: null,
    deviceRegistry: null,
    repairs: null,
  });
  useEffect(() => {
    if (!conn) return undefined;
    let cancelled = false;
    const read = () => {
      Promise.all([
        getEntityRegistry(conn).catch(() => null),
        getDeviceRegistry(conn).catch(() => null),
        conn
          .sendMessagePromise({ type: 'repairs/list_issues' })
          .then((res) => res?.issues || res?.result?.issues || [])
          .catch(() => null),
      ]).then(([entityRegistry, deviceRegistry, repairs]) => {
        if (!cancelled) setSources({ entityRegistry, deviceRegistry, repairs });
      });
    };
    read();
    const timer = setInterval(read, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [conn]);
  return sources;
}

/**
 * Things to sort out at home: batteries to change, vacuum parts, car
 * warnings, updates, repairs and devices that stopped responding. Hidden
 * when there is nothing to do. A task can be put aside until it changes.
 */
function HomeTasksCard({
  cardId,
  entities,
  conn,
  dismissed,
  onDismiss,
  onPrune,
  dragProps,
  controls,
  cardStyle,
  editMode,
  t,
}) {
  const sources = useHomeTaskSources(conn);
  const tasks = useMemo(() => buildHomeTasks(entities, sources), [entities, sources]);
  const visible = visibleHomeTasks(tasks, dismissed);
  const sourcesRead = Boolean(sources.entityRegistry && sources.deviceRegistry);
  const hasEntities = Object.keys(entities || {}).length > 0;

  // A put-aside task that is gone (battery changed, update installed) is
  // forgotten, so it shows again the next time.
  useEffect(() => {
    if (!sourcesRead || !hasEntities || !dismissed) return;
    const current = new Set(tasks.map((task) => task.key));
    const stale = Object.keys(dismissed).filter((key) => !current.has(key));
    if (stale.length > 0) onPrune?.(stale);
  }, [tasks, dismissed, sourcesRead, hasEntities, onPrune]);

  if (visible.length === 0 && !editMode) return null;

  const text = (part) => (part ? fill(t(part.key), part.vars) : '');

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="home-tasks-card"
      aria-label={t('homeTasks.title')}
      className={`relative flex h-full flex-col overflow-hidden rounded-3xl border px-4 py-3.5 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      <div className="mb-2 flex items-center gap-2 px-0.5">
        <ListChecks className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
        <h3 className="text-[13px] font-semibold tracking-wide text-[var(--text-secondary)]">
          {t('homeTasks.title')}
        </h3>
        {visible.length > 0 && (
          <span className="rounded-full bg-[var(--glass-bg-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
            {visible.length}
          </span>
        )}
      </div>
      {visible.length === 0 ? (
        <p className="px-0.5 text-sm text-[var(--text-muted)]">{t('homeTasks.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--card-border)]">
          {visible.map((task) => {
            const Icon = ICONS[task.kind] || Wrench;
            const title = text(task.title);
            const detail = text(task.detail);
            return (
              <li
                key={task.key}
                data-testid="home-task"
                className="flex min-h-[3rem] items-center gap-3 py-2"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: task.urgent
                      ? 'var(--status-error-bg)'
                      : 'var(--status-warning-bg)',
                    borderColor: task.urgent
                      ? 'var(--status-error-border)'
                      : 'var(--status-warning-border)',
                    color: task.urgent ? 'var(--status-error-fg)' : 'var(--status-warning-fg)',
                  }}
                >
                  <Icon className="h-4 w-4 stroke-[1.8px]" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm leading-tight font-semibold text-[var(--text-primary)]">
                    {title}
                  </span>
                  {detail && (
                    <span className="block truncate text-xs leading-tight text-[var(--text-muted)] tabular-nums">
                      {detail}
                    </span>
                  )}
                </span>
                {!editMode && (
                  <button
                    type="button"
                    onClick={() => onDismiss?.(task.key)}
                    aria-label={fill(t('homeTasks.dismiss'), { title })}
                    title={t('homeTasks.dismissHint')}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--card-border)] text-[var(--text-muted)] transition-colors active:scale-95"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default memo(HomeTasksCard);
