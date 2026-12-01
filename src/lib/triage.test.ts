import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCSV,
  buildGeoJSON,
  computePriorityScore,
  runDeterministicAgentGraph,
} from './triage';
import {
  CRITICAL_FACILITIES,
  INITIAL_DETECTIONS,
  INITIAL_RESOURCES,
  INITIAL_ROADS,
  INITIAL_SECTORS,
  MISSION_META,
} from '../data/adyarMission';

test('computePriorityScore follows exact 0.40/0.25/0.20/0.15 weighted formula', () => {
  const result = computePriorityScore({
    sectorId: 'SEC-TEST',
    sectorName: 'Test Sector',
    strandedPeople: 20, // 50% of 40 -> 0.40 * 50 = 20
    damageSeverityPct: 80, // 0.25 * 80 = 20
    isolationPct: 100, // 0.20 * 100 = 20
    proximityScore: 60, // 0.15 * 60 = 9
    accessMode: 'boat_only',
  });

  assert.equal(result.strandedComponent, 20);
  assert.equal(result.damageComponent, 20);
  assert.equal(result.isolationComponent, 20);
  assert.equal(result.proximityComponent, 9);
  assert.equal(result.totalScore, 69);
  assert.equal(result.tier, 'High');
});

test('4-agent ADK graph executes all 4 agents and responds to Bridge B collapse what-if', () => {
  const baseline = runDeterministicAgentGraph(
    INITIAL_SECTORS,
    INITIAL_DETECTIONS,
    INITIAL_ROADS,
    CRITICAL_FACILITIES,
    INITIAL_RESOURCES,
    'Standard baseline assessment for Adyar Basin Sector 4B'
  );
  assert.equal(baseline.traces.length, 4);
  assert.ok(baseline.rankings.length === 4);
  assert.ok(baseline.dispatches.length >= 4);

  const collapsed = runDeterministicAgentGraph(
    INITIAL_SECTORS,
    INITIAL_DETECTIONS,
    INITIAL_ROADS,
    CRITICAL_FACILITIES,
    INITIAL_RESOURCES,
    'Bridge B just collapsed, recalculate rescue deployment'
  );
  const sec4cBase = baseline.rankings.find((r) => r.sectorId === 'SEC-4C')!;
  const sec4cAfter = collapsed.rankings.find((r) => r.sectorId === 'SEC-4C')!;
  assert.ok(
    sec4cAfter.totalScore > sec4cBase.totalScore,
    `Expected Bridge B collapse to raise Sector 4C priority (${sec4cAfter.totalScore} vs ${sec4cBase.totalScore})`
  );
  assert.equal(sec4cAfter.accessMode, 'airlift_boat');
});

test('GeoJSON and CSV exports contain required RFC 7946 and tabular fields', () => {
  const geo = buildGeoJSON(INITIAL_DETECTIONS, MISSION_META.title);
  assert.equal(geo.type, 'FeatureCollection');
  assert.equal(geo.features.length, INITIAL_DETECTIONS.length);
  const firstProps = geo.features[0].properties;
  assert.equal(firstProps.object_id, 'BT-101');
  assert.equal(firstProps.class, 'person');
  assert.equal(firstProps.bbox.length, 4);

  const csv = buildCSV(INITIAL_DETECTIONS);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, INITIAL_DETECTIONS.length + 1);
  assert.ok(lines[0].includes('object_id,class,label,confidence'));
  assert.ok(lines[1].includes('BT-101,person'));
});
