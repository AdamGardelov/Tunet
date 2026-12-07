import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CarCard from '../components/cards/CarCard';

vi.mock('../contexts', () => ({
  useConfig: () => ({ unitsMode: 'follow_ha' }),
  useHomeAssistantMeta: () => ({
    haConfig: { unit_system: { length: 'km' } },
  }),
}));

const baseProps = ({ size = 'small', entities } = {}) => ({
  cardId: 'car_card_ceed',
  dragProps: {},
  controls: null,
  cardStyle: {},
  entities: entities || {
    'sensor.ceed_battery': { state: '94', attributes: { unit_of_measurement: '%' } },
    'sensor.ceed_range': { state: '420', attributes: { unit_of_measurement: 'km' } },
  },
  editMode: false,
  cardSettings: {
    'home::car_card_ceed': {
      size,
      batteryId: 'sensor.ceed_battery',
      rangeId: 'sensor.ceed_range',
    },
  },
  settingsKey: 'home::car_card_ceed',
  customNames: { car_card_ceed: 'Ceed' },
  customIcons: {},
  getS: vi.fn(),
  getEntityImageUrl: vi.fn(),
  onOpen: vi.fn(),
  isMobile: true,
  t: (key) => ({ 'status.unavailable': 'Otillgänglig', 'car.defaultName': 'Bil' })[key] || key,
});

describe('CarCard availability', () => {
  it('keeps an unavailable car visible but prevents opening its controls', () => {
    const props = baseProps({
      entities: {
        'sensor.ceed_battery': { state: 'unavailable', attributes: {} },
        'sensor.ceed_range': { state: 'unavailable', attributes: {} },
      },
    });
    render(<CarCard {...props} />);

    const card = screen.getByRole('button', { name: /Ceed.*Otillgänglig/i });
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(card).toHaveAttribute('tabindex', '-1');
    fireEvent.click(card);
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it('opens the car controls when at least one mapped entity is available', () => {
    const props = baseProps();
    render(<CarCard {...props} />);

    const card = screen.getByRole('button', { name: /Ceed.*94%/i });
    fireEvent.click(card);
    expect(props.onOpen).toHaveBeenCalledOnce();
  });
});

describe('CarCard compact summary', () => {
  const phevProps = (overrides = {}) => {
    const props = baseProps({
      entities: {
        'sensor.ceed_battery': { state: '14', attributes: { unit_of_measurement: '%' } },
        'sensor.ceed_range': { state: '0', attributes: { unit_of_measurement: 'km' } },
        'sensor.ceed_fuel_range': { state: '190', attributes: { unit_of_measurement: 'km' } },
        'lock.ceed': { state: 'locked', attributes: {} },
        'device_tracker.ceed': { state: 'home', attributes: {} },
        'sensor.ceed_updated': { state: '2026-12-07T13:26:00+00:00', attributes: {} },
        ...overrides,
      },
    });
    props.cardSettings['home::car_card_ceed'] = {
      ...props.cardSettings['home::car_card_ceed'],
      fuelLevelId: 'sensor.ceed_fuel_range',
      lockId: 'lock.ceed',
      locationId: 'device_tracker.ceed',
      lastUpdatedId: 'sensor.ceed_updated',
    };
    props.getS = vi.fn((id) => (id === 'device_tracker.ceed' ? 'Hemma' : ''));
    props.t = (key) =>
      ({ 'car.locked': 'Låst', 'car.unlocked': 'Olåst', 'car.defaultName': 'Bil' })[key] || key;
    return props;
  };

  it('shows electric charge, fuel range, location and update time', () => {
    render(<CarCard {...phevProps()} />);
    expect(screen.getByText('14%')).toBeInTheDocument();
    expect(screen.getByText(/190 km/)).toBeInTheDocument();
    expect(screen.getByText('Hemma')).toBeInTheDocument();
    expect(screen.getByLabelText('Låst')).toBeInTheDocument();
    expect(screen.queryByText('Olåst')).not.toBeInTheDocument();
    const time = new Date('2026-12-07T13:26:00+00:00').toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    expect(screen.getByText(new RegExp(time))).toBeInTheDocument();
  });

  it('warns when the car is unlocked', () => {
    render(<CarCard {...phevProps({ 'lock.ceed': { state: 'unlocked', attributes: {} } })} />);
    expect(screen.getByText('Olåst')).toBeInTheDocument();
  });
});
