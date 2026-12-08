import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomeTasksCard from '../components/cards/HomeTasksCard';
import { getDeviceRegistry, getEntityRegistry } from '../services/haClient';
import {
  batteryDeviceName,
  buildHomeTasks,
  snoozeTime,
  splitPartName,
  visibleHomeTasks,
} from '../utils/homeTasks';

vi.mock('../services/haClient', () => ({
  getEntityRegistry: vi.fn(),
  getDeviceRegistry: vi.fn(),
}));

const state = (entityId, value, attributes = {}) => ({
  entity_id: entityId,
  state: String(value),
  attributes: { friendly_name: entityId, ...attributes },
});
const battery = (id, name, pct) =>
  state(id, pct, { friendly_name: name, device_class: 'battery', unit_of_measurement: '%' });

const home = () => ({
  'sensor.kontor_tak_batteri': battery('sensor.kontor_tak_batteri', 'Kontor tak Batteri', 7),
  'sensor.bedroom_switch_batteri': battery(
    'sensor.bedroom_switch_batteri',
    'Bedroom switch Batteri',
    36
  ),
  'sensor.adams_iphone_battery_level': battery(
    'sensor.adams_iphone_battery_level',
    'Adams iPhone Battery Level',
    5
  ),
  'sensor.tab_battery_level': battery('sensor.tab_battery_level', 'Tab Battery level', 4),
  'sensor.ceed_ev_battery_level': battery(
    'sensor.ceed_ev_battery_level',
    'CEED EV-batterinivå',
    14
  ),
  'binary_sensor.ceed_ev_battery_plug': state('binary_sensor.ceed_ev_battery_plug', 'off'),
  'sensor.dammit_filtertid_kvar': state('sensor.dammit_filtertid_kvar', 107.5, {
    friendly_name: 'Dammit Återstående tid för filtret',
    unit_of_measurement: 'h',
  }),
  'sensor.dammit_huvudborste_tid_kvar': state('sensor.dammit_huvudborste_tid_kvar', 257.5, {
    friendly_name: 'Dammit Återstående tid för huvudborsten',
    unit_of_measurement: 'h',
  }),
  'binary_sensor.ceed_tire_pressure_all': state('binary_sensor.ceed_tire_pressure_all', 'on', {
    friendly_name: 'CEED Däcktryck',
    device_class: 'problem',
  }),
  'binary_sensor.ceed_brake_fluid_warning': state('binary_sensor.ceed_brake_fluid_warning', 'off', {
    device_class: 'problem',
  }),
  'update.home_assistant_core_update': state('update.home_assistant_core_update', 'on', {
    title: 'Home Assistant Core',
    installed_version: '2026.12.0',
    latest_version: '2026.12.1',
  }),
  'update.skipped': state('update.skipped', 'on', {
    title: 'Skippad',
    installed_version: '1',
    latest_version: '2',
    skipped_version: '2',
  }),
  'light.garderob': state('light.garderob', 'unavailable'),
  'sensor.garderob_temp': state('sensor.garderob_temp', 'unavailable'),
  'sensor.iphone_steps': state('sensor.iphone_steps', 'unavailable'),
});

const entityRegistry = [
  { entity_id: 'light.garderob', device_id: 'd-garderob' },
  { entity_id: 'sensor.garderob_temp', device_id: 'd-garderob' },
  { entity_id: 'sensor.iphone_steps', device_id: 'd-iphone' },
  { entity_id: 'sensor.adams_iphone_battery_level', device_id: 'd-iphone' },
];
const deviceRegistry = [
  { id: 'd-garderob', name: 'Sensor garderob', name_by_user: null },
  { id: 'd-iphone', name: 'Adams iPhone' },
];

