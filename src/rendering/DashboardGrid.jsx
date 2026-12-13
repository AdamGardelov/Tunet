import { lazy, Suspense } from 'react';
import { LayoutGrid, Plus, UserCircle2 } from '../icons';
import CardErrorBoundary from '../components/ui/CardErrorBoundary';
import { formatDuration } from '../utils';

const MediaPage = lazy(() => import('../components/pages/MediaPage'));
const LightsPage = lazy(() => import('../components/pages/LightsPage'));
const BatteryPage = lazy(() => import('../components/pages/BatteryPage'));
const RoomExplorerPage = lazy(() => import('../components/pages/RoomExplorerPage'));
const VacuumPage = lazy(() => import('../components/pages/VacuumPage'));

const pageFallback = <div className="page-transition min-h-[40vh]" aria-hidden="true" />;
const MOBILE_HIDDEN_CARD_PREFIXES = [
  'calendar_card_',
  'weather_temp_',
  'media_player.',
  'media_group_',
  'sonos_group_',
];

export const isCardHiddenOnMobile = (cardId) =>
  MOBILE_HIDDEN_CARD_PREFIXES.some((prefix) => cardId.startsWith(prefix));

export const sortCardPlacements = (items, isMobile) =>
  [...items].sort((a, b) => {
    if (isMobile) {
      const mobilePriority = (id) => {
        if (id.startsWith('action_button_')) return 0;
        if (id.startsWith('camera_presets_')) return 1;
        if (id.startsWith('quick_controls_')) return 2;
        if (id.startsWith('favorite_lights')) return 2;
        // Laundry shows only while a machine runs; it sits right above the cat card.
        if (id.startsWith('laundry')) return 3;
        if (id.startsWith('medication_card_')) return 3;
        // The electricity price sits with the cat card, in their page order.
        if (id.startsWith('nordpool_card_')) return 3;
        if (id.startsWith('vacuum.')) return 5;
        return 4;
      };
      const priorityDifference = mobilePriority(a.id) - mobilePriority(b.id);
      if (priorityDifference !== 0) return priorityDifference;
    }
    if (a.placement.row !== b.placement.row) return a.placement.row - b.placement.row;
    return a.placement.col - b.placement.col;
  });

