import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RANK, daylight, fitting, isActive, isInFront, lightOn, readHome, schema, tapAction } from '../src/logic.js';

const example = JSON.parse(readFileSync(new URL('../custom_components/floor_plan_3d/www/example-home.json', import.meta.url)));
const s = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes });

test('the example home is read complete', () => {
  const home = readHome(example);
  for (const k of ['rooms', 'walls', 'furniture', 'lights', 'devices']) assert.equal(home[k].length, example[k].length, k);
  assert.equal(home.rooms.find(r => r.id === 'bathroom').dark, true);
});

test('what cannot be drawn is left out', () => {
  const home = readHome({ rooms: [{ id: 'a', area: [0, 0, 3, 3] }, { id: 'b', area: [0, 0, -1, 3] }, null], walls: [{ from: [0] }], furniture: [{ area: [0, 0, 1, 1] }], lights: [{ id: 'x', room: 'a', at: [1, 1, 2], color: 'red' }, { id: 'x', room: 'a', at: [1, 1, 2] }, { id: 'y', room: 'no', at: [1, 1, 2] }, { id: '__proto__', room: 'a', at: [1, 1, 2] }], devices: 'no' });
  assert.deepEqual([home.rooms.length, home.walls.length, home.furniture.length, home.lights.length, home.devices.length], [1, 0, 0, 1, 0]);
  assert.equal(home.lights[0].color, '#ffbe73');
  for (const bad of [null, [], {}, { rooms: [] }, { rooms: 'a' }]) assert.throws(() => readHome(bad));
});

test('rooms with a common light are open to each other', () => {
  const home = readHome({ rooms: ['a', 'b', 'c'].map((id, i) => ({ id, area: [i, 0, 1, 1] })), lights: [{ id: 'l', room: ['a', 'b'], at: [0, 0, 0] }], devices: [{ id: 'd', room: 'a', at: [0, 0, 0] }, { id: 'e', room: 'c', at: [0, 0, 0] }] });
  assert.deepEqual(home.devices.map(d => d.rooms), [['a', 'b'], ['c']]);
  assert.deepEqual([home.devices[0].end, home.devices[0].strength], [[0, 0, 0], 0.35]);
});

test('a tap only changes lights', () => {
  for (const e of ['light.a', 'switch.a', 'input_boolean.a']) assert.equal(tapAction(true, e), 'toggle');
  for (const e of ['lock.a', 'cover.a', 'alarm_control_panel.a', 'script.a', 'climate.a', undefined]) assert.equal(tapAction(true, e), 'more-info');
  for (const e of ['light.a', 'switch.a', 'lock.a']) assert.equal(tapAction(false, e), 'more-info');
});

test('which devices are working', () => {
  for (const x of [s('climate.a', 'cool', { hvac_action: 'cooling' }), s('climate.a', 'cool'), s('lock.a', 'unlocked'), s('cover.a', 'open'), s('binary_sensor.a', 'on'), s('vacuum.a', 'cleaning'), s('sensor.a', '6', { unit_of_measurement: 'W' }), s('sensor.a', '0.2', { unit_of_measurement: 'kW' }), s('sensor.a', 'running')]) assert.equal(isActive(x), true, JSON.stringify(x));
  for (const x of [undefined, s('climate.a', 'cool', { hvac_action: 'idle' }), s('climate.a', 'off'), s('sensor.a', 'power_off'), s('sensor.a', 'Normal'), s('lock.a', 'locked'), s('binary_sensor.a', 'unavailable'), s('vacuum.a', 'docked'), s('sensor.a', '3', { unit_of_measurement: 'W' }), s('sensor.a', '22.5', { unit_of_measurement: '°C' }), s('sensor.a', 'unknown', { unit_of_measurement: 'W' })]) assert.equal(isActive(x), false, JSON.stringify(x));
});

test('points that do not fit are hidden, the least important first', () => {
  const p = (x, rank) => ({ x, y: 0, rank, width: 28, height: 28 });
  assert.deepEqual(fitting([p(0, RANK.quiet), p(10, RANK.light), p(20, RANK.on)]), [false, false, true]);
  assert.deepEqual(fitting([p(0, RANK.light), p(38, RANK.value), p(80, RANK.quiet)]), [true, true, false]);
  assert.deepEqual(fitting([p(0, RANK.quiet), p(44, RANK.quiet)]), [true, true]);
  assert.deepEqual(fitting([p(0, RANK.light), p(35, RANK.light)]), [true, false]);
  assert.deepEqual(fitting([]), []);
});

test('color and strength of a light', () => {
  const light = { color: '#ff0000' };
  assert.equal(lightOn(s('light.a', 'off'), light), null);
  assert.equal(lightOn(undefined, light), null);
  assert.deepEqual(lightOn(s('switch.a', 'on'), light), { color: [1, 0, 0], strength: 1 });
  assert.deepEqual(lightOn(s('light.a', 'on', { rgb_color: [0, 255, 0], brightness: 255 }), light).color, [0, 1, 0]);
  assert.ok(lightOn(s('light.a', 'on', { brightness: 10 }), light).strength < 0.3);
});

test('daylight', () => {
  assert.equal(daylight(s('sun.sun', 'above_horizon', { elevation: 40 })), 1);
  assert.equal(daylight(s('sun.sun', 'below_horizon', { elevation: -20 })), 0);
  assert.equal(daylight(undefined), 1);
  assert.equal(daylight(s('sun.sun', 'above_horizon', { elevation: 40 }), s('sensor.l', '0')), 0);
  assert.equal(daylight(s('sun.sun', 'above_horizon', { elevation: 40 }), s('sensor.l', 'unavailable')), 1);
});

test('only the outer walls in front are lowered', () => {
  const rooms = [{ area: [0, 0, 4, 4] }], south = { from: [0, 4], to: [4, 4] }, north = { from: [0, 0], to: [4, 0] }, middle = { from: [0, 2], to: [4, 2] };
  assert.deepEqual([south, north, middle].map(w => isInFront(w, rooms, 0)), [true, false, false]);
  assert.deepEqual([south, north, middle].map(w => isInFront(w, rooms, Math.PI)), [false, true, false]);
});

test('the form has one entity for each point', () => {
  const form = schema(readHome(example), true), points = form.schema.flatMap(g => g.schema ?? []);
  assert.equal(points.length, example.lights.length + example.devices.length);
  assert.equal(form.computeLabel(points[0]), 'Living room light');
});
