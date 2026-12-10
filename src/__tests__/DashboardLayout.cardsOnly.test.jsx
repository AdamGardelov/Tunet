import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardLayout from '../layouts/DashboardLayout';

vi.mock('../contexts', () => ({
  useConfig: () => ({ language: 'sv' }),
}));

vi.mock('../layouts/Header', () => ({
  default: ({ children }) => <header data-testid="dashboard-header">{children}</header>,
}));

vi.mock('../layouts/StatusBar', () => ({
  default: () => <div data-testid="status-bar" />,
}));

vi.mock('../layouts/BackgroundLayer', () => ({
  default: () => <div data-testid="background-layer" />,
}));

vi.mock('../layouts/ConnectionBanner', () => ({
  default: () => <div data-testid="connection-banner" />,
}));

vi.mock('../layouts/DragOverlaySVG', () => ({
  default: () => <div data-testid="drag-overlay" />,
}));

vi.mock('../layouts/EditToolbar', () => ({
  default: ({ showSettingsMenu }) => (
    <div data-settings-visible={String(showSettingsMenu)} data-testid="edit-toolbar" />
  ),
}));

vi.mock('../layouts/SettingsMenuControl', () => ({
  default: ({ isMobile, floating }) => (
    <div
      data-floating={String(floating)}
      data-mobile={String(isMobile)}
      data-testid="settings-menu-control"
    />
  ),
}));

vi.mock('../components', () => ({
  PageNavigation: ({ variant = 'top' }) => (
    <nav data-testid={variant === 'bottom' ? 'bottom-page-navigation' : 'page-navigation'} />
  ),
}));

vi.mock('../rendering/DashboardGrid', () => ({
  default: () => (
    <section data-testid="dashboard-grid">
      <div data-dashboard-card="card-1" data-testid="dashboard-card" />
    </section>
  ),
}));

vi.mock('../components/ui/PinLockModal', () => ({
  default: () => <div data-testid="pin-lock-modal" />,
}));

const baseProps = {
  resolvedAppFontFamily: 'Inter, sans-serif',
  editMode: false,
  draggingId: null,
  touchPath: null,
  isMobile: false,
  gridColCount: 3,
  dynamicGridColumns: true,
  isCompactCards: false,
  now: new Date('2026-01-01T00:00:00Z'),
  resolvedHeaderTitle: 'Home',
  headerScale: 1,
  headerSettings: { showTitle: true, showClock: true, showDate: true },
  setShowHeaderEditModal: vi.fn(),
  t: (key) => key,
  sectionSpacing: { headerToStatus: 0, statusToNav: 0, navToGrid: 24 },
  cardsOnlyMode: false,
  updateCardsOnlyMode: vi.fn(),
  pagesConfig: { header: [] },
  pageSettings: {},
  personStatus: vi.fn(),
  requestSettingsAccess: vi.fn((callback) => callback()),
  setAddCardTargetPage: vi.fn(),
  setShowAddCardModal: vi.fn(),
  setConfigTab: vi.fn(),
  isSonosActive: vi.fn(() => false),
  isMediaActive: vi.fn(() => false),
  getA: vi.fn(),
  getEntityImageUrl: vi.fn(),
  pages: [{ id: 'home', label: 'Home' }],
  activePage: 'home',
  setActivePage: vi.fn(),
  setEditingPage: vi.fn(),
  guardedSetEditMode: vi.fn(),
  guardedSetShowAddCardModal: vi.fn(),
  guardedSetShowConfigModal: vi.fn(),
  guardedSetShowThemeSidebar: vi.fn(),
  guardedSetShowLayoutSidebar: vi.fn(),
  guardedSetShowHeaderEditModal: vi.fn(),
  connected: true,
  updateCount: 0,
  dashboardGridPage: {},
  dashboardGridMedia: {},
  dashboardGridGrid: {},
  dashboardGridCards: {},
  dashboardGridActions: {},
  showPinLockModal: false,
  closePinLockModal: vi.fn(),
  handlePinSubmit: vi.fn(),
  pinLockError: '',
};