describe('buildHomeTasks', () => {
  it('finds what needs doing, most pressing first', () => {
    const tasks = buildHomeTasks(home(), {
      entityRegistry,
      deviceRegistry,
      repairs: [{ domain: 'hue', issue_id: 'x', severity: 'warning', ignored: false }],
    });
    expect(tasks.map((task) => task.key)).toEqual([
      'problem:binary_sensor.ceed_tire_pressure_all',
      'battery:sensor.kontor_tak_batteri',
      'repairs:hue.x',
      'update:update.home_assistant_core_update:2026.12.1',
      'offline:d-garderob',
    ]);
    const byKind = Object.fromEntries(tasks.map((task) => [task.kind, task]));
    expect(byKind.battery.title.vars).toEqual({ name: 'Kontor tak' });
    expect(byKind.battery.urgent).toBe(true);
    // The car charges on its own schedule; a low charge is not a task.
    expect(byKind.car).toBeUndefined();
    // 107 h of cleaning left on the filter is months away.
    expect(byKind.part).toBeUndefined();
    expect(byKind.offline.title).toEqual({
      key: 'homeTasks.offlineOne',
      vars: { name: 'Sensor garderob' },
    });
  });

  it('skips devices labelled to ignore offline but still watches their batteries', () => {
    const entities = {
      'light.sofflampa': state('light.sofflampa', 'unavailable'),
      'sensor.stuga_kok_batteri': battery('sensor.stuga_kok_batteri', 'Kök Batteri', 12),
      'sensor.brandvarnare_batteristatus': state('sensor.brandvarnare_batteristatus', 'low', {
        friendly_name: 'Brandvarnare Batteristatus',
        device_class: 'enum',
        options: ['low', 'middle', 'high'],
      }),
    };
    const tasks = buildHomeTasks(entities, {
      entityRegistry: [
        { entity_id: 'light.sofflampa', device_id: 'd-soffa' },
        { entity_id: 'sensor.stuga_kok_batteri', device_id: 'd-kok' },
        { entity_id: 'sensor.brandvarnare_batteristatus', device_id: 'd-brand' },
      ],
      deviceRegistry: [
        { id: 'd-soffa', name: 'Sofflampa', labels: ['ignorera_offline'] },
        { id: 'd-kok', name: 'Kök', labels: ['ignorera_offline'] },
        { id: 'd-brand', name: 'Brandvarnare', labels: ['ignorera_offline'] },
      ],
    });
    expect(tasks.map((task) => task.key).sort()).toEqual([
      'battery:sensor.brandvarnare_batteristatus',
      'battery:sensor.stuga_kok_batteri',
    ]);
    const smoke = tasks.find((task) => task.entityId === 'sensor.brandvarnare_batteristatus');
    expect(smoke?.title.vars).toEqual({ name: 'Brandvarnare' });

    entities['sensor.brandvarnare_batteristatus'].state = 'middle';
    expect(buildHomeTasks(entities).map((task) => task.key)).toEqual([
      'battery:sensor.stuga_kok_batteri',
    ]);
  });

  it('leaves out hidden entities, and devices until the registries are read', () => {
    const entities = {
      ...home(),
      'binary_sensor.ceed_ev_battery_plug': state('binary_sensor.ceed_ev_battery_plug', 'on'),
    };
    const kinds = buildHomeTasks(entities).map((task) => task.kind);
    expect(kinds).not.toContain('car');
    expect(kinds).not.toContain('offline');

    const hidden = buildHomeTasks(home(), {
      entityRegistry: [
        ...entityRegistry,
        { entity_id: 'sensor.kontor_tak_batteri', hidden_by: 'user' },
      ],
      deviceRegistry,
    });
    expect(hidden.map((task) => task.kind)).not.toContain('battery');
  });

  it('shows vacuum parts in their last hours of cleaning', () => {
    const part = (id, name, hours) =>
      state(id, hours, { friendly_name: name, unit_of_measurement: 'h' });
    const tasks = buildHomeTasks({
      'sensor.dammit_filtertid_kvar': part(
        'sensor.dammit_filtertid_kvar',
        'Dammit Återstående tid för filtret',
        12.4
      ),
      'sensor.dammit_sidoborste_tid_kvar': part(
        'sensor.dammit_sidoborste_tid_kvar',
        'Dammit Återstående tid för sidoborsten',
        157
      ),
      'sensor.dammit_sensor_tid_kvar': part(
        'sensor.dammit_sensor_tid_kvar',
        'Dammit Återstående tid för sensorn',
        20
      ),
    });
    expect(tasks.map((task) => task.key)).toEqual(['part:sensor.dammit_filtertid_kvar']);
    expect(tasks[0].title.vars).toEqual({ device: 'Dammit', part: 'filtret' });
    expect(tasks[0].detail).toEqual({ key: 'homeTasks.left.usage', vars: { count: 12 } });
  });

  it('names things the way a person would', () => {
    expect(batteryDeviceName('Hall knapp Batteri')).toBe('Hall knapp');
    expect(batteryDeviceName('Door sensor Battery level')).toBe('Door sensor');
    expect(splitPartName('Robo Filter time left')).toEqual({ device: 'Robo', part: 'Filter' });
    const [clean] = buildHomeTasks({
      'sensor.dammit_sensor_tid_kvar': state('sensor.dammit_sensor_tid_kvar', 2, {
        friendly_name: 'Dammit Återstående tid för sensorn',
        unit_of_measurement: 'h',
      }),
    });
    expect(clean.title).toEqual({
      key: 'homeTasks.cleanPart',
      vars: { device: 'Dammit', part: 'sensorn' },
    });
  });

  it('keeps put-aside tasks out', () => {
    const tasks = buildHomeTasks(home());
    const visible = visibleHomeTasks(tasks, { 'battery:sensor.kontor_tak_batteri': 1 });
    expect(visible.map((task) => task.key)).not.toContain('battery:sensor.kontor_tak_batteri');
  });

  it('brings snoozed tasks back when their time is up', () => {
    const tasks = buildHomeTasks(home());
    const key = 'battery:sensor.kontor_tak_batteri';
    const snoozed = { [key]: { at: 1000, until: 5000 } };
    expect(visibleHomeTasks(tasks, snoozed, 4000).map((task) => task.key)).not.toContain(key);
    expect(visibleHomeTasks(tasks, snoozed, 5000).map((task) => task.key)).toContain(key);
  });

  it('snoozes until seven in the morning', () => {
    const evening = new Date(2026, 11, 31, 22, 15);
    expect(new Date(snoozeTime('tomorrow', evening))).toEqual(new Date(2027, 0, 1, 7));
    expect(new Date(snoozeTime('week', evening))).toEqual(new Date(2027, 0, 7, 7));
  });
});

