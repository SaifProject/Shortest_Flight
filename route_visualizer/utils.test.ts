import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUndirectedEdges,
  filterAirports,
  formatCoordinate,
  formatDistance,
  formatRouteChainSummary,
  projectNetworkNodes,
  validateRoutePair,
} from './utils.js';

const SAMPLE_AIRPORTS = [
  { code: 'DAC', name: 'Dhaka', latitude: 23.8433, longitude: 90.3978 },
  { code: 'CGP', name: 'Chattogram', latitude: 22.2496, longitude: 91.8133 },
  { code: 'CXB', name: "Cox's Bazar", latitude: 21.4575, longitude: 91.9633 },
];

test('filterAirports matches by airport code or name case-insensitively', () => {
  assert.equal(filterAirports(SAMPLE_AIRPORTS, '').length, 3);
  assert.deepEqual(
    filterAirports(SAMPLE_AIRPORTS, 'dac').map((a) => a.code),
    ['DAC']
  );
  assert.deepEqual(
    filterAirports(SAMPLE_AIRPORTS, 'chattogram').map((a) => a.code),
    ['CGP']
  );
  assert.equal(filterAirports(SAMPLE_AIRPORTS, 'XYZ').length, 0);
});

test('formatDistance handles valid numbers and INF/null values cleanly', () => {
  assert.equal(formatDistance(228.89, 1), '228.9');
  assert.equal(formatDistance(310.13, 2), '310.13');
  assert.equal(formatDistance(0, 1), '0.0');
  assert.equal(formatDistance(null, 1, 'INF'), 'INF');
  assert.equal(formatDistance(1e12, 1, 'INF'), 'INF');
});

test('formatCoordinate appends directional hemisphere labels', () => {
  assert.equal(formatCoordinate(23.8433, 'lat'), '23.8433° N');
  assert.equal(formatCoordinate(-33.8688, 'lat'), '33.8688° S');
  assert.equal(formatCoordinate(90.3978, 'lon'), '90.3978° E');
  assert.equal(formatCoordinate(-73.7781, 'lon'), '73.7781° W');
});

test('validateRoutePair catches missing source or destination', () => {
  assert.equal(validateRoutePair('', '').valid, false);
  assert.equal(validateRoutePair('DAC', '').valid, false);
  assert.equal(validateRoutePair('', 'CGP').valid, false);
  assert.equal(validateRoutePair('DAC', 'CGP').valid, true);
  assert.equal(validateRoutePair('DAC', 'DAC').valid, true);
});

test('computeUndirectedEdges collapses bidirectional pairs into unique edges', () => {
  const edges = [
    { from: 'DAC', to: 'CGP', distanceKm: 228.9 },
    { from: 'CGP', to: 'DAC', distanceKm: 228.9 },
    { from: 'DAC', to: 'CXB', distanceKm: 310.1 },
  ];
  const collapsed = computeUndirectedEdges(edges);
  assert.equal(collapsed.length, 2);
  assert.equal(collapsed[0].bidirectional, true);
  assert.equal(collapsed[1].bidirectional, false);
});

test('projectNetworkNodes preserves relative North/East geography', () => {
  const result = projectNetworkNodes(SAMPLE_AIRPORTS, 760, 460, 60);
  const positions = result.positions as Record<string, { x: number; y: number }>;
  assert.equal(result.usedFallback, false);
  // Dhaka (23.84°N) should be higher on SVG (smaller Y) than Cox's Bazar (21.45°N)
  assert.ok(positions.DAC.y < positions.CXB.y);
  // Cox's Bazar (91.96°E) should be further right (larger X) than Dhaka (90.39°E)
  assert.ok(positions.CXB.x > positions.DAC.x);
});

test('formatRouteChainSummary formats direct and multi-hop stopovers cleanly', () => {
  const direct = formatRouteChainSummary([
    { code: 'DAC', name: 'Dhaka' },
    { code: 'CXB', name: "Cox's Bazar" },
  ]);
  assert.equal(direct.codeChain, 'DAC -> CXB');
  assert.equal(direct.intermediateStops.length, 0);
  assert.equal(direct.viaLabel, 'Direct flight — no intermediate stop');

  const multiHop = formatRouteChainSummary([
    { code: 'CXB', name: "Cox's Bazar" },
    { code: 'DAC', name: 'Dhaka' },
    { code: 'SPD', name: 'Saidpur' },
  ]);
  assert.equal(multiHop.codeChain, 'CXB -> DAC -> SPD');
  assert.equal(multiHop.nameChain, "Cox's Bazar -> Dhaka -> Saidpur");
  assert.deepEqual(
    multiHop.intermediateStops.map((s) => s.code),
    ['DAC']
  );
  assert.equal(multiHop.viaLabel, 'Intermediate stop: DAC (Dhaka)');
});
