import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatDistance,
  formatEtaCountdown,
  formatSpeed,
  headingLabel,
  inferStopCategory,
} from '../src/lib/geo.ts';
import { deduplicateVehicles } from '../src/lib/vehicles.ts';
import type { Vehicle } from '../src/models/transit.ts';

test('formatDistance handles metric and imperial units', () => {
  assert.equal(formatDistance(420, 'metric'), '400 m');
  assert.equal(formatDistance(2400, 'metric'), '2.4 km');
  assert.equal(formatDistance(1609.344, 'imperial'), '1.0 mi');
});

test('formatSpeed formats m/s into km/h or mph', () => {
  assert.equal(formatSpeed(undefined, 'metric'), null);
  assert.equal(formatSpeed(10, 'metric'), '36 km/h');
  assert.equal(formatSpeed(10, 'imperial'), '22 mph');
});

test('formatEtaCountdown returns readable countdown strings', () => {
  const now = 1_700_000_000;
  assert.equal(formatEtaCountdown(null, now), '—');
  assert.equal(formatEtaCountdown(now + 20, now), 'Due now');
  assert.equal(formatEtaCountdown(now + 420, now), 'in 7 min');
  assert.equal(formatEtaCountdown(now + 5400, now), 'in 1h 30m');
});

test('inferStopCategory classifies real APSRTC bus stands and stations', () => {
  assert.equal(inferStopCategory('Pnbs'), 'bus_stand');
  assert.equal(inferStopCategory('Rjy Hi-Tech Bus Stand'), 'bus_stand');
  assert.equal(inferStopCategory('Guntur Bs'), 'bus_stand');
  assert.equal(inferStopCategory('Vijayawada Railway Station'), 'railway');
  assert.equal(inferStopCategory('Visakhapatnam International Airport'), 'airport');
  assert.equal(inferStopCategory('Benz Circle'), 'stop');
});

test('headingLabel maps bearings to compass directions', () => {
  assert.equal(headingLabel(0), 'north');
  assert.equal(headingLabel(90), 'east');
  assert.equal(headingLabel(225), 'south-west');
});

test('deduplicateVehicles keeps the newest report for the same bus plate', () => {
  const older: Vehicle = {
    id: '28112026_H015_1_MARKAPURAM',
    routeId: 'r1',
    label: 'AP40Z0855',
    latitude: 16.1,
    longitude: 80.1,
    bearing: 90,
    updatedAt: 1000,
    state: 'live',
    source: 'apsrtc-gps',
    tripMatched: true,
  };
  const newer: Vehicle = {
    id: '28112026_H015_2_MARKAPURAM',
    routeId: 'r1',
    label: 'ap40z0855',
    latitude: 16.2,
    longitude: 80.2,
    bearing: 95,
    updatedAt: 1080,
    state: 'live',
    source: 'apsrtc-gps',
    tripMatched: true,
  };
  const deduped = deduplicateVehicles([older, newer]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0]?.id, '28112026_H015_2_MARKAPURAM');
  assert.equal(deduped[0]?.latitude, 16.2);
});