const sv = {
  'homeTasks.title': 'Att ordna',
  'homeTasks.battery': 'Byt batteri i {name}',
  'homeTasks.percent': '{pct} %',
  'homeTasks.dismiss': 'Dölj {title}',
  'homeTasks.snoozeAsk': 'Dölj',
  'homeTasks.snoozeTomorrow': 'Till i morgon',
  'homeTasks.snoozeWeek': 'En vecka',
  'homeTasks.snoozeDone': 'Tills det är fixat',
  'homeTasks.update': 'Uppdatera {name}',
  'homeTasks.versions': '{from} → {to}',
};
const t = (key) => sv[key] || key;

describe('HomeTasksCard', () => {
  const conn = { sendMessagePromise: vi.fn().mockResolvedValue({ issues: [] }) };

  it('lists tasks and puts one aside', async () => {
    getEntityRegistry.mockResolvedValue(entityRegistry);
    getDeviceRegistry.mockResolvedValue(deviceRegistry);
    const onDismiss = vi.fn();
    render(
      <HomeTasksCard
        cardId="home_tasks"
        entities={home()}
        conn={conn}
        dismissed={{}}
        onDismiss={onDismiss}
        onPrune={vi.fn()}
        t={t}
      />
    );
    expect(screen.getByText('Byt batteri i Kontor tak')).toBeInTheDocument();
    expect(screen.getByText('2026.12.0 → 2026.12.1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dölj Byt batteri i Kontor tak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tills det är fixat' }));
    expect(onDismiss).toHaveBeenCalledWith('battery:sensor.kontor_tak_batteri', null);

    fireEvent.click(screen.getByRole('button', { name: 'Dölj Byt batteri i Kontor tak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Till i morgon' }));
    const until = onDismiss.mock.calls[1][1];
    expect(new Date(until).getHours()).toBe(7);
    expect(until).toBeGreaterThan(Date.now());
  });

  it('forgets put-aside tasks that are done, once everything is read', async () => {
    getEntityRegistry.mockResolvedValue(entityRegistry);
    getDeviceRegistry.mockResolvedValue(deviceRegistry);
    const onPrune = vi.fn();
    render(
      <HomeTasksCard
        cardId="home_tasks"
        entities={home()}
        conn={conn}
        dismissed={{ 'battery:sensor.gone': 1, 'battery:sensor.kontor_tak_batteri': 1 }}
        onPrune={onPrune}
        t={t}
      />
    );
    await waitFor(() => expect(onPrune).toHaveBeenCalledWith(['battery:sensor.gone']));
    expect(screen.queryByText('Byt batteri i Kontor tak')).not.toBeInTheDocument();
  });

  it('is not shown when there is nothing to do', () => {
    const { container } = render(
      <HomeTasksCard cardId="home_tasks" entities={{}} conn={null} dismissed={{}} t={t} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
