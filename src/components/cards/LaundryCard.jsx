import { memo, useEffect, useMemo, useState } from 'react';
import { Bed, Check, WashingMachine, Wind } from '../../icons';
import { callService } from '../../services/haClient';
import {
  bedLinenStatus,
  discoverLaundryMachines,
  formatClock,
  formatDecimal,
  formatDuration,
  formatShortDate,
  isDryer,
  laundryStatus,
} from '../../utils/laundry';

const fill = (template, values = {}) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

const TONES = {
  running: { fg: 'var(--status-info-fg)', bg: 'var(--status-info-bg)' },
  done: { fg: 'var(--status-success-fg)', bg: 'var(--status-success-bg)' },
  reminder: {
    fg: 'var(--status-warning-fg)',
    bg: 'var(--status-warning-bg)',
    border: 'var(--status-warning-border)',
  },
};

/**
 * Washer and dryer: shows a machine while it runs and when it is done but
 * not yet emptied, and the bed linen when it is due to be changed. Hidden
 * when there is nothing to show.
 */
function LaundryCard({
  cardId,
  entities,
  conn,
  settings,
  dragProps,
  controls,
  cardStyle,
  editMode,
  locale = 'sv-SE',
  t,
}) {
  const machines = useMemo(
    () =>
      Array.isArray(settings?.machines) && settings.machines.length > 0
        ? settings.machines
        : discoverLaundryMachines(entities),
    [settings?.machines, entities]
  );
  const status = laundryStatus(entities, machines);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);
  // Emptied here: hide at once, before Home Assistant answers.
  const [emptied, setEmptied] = useState({});
  const active = status.filter(
    (machine) =>
      machine.state === 'running' ||
      (machine.state === 'done' && emptied[machine.id] !== machine.doneAt)
  );
  const price = Number(settings?.pricePerKwh);
  const currency = settings?.currency || 'kr';
  const bedLinen = settings?.bedLinen;
  const linen = bedLinenStatus(entities, bedLinen, now);
  // Changed here: hide at once, before Home Assistant answers.
  const [changedDueAt, setChangedDueAt] = useState(null);
  const linenDue = Boolean(linen?.due) && changedDueAt !== linen.dueAt;

  if (active.length === 0 && !linenDue && !editMode) return null;

  const markChanged = () => {
    if (!bedLinen?.scriptId) return;
    setChangedDueAt(linen.dueAt);
    const [domain, service] = bedLinen.scriptId.split('.');
    callService(conn, domain, service, {}).catch(() => setChangedDueAt(null));
  };

  const markEmptied = (machine) => {
    setEmptied((prev) => ({ ...prev, [machine.id]: machine.doneAt }));
    callService(conn, 'input_select', 'select_option', {
      entity_id: `input_select.${machine.id}_status`,
      option: 'idle',
    }).catch(() =>
      setEmptied((prev) => {
        const next = { ...prev };
        delete next[machine.id];
        return next;
      })
    );
  };

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="laundry-card"
      aria-label={t('laundry.title')}
      className={`relative flex h-full flex-col overflow-hidden rounded-3xl border px-4 py-1 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      {active.length === 0 && !linenDue ? (
        <p className="py-3 text-sm text-[var(--text-muted)]">{t('laundry.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--card-border)]">
          {active.map((machine) => {
            const Icon = isDryer(machine) ? Wind : WashingMachine;
            const tone = TONES[machine.state];
            const running = machine.state === 'running';
            const cost =
              machine.kwh !== null && Number.isFinite(price) && price > 0
                ? `${formatDecimal(machine.kwh * price)} ${currency}`
                : null;
            const doneDetail = [
              machine.doneAt
                ? fill(t('laundry.doneAt'), { time: formatClock(machine.doneAt) })
                : null,
              machine.kwh !== null ? `${formatDecimal(machine.kwh)} kWh` : null,
              cost,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <li
                key={machine.id}
                data-testid="laundry-machine"
                data-state={machine.state}
                className="flex min-h-[4.25rem] items-center gap-3 py-3"
              >
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: tone.bg, color: tone.fg }}
                >
                  <Icon className="h-[22px] w-[22px] stroke-[1.8px]" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
                    {machine.name}
                  </span>
                  <span
                    className="mt-0.5 block truncate text-[13px] leading-tight font-semibold"
                    style={{ color: tone.fg }}
                  >
                    {running
                      ? t(isDryer(machine) ? 'laundry.drying' : 'laundry.washing')
                      : t('laundry.done')}
                  </span>
                  {!running && doneDetail && (
                    <span className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)] tabular-nums">
                      {doneDetail}
                    </span>
                  )}
                </span>
                {running ? (
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {machine.startedAt ? formatDuration(now - machine.startedAt) : ''}
                    </span>
                    {machine.startedAt && (
                      <span className="text-xs text-[var(--text-muted)] tabular-nums">
                        {fill(t('laundry.since'), { time: formatClock(machine.startedAt) })}
                      </span>
                    )}
                  </span>
                ) : (
                  !editMode && (
                    <button
                      type="button"
                      onClick={() => markEmptied(machine)}
                      aria-label={fill(t('laundry.emptiedLabel'), { name: machine.name })}
                      className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-sm font-semibold transition-colors active:scale-95"
                      style={{
                        color: tone.fg,
                        backgroundColor: tone.bg,
                        borderColor: 'var(--status-success-border)',
                      }}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {t('laundry.emptied')}
                    </button>
                  )
                )}
              </li>
            );
          })}
          {linenDue && (
            <li
              data-testid="laundry-bed-linen"
              className="flex min-h-[4.25rem] items-center gap-3 py-3"
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                style={{ backgroundColor: TONES.reminder.bg, color: TONES.reminder.fg }}
              >
                <Bed className="h-[22px] w-[22px] stroke-[1.8px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
                  {t('laundry.bedLinen')}
                </span>
                <span
                  className="mt-0.5 block truncate text-[13px] leading-tight font-semibold"
                  style={{ color: TONES.reminder.fg }}
                >
                  {t('laundry.bedLinenDue')}
                </span>
                {linen.lastAt && (
                  <span className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)]">
                    {fill(t('laundry.bedLinenLast'), {
                      date: formatShortDate(linen.lastAt, locale),
                    })}
                  </span>
                )}
              </span>
              {!editMode && bedLinen?.scriptId && (
                <button
                  type="button"
                  onClick={markChanged}
                  aria-label={t('laundry.bedLinenChangedLabel')}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-sm font-semibold transition-colors active:scale-95"
                  style={{
                    color: TONES.reminder.fg,
                    backgroundColor: TONES.reminder.bg,
                    borderColor: TONES.reminder.border,
                  }}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('laundry.bedLinenChanged')}
                </button>
              )}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export default memo(LaundryCard);