function renderLayout(overrides = {}) {
  return render(<DashboardLayout {...baseProps} {...overrides} />);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('DashboardLayout cards-only mode', () => {
  it('renders dashboard chrome by default', () => {
    renderLayout();

    expect(screen.getByTestId('dashboard-header')).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toBeInTheDocument();
    expect(screen.getByTestId('page-navigation')).toBeInTheDocument();
    expect(screen.getByTestId('edit-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-grid')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-menu-control')).not.toBeInTheDocument();
    expect(screen.getByTestId('edit-toolbar')).toHaveAttribute('data-settings-visible', 'true');
  });

  it('puts the mobile settings menu in the header and the pages in a bottom bar', () => {
    renderLayout({ isMobile: true });

    expect(screen.getByTestId('settings-menu-control')).toHaveAttribute('data-mobile', 'true');
    expect(screen.getByTestId('settings-menu-control')).not.toHaveAttribute(
      'data-floating',
      'true'
    );
    expect(screen.getByTestId('bottom-page-navigation')).toBeInTheDocument();
    expect(screen.queryByTestId('page-navigation')).not.toBeInTheDocument();
    expect(screen.queryByTestId('edit-toolbar')).not.toBeInTheDocument();
  });

  it('shows the date and the page title at the top on mobile', () => {
    renderLayout({
      isMobile: true,
      now: new Date('2026-10-16T08:00:00'),
      pageSettings: { home: { label: 'HEM' } },
    });

    const header = screen.getByTestId('mobile-page-header');
    expect(header).toHaveTextContent('Fredag 16 oktober');
    expect(screen.getByRole('heading', { name: 'Hem' })).toBeInTheDocument();
  });

  it('uses a floating Done control and top page pills while editing on mobile', () => {
    renderLayout({ isMobile: true, editMode: true });

    expect(screen.getByTestId('settings-menu-control')).toHaveAttribute('data-floating', 'true');
    expect(screen.getByTestId('page-navigation')).toBeInTheDocument();
    expect(screen.queryByTestId('bottom-page-navigation')).not.toBeInTheDocument();
  });

  it('adds bottom clearance only on mobile', () => {
    const { rerender } = renderLayout({ isMobile: true });

    expect(screen.getByRole('main', { name: 'Dashboard' }).style.paddingBottom).toBe(
      'calc(9rem + env(safe-area-inset-bottom))'
    );

    rerender(<DashboardLayout {...baseProps} isMobile={false} />);

    expect(screen.getByRole('main', { name: 'Dashboard' }).style.paddingBottom).toBe('');
  });

  it('hides normal chrome but keeps cards and recovery surfaces available', () => {
    renderLayout({ cardsOnlyMode: true });

    expect(screen.queryByTestId('dashboard-header')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-navigation')).not.toBeInTheDocument();
    expect(screen.queryByTestId('edit-toolbar')).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard-grid')).toBeInTheDocument();
    expect(screen.getByTestId('connection-banner')).toBeInTheDocument();
  });

  it('exits cards-only mode with Escape', () => {
    const updateCardsOnlyMode = vi.fn();

    renderLayout({ cardsOnlyMode: true, updateCardsOnlyMode });
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(updateCardsOnlyMode).toHaveBeenCalledWith(false);
  });

  it('exits cards-only mode after a long press outside cards', () => {
    vi.useFakeTimers();
    const updateCardsOnlyMode = vi.fn();

    renderLayout({ cardsOnlyMode: true, updateCardsOnlyMode });

    fireEvent.pointerDown(screen.getByRole('main', { name: 'Dashboard' }), { button: 0 });
    act(() => vi.advanceTimersByTime(999));
    expect(updateCardsOnlyMode).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(updateCardsOnlyMode).toHaveBeenCalledWith(false);
  });

  it('does not exit cards-only mode when long-pressing a card', () => {
    vi.useFakeTimers();
    const updateCardsOnlyMode = vi.fn();

    renderLayout({ cardsOnlyMode: true, updateCardsOnlyMode });

    fireEvent.pointerDown(screen.getByTestId('dashboard-card'), { button: 0 });
    act(() => vi.advanceTimersByTime(1000));

    expect(updateCardsOnlyMode).not.toHaveBeenCalled();
  });
});

describe('DashboardLayout people on the phone', () => {
  const people = {
    pagesConfig: { header: ['person.adam', 'person.emma'] },
    personStatus: (id) => <span data-testid="person-chip" key={id} />,
    peopleCard: (ids) => <section data-testid="people-card" data-ids={ids.join(',')} />,
  };

  it('shows one people card instead of the chips on the phone', () => {
    renderLayout({ isMobile: true, ...people });
    expect(screen.getByTestId('people-card')).toHaveAttribute(
      'data-ids',
      'person.adam,person.emma'
    );
    expect(screen.queryByTestId('person-chip')).not.toBeInTheDocument();
  });

  it('shows the people card on the home page only', () => {
    renderLayout({ isMobile: true, activePage: 'lights', ...people });
    expect(screen.queryByTestId('people-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('person-chip')).not.toBeInTheDocument();
  });

  it('keeps the chips on larger screens and while arranging', () => {
    const { unmount } = renderLayout({ ...people });
    expect(screen.getAllByTestId('person-chip')).toHaveLength(2);
    expect(screen.queryByTestId('people-card')).not.toBeInTheDocument();
    unmount();
    renderLayout({ isMobile: true, editMode: true, ...people });
    expect(screen.getAllByTestId('person-chip')).toHaveLength(2);
    expect(screen.queryByTestId('people-card')).not.toBeInTheDocument();
  });
});