export default function DashboardGrid({ page, media, grid, cards, actions, t }) {
  const {
    activePage,
    pagesConfig,
    pageSettings,
    editMode,
    isMediaPage,
    isSonosPage,
    isLightsPage,
    isBatteryPage,
    isRoomExplorerPage,
  } = page;
  const {
    entities,
    conn,
    isSonosActive,
    activeMediaId,
    setActiveMediaId,
    getA,
    getEntityImageUrl,
    callService,
    savePageSetting,
  } = media;
  const { gridLayout, isMobile, gridGapV, gridGapH, gridColCount, isCompactCards, cardScale } =
    grid;
  const { cardSettings, getCardSettingsKey, hiddenCards, isCardHiddenByLogic, renderCard } = cards;
  const { setShowAddCardModal, setConfigTab, setShowConfigModal } = actions;

  if (isMediaPage(activePage)) {
    return (
      <div key={activePage} className="page-transition">
        <Suspense fallback={pageFallback}>
          <MediaPage
            pageId={activePage}
            entities={entities}
            conn={conn}
            pageSettings={pageSettings}
            editMode={editMode}
            isSonosActive={isSonosActive}
            activeMediaId={activeMediaId}
            setActiveMediaId={setActiveMediaId}
            getA={getA}
            getEntityImageUrl={getEntityImageUrl}
            callService={callService}
            savePageSetting={savePageSetting}
            formatDuration={formatDuration}
            t={t}
            mode="media"
          />
        </Suspense>
      </div>
    );
  }

  if (isSonosPage(activePage)) {
    return (
      <div key={activePage} className="page-transition">
        <Suspense fallback={pageFallback}>
          <MediaPage
            pageId={activePage}
            entities={entities}
            conn={conn}
            pageSettings={pageSettings}
            editMode={editMode}
            isSonosActive={isSonosActive}
            activeMediaId={activeMediaId}
            setActiveMediaId={setActiveMediaId}
            getA={getA}
            getEntityImageUrl={getEntityImageUrl}
            callService={callService}
            savePageSetting={savePageSetting}
            formatDuration={formatDuration}
            t={t}
            mode="sonos"
          />
        </Suspense>
      </div>
    );
  }

  if (isLightsPage(activePage)) {
    return (
      <div key={activePage} className="page-transition">
        <Suspense fallback={pageFallback}>
          <LightsPage
            entities={entities}
            callService={callService}
            conn={conn}
            pageSettings={pageSettings}
            pageId={activePage}
            savePageSetting={savePageSetting}
            t={t}
          />
        </Suspense>
      </div>
    );
  }

  if (isBatteryPage(activePage)) {
    return (
      <div key={activePage} className="page-transition">
        <Suspense fallback={pageFallback}>
          <BatteryPage
            entities={entities}
            conn={conn}
            pageSettings={pageSettings}
            pageId={activePage}
            savePageSetting={savePageSetting}
            t={t}
          />
        </Suspense>
      </div>
    );
  }

  if (isRoomExplorerPage(activePage)) {
    return (
      <div key={activePage} className="page-transition">
        <Suspense fallback={pageFallback}>
          <RoomExplorerPage
            entities={entities}
            callService={callService}
            conn={conn}
            pageSettings={pageSettings}
            pageId={activePage}
            savePageSetting={savePageSetting}
            t={t}
          />
        </Suspense>
      </div>
    );
  }

  if (activePage === 'dammsugare' && !editMode) {
    const vacuumId = (pagesConfig[activePage] || []).find((id) => id.startsWith('vacuum.'));
    if (vacuumId) {
      return (
        <div key={activePage} className="page-transition">
          <Suspense fallback={pageFallback}>
            <VacuumPage
              vacuumId={vacuumId}
              entities={entities}
              conn={conn}
              callService={callService}
              getEntityImageUrl={getEntityImageUrl}
            />
          </Suspense>
        </div>
      );
    }
  }

  const placedCards = sortCardPlacements(
    (pagesConfig[activePage] || [])
      .map((id) => ({ id, placement: gridLayout[id] }))
      .filter(({ id, placement }) => placement && !(isMobile && isCardHiddenOnMobile(id))),
    isMobile
  );
  const hasVisiblePlacement = placedCards.length > 0;
  const cardIndexMap = new Map((pagesConfig[activePage] || []).map((id, index) => [id, index]));
  const scaleFactor = (cardScale || 100) / 100;
  const needsScale = scaleFactor !== 1;
  if (!hasVisiblePlacement) {
    const allPages = pagesConfig.pages || [];
    const totalCards =
      allPages.reduce((sum, p) => sum + (pagesConfig[p] || []).length, 0) +
      (pagesConfig.header || []).length;

    return (
      <div
        key={`${activePage}-empty`}
        className="animate-in fade-in zoom-in flex min-h-[60vh] flex-col items-center justify-center p-8 text-center font-sans opacity-90 duration-500"
      >
        <div className="mb-6 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] p-5 shadow-lg shadow-black/5">
          <LayoutGrid className="h-12 w-12 text-[var(--text-primary)] opacity-80" />
        </div>

        <h2 className="mb-3 text-3xl font-light tracking-tight text-[var(--text-primary)] uppercase">
          {t('welcome.title')}
        </h2>
        <p className="mb-8 max-w-md text-lg leading-relaxed text-[var(--text-secondary)]">
          {t('welcome.subtitle')}
        </p>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            onClick={() => setShowAddCardModal(true)}
            className="flex items-center gap-3 rounded-2xl bg-[var(--accent-color)] px-8 py-4 text-sm font-bold tracking-widest text-white uppercase shadow-lg transition-all duration-200 hover:bg-[var(--accent-color)] active:scale-95"
          >
            <Plus className="h-5 w-5" />
            {t('welcome.addCard')}
          </button>
          {totalCards > 0 ? null : (
            <button
              onClick={() => {
                setConfigTab('profiles');
                setShowConfigModal(true);
              }}
              className="flex items-center gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-8 py-4 text-sm font-bold tracking-widest text-[var(--text-primary)] uppercase shadow-lg transition-all duration-200 hover:bg-[var(--glass-bg-hover)] active:scale-95"
            >
              <UserCircle2 className="h-5 w-5" />
              {t('welcome.restoreProfile')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      key={activePage}
      className="page-transition grid items-start font-sans"
      style={{
        gap: `calc(${gridGapV}px * var(--density-gap-scale, 1)) calc(${gridGapH}px * var(--density-gap-scale, 1))`,
        gridAutoRows: 'auto',
        gridTemplateColumns: `repeat(${gridColCount}, minmax(0, 1fr))`,
      }}
    >
      {placedCards.map(({ id }) => {
        const index = cardIndexMap.get(id) ?? -1;
        const placement = gridLayout[id];
        const isCalendarCard = id.startsWith('calendar_card_');
        const isTodoCard = id.startsWith('todo_card_');
        const isLargeCard = isCalendarCard || isTodoCard;
        const sizeSetting = isLargeCard
          ? cardSettings[getCardSettingsKey(id)]?.size || cardSettings[id]?.size
          : null;
        const forcedSpan = isLargeCard
          ? sizeSetting === 'small'
            ? 1
            : sizeSetting === 'medium'
              ? 2
              : 4
          : placement?.span;
        const settingsKey = getCardSettingsKey(id);
        const settings = cardSettings[settingsKey] || cardSettings[id] || {};
        const heading = cardSettings[settingsKey]?.heading;
        const colSpan = placement?.colSpan || 1;
        const isSpacerCard = id.startsWith('spacer_card_');

        if (!editMode && (hiddenCards.includes(id) || isCardHiddenByLogic(id))) return null;

        const cardContent = renderCard(id, index);
        if (!cardContent) return null;

        const gapPx = gridGapV;
        const baseRowPx = isMobile ? 82 : 100;
        const rowPx = baseRowPx * scaleFactor;
        let cardHeight;
        if (
          id.startsWith('spacer_card_') &&
          Number.isFinite(Number(settings.heightPx)) &&
          Number(settings.heightPx) > 0
        ) {
          cardHeight = Math.max(40, Math.min(420, Number(settings.heightPx) * scaleFactor));
        } else if (isLargeCard && sizeSetting !== 'small' && sizeSetting !== 'medium') {
          cardHeight = 4 * rowPx + 3 * gapPx;
        } else {
          cardHeight = forcedSpan * rowPx + Math.max(0, forcedSpan - 1) * gapPx;
        }

        // The camera card (header + one row of tiles), action rows and the
        // favourite lamps, the home tasks, the laundry, the humidity heating and the plants size themselves to their content.
        const autoHeight =
          id.startsWith('camera_presets_') ||
          id.startsWith('action_button_') ||
          id.startsWith('favorite_lights') ||
          id.startsWith('home_tasks') ||
          id.startsWith('laundry') ||
          id.startsWith('humidity_heat') ||
          id.startsWith('plants') ||
          (id.startsWith('room_card_') && settings?.layout === 'controls') ||
          id.startsWith('energy_month');
        // The cat card keeps its usual height but may grow (litter box row).
        const growsFromBase =
          id.startsWith('medication_card_') ||
          (id.startsWith('nordpool_card_') &&
            Array.isArray(settings?.runSuggestions) &&
            settings.runSuggestions.length > 0);

        return (
          <div
            key={id}
            data-dashboard-card={id}
            className={`relative ${isCompactCards || isMobile ? 'card-compact' : ''}`}
            style={{
              gridRowStart: isMobile ? undefined : placement.row,
              gridColumnStart: isMobile ? undefined : placement.col,
              gridRowEnd: `span ${forcedSpan}`,
              gridColumnEnd: colSpan > 1 ? `span ${colSpan}` : undefined,
              height: autoHeight || growsFromBase ? undefined : `${cardHeight}px`,
              // Fixed height would clip it, a percentage height can stick in
              // Safari: the card itself keeps this as its minimum instead.
              ...(growsFromBase ? { height: 'auto', '--card-base-height': `${cardHeight}px` } : {}),
            }}
          >
            {heading && !isSpacerCard && (
              <div className="absolute -top-4 left-2 text-[10px] font-bold tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                {heading}
              </div>
            )}
            <div
              className="h-full overflow-hidden"
              style={
                needsScale
                  ? {
                      fontSize: `${scaleFactor}em`,
                    }
                  : undefined
              }
            >
              <CardErrorBoundary cardId={id} t={t}>
                {cardContent}
              </CardErrorBoundary>
            </div>
          </div>
        );
      })}
    </div>
  );
}
