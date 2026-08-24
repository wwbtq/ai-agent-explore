'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSkillManifest,
  formatSearchContext,
  searchSkillManifest,
  serializeManifest
} = require('../src/skill-registry');

function fixtureScan() {
  return {
    timestamp: '2026-08-24T00:00:00.000Z',
    totalDetected: 2,
    items: [
      {
        id: 'codex', name: 'Codex', vendor: 'OpenAI', skills: [
          { rawName: 'gsap-core', callName: 'gsap-core', name: 'GSAP 核心动画', desc: 'JavaScript animation', type: 'Skill', path: 'C:\\missing\\gsap-core' },
          { rawName: 'gsap-core', callName: 'gsap-core', name: 'GSAP Core', desc: 'duplicate', type: 'Skill', path: 'C:\\missing\\gsap-core' },
          { rawName: 'audit', callName: 'product-design:audit', name: 'Audit', desc: 'Review product UX', type: 'Plugin Skill', path: 'C:\\missing\\audit' }
          ,{ rawName: 'calendar', callName: 'calendar', name: 'Calendar MCP', desc: 'External tool', type: '外挂扩展工具 (MCP Server)', path: 'C:\\missing\\mcp' }
        ]
      },
      {
        id: 'antigravity', name: 'Antigravity', vendor: 'Google', skills: [
          { rawName: 'frontend-design', name: 'Frontend Design', desc: 'Create frontend UI', type: 'Agent Skill', path: 'C:\\missing\\frontend' }
        ]
      }
    ]
  };
}

test('buildSkillManifest normalizes and deduplicates skills', () => {
  const manifest = buildSkillManifest(fixtureScan());
  assert.equal(manifest.schema, 'ai-skill-manifest');
  assert.equal(manifest.summary.skills, 4);
  assert.equal(manifest.summary.invocableSkills, 3);
  assert.deepEqual(manifest.platforms.map(platform => platform.skillCount), [3, 1]);
  assert.equal(manifest.skills.find(skill => skill.rawName === 'audit').callName, 'product-design:audit');
});

test('searchSkillManifest ranks exact call names and filters platforms', () => {
  const manifest = buildSkillManifest(fixtureScan());
  const exact = searchSkillManifest(manifest, { query: 'gsap-core' });
  assert.equal(exact.results[0].callName, 'gsap-core');
  const filtered = searchSkillManifest(manifest, { query: 'frontend', platform: 'antigravity' });
  assert.equal(filtered.count, 1);
  assert.equal(filtered.results[0].platform, 'antigravity');
  const chinese = searchSkillManifest(manifest, { query: '前端动画' });
  assert.equal(chinese.results[0].callName, 'gsap-core');
  assert.equal(searchSkillManifest(manifest, { query: 'calendar' }).count, 0);
  assert.equal(searchSkillManifest(manifest, { query: 'calendar', invocableOnly: false }).count, 1);
});

test('exports support machine JSON and compact agent context', () => {
  const manifest = buildSkillManifest(fixtureScan());
  const json = JSON.parse(serializeManifest(manifest, 'json', { includePaths: false }));
  assert.equal(Object.hasOwn(json.skills[0], 'path'), false);
  const llms = serializeManifest(manifest, 'llms');
  assert.match(llms, /Search first/);
  assert.match(llms, /gsap-core/);
  const context = formatSearchContext(searchSkillManifest(manifest, { query: 'UX' }));
  assert.match(context, /product-design:audit/);
});
