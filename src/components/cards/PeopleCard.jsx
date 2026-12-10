import { memo } from 'react';
import { getIconComponent, User } from '../../icons';
import {
  distanceFromHomeKm,
  formatDistance,
  formatSince,
  geocodedPlace,
  personZoneName,
} from '../../utils/personLocation';

/**
 * The people in the header as one wide card on the phone: one row each, with
 * where someone who is out is, how far from home and since when. A tap opens
 * the person's map as the round chips did.
 */
function PersonRow({
  id,
  entity,
  entities,
  name,
  picture,
  useIcon,
  PersonIcon,
  statusText,
  now,
  locale,
  onOpen,
  t,
}) {
  const isHome = entity?.state === 'home';
  const zoneName = isHome ? null : personZoneName(entity, entities);
  const isAway = !isHome && !zoneName;
  const place = isHome ? null : zoneName || geocodedPlace(entity, entities) || String(statusText);
  const km = isHome ? null : distanceFromHomeKm(entity, entities);
  const distance = km === null ? '' : formatDistance(km, locale);
  const since = formatSince(entity?.last_changed, now, locale, t('people.yesterday'));

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(id);
      }}
      data-testid="people-card-row"
      className="flex w-full min-w-0 items-center gap-3 py-3 text-left font-sans"
    >
      <span className="relative shrink-0">
        <span
          className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-gray-800 transition-all duration-500"
          style={{ filter: isAway ? 'saturate(0.35) opacity(0.85)' : 'none' }}
        >
          {useIcon ? (
            <PersonIcon className="h-5 w-5 text-[var(--text-secondary)]" />
          ) : picture ? (
            <img src={picture} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-base font-semibold text-[var(--text-secondary)]">
              {name.substring(0, 1)}
            </span>
          )}
        </span>
        {isHome && (
          <span
            className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[var(--card-bg)]"
            style={{ backgroundColor: 'var(--status-success-fg)' }}
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
          {name}
        </span>
        {isHome ? (
          <span
            className="truncate text-[13px] leading-tight font-semibold"
            style={{ color: 'var(--status-success-fg)' }}
          >
            {since ? t('people.homeSince').replace('{time}', since) : String(statusText)}
          </span>
        ) : (
          <span
            className="truncate text-[13px] leading-tight text-[var(--text-secondary)]"
            data-testid="people-card-place"
          >
            {place}
          </span>
        )}
      </span>
      {!isHome && (distance || since) && (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          {distance && (
            <span
              className="text-[17px] leading-tight font-semibold text-[var(--text-primary)] tabular-nums"
              data-testid="people-card-distance"
            >
              {distance}
            </span>
          )}
          {since && (
            <span className="text-xs leading-tight text-[var(--text-secondary)]">
              {t('people.since').replace('{time}', since)}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function PeopleCard({
  ids,
  entities,
  customNames,
  customIcons,
  cardSettings,
  getCardSettingsKey,
  getEntityImageUrl,
  getS,
  onOpenPerson,
  now,
  locale,
  t,
}) {
  const people = (ids || []).filter((id) => entities?.[id]);
  if (people.length === 0) return null;

  return (
    <section
      aria-label={t('people.title')}
      data-testid="people-card"
      className="w-full divide-y divide-[var(--glass-border)] rounded-[var(--card-border-radius)] border border-[var(--glass-border)] bg-[var(--card-bg)] px-4"
    >
      {people.map((id) => {
        const entity = entities[id];
        const headerSettings = cardSettings?.[getCardSettingsKey(id, 'header')] || {};
        const iconName = customIcons?.[id] || entity?.attributes?.icon;
        return (
          <PersonRow
            key={id}
            id={id}
            entity={entity}
            entities={entities}
            name={customNames?.[id] || entity?.attributes?.friendly_name || id}
            picture={getEntityImageUrl(entity?.attributes?.entity_picture)}
            useIcon={headerSettings.personDisplay === 'icon'}
            PersonIcon={(iconName && getIconComponent(iconName)) || User}
            statusText={getS(id)}
            now={now}
            locale={locale}
            onOpen={onOpenPerson}
            t={t}
          />
        );
      })}
    </section>
  );
}

export default memo(PeopleCard);
