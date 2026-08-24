'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCHEMA_VERSION = '1.0.0';
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function skillFileFrom(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const stat = fs.statSync(value);
    if (stat.isFile()) return value;
    if (stat.isDirectory()) {
      const candidate = path.join(value, 'SKILL.md');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {}
  return null;
}

function fileHash(filePath) {
  if (!filePath) return null;
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  } catch {
    return null;
  }
}

function normalizeSkill(item, skill, index) {
  const rawName = cleanText(skill.rawName || skill.callName || skill.name || `skill-${index + 1}`);
  const callName = cleanText(skill.callName || rawName);
  const sourcePath = typeof skill.path === 'string' ? path.resolve(skill.path) : null;
  const skillFile = skillFileFrom(sourcePath);
  const description = cleanText(skill.desc || skill.description);
  const kind = cleanText(skill.type || 'Skill');
  const invocable = Boolean(skillFile) || (/skill|技能包|系统技能/i.test(kind) && !/mcp|规则|能力|环境管理|扩展插件\s*\(plugin\)/i.test(kind));

  return {
    id: `${item.id}:${callName}`,
    platform: item.id,
    platformName: cleanText(item.name),
    vendor: cleanText(item.vendor),
    callName,
    rawName,
    displayName: cleanText(skill.name || callName),
    description,
    kind,
    invocable,
    package: cleanText(skill.package || ''),
    path: sourcePath,
    skillFile,
    contentHash: fileHash(skillFile)
  };
}

function dedupeSkills(skills) {
  const found = new Map();
  for (const skill of skills) {
    const comparablePath = process.platform === 'win32' ? String(skill.path || '').toLowerCase() : String(skill.path || '');
    const key = `${skill.platform}|${skill.callName}|${comparablePath}`;
    if (!found.has(key)) found.set(key, skill);
  }
  return [...found.values()].sort((a, b) =>
    a.platform.localeCompare(b.platform) || a.callName.localeCompare(b.callName)
  );
}

function buildSkillManifest(scan) {
  if (!scan || !Array.isArray(scan.items)) throw new TypeError('scan.items must be an array');
  const normalized = [];
  for (const item of scan.items) {
    (item.skills || []).forEach((skill, index) => normalized.push(normalizeSkill(item, skill, index)));
  }
  const skills = dedupeSkills(normalized);
  const platforms = scan.items.map(item => ({
    id: item.id,
    name: cleanText(item.name),
    vendor: cleanText(item.vendor),
    detected: true,
    skillCount: skills.filter(skill => skill.platform === item.id).length
  }));

  return {
    schema: 'ai-skill-manifest',
    schemaVersion: SCHEMA_VERSION,
    generatedAt: scan.timestamp || new Date().toISOString(),
    summary: {
      tools: scan.totalDetected ?? scan.items.length,
      skills: skills.length,
      invocableSkills: skills.filter(skill => skill.invocable).length,
      platformsWithSkills: platforms.filter(platform => platform.skillCount > 0).length
    },
    platforms,
    skills
  };
}

function boundedLimit(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(parsed, MAX_LIMIT));
}

function queryTerms(query) {
  const parts = query.split(/[\s,，、/]+/).filter(Boolean);
  const expanded = [];
  for (const part of parts) {
    expanded.push(part);
    if (/^[\u3400-\u9fff]{4,}$/.test(part)) {
      for (let index = 0; index < part.length - 1; index += 1) expanded.push(part.slice(index, index + 2));
    }
  }
  return [...new Set(expanded)];
}

function scoreSkill(skill, query) {
  const normalized = cleanText(query).toLocaleLowerCase();
  if (!normalized) return 1;
  const terms = queryTerms(normalized);
  const callName = skill.callName.toLocaleLowerCase();
  const rawName = skill.rawName.toLocaleLowerCase();
  const displayName = skill.displayName.toLocaleLowerCase();
  const description = skill.description.toLocaleLowerCase();
  const kind = skill.kind.toLocaleLowerCase();
  let score = callName === normalized || rawName === normalized ? 120 : 0;

  for (const term of terms) {
    if (callName === term || rawName === term) score += 70;
    else if (callName.includes(term) || rawName.includes(term)) score += 42;
    if (displayName.includes(term)) score += 24;
    if (description.includes(term)) score += 12;
    if (kind.includes(term)) score += 5;
  }
  return score;
}

function searchSkillManifest(manifest, options = {}) {
  const query = cleanText(options.query);
  const platform = cleanText(options.platform).toLocaleLowerCase();
  const limit = boundedLimit(options.limit);
  const results = manifest.skills
    .filter(skill => !platform || skill.platform.toLocaleLowerCase() === platform)
    .filter(skill => options.invocableOnly === false || skill.invocable)
    .map(skill => ({ skill, score: scoreSkill(skill, query) }))
    .filter(result => !query || result.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.callName.localeCompare(b.skill.callName))
    .slice(0, limit)
    .map(result => ({ ...result.skill, relevance: result.score }));

  return { query, platform: platform || null, count: results.length, results };
}

function withoutPaths(manifest) {
  return {
    ...manifest,
    skills: manifest.skills.map(({ path: _path, skillFile: _skillFile, ...skill }) => skill)
  };
}

function compactLine(skill, includePaths) {
  const description = skill.description.length > 240 ? `${skill.description.slice(0, 237)}...` : skill.description;
  const location = includePaths && skill.skillFile ? ` | ${skill.skillFile}` : '';
  return `- ${skill.callName} | ${skill.platform} | ${skill.kind} | ${description || 'No description'}${location}`;
}

function formatMarkdown(manifest, options = {}) {
  const includePaths = options.includePaths !== false;
  const lines = [
    '# AI Skill Manifest',
    '',
    `- Schema: ${manifest.schemaVersion}`,
    `- Generated: ${manifest.generatedAt}`,
    `- Skills: ${manifest.summary.skills}`,
    '',
    'Use `callName` exactly when selecting a skill. Query the registry before loading full skill instructions.',
    ''
  ];
  for (const platform of manifest.platforms.filter(item => item.skillCount > 0)) {
    lines.push(`## ${platform.name}`, '', ...manifest.skills.filter(skill => skill.platform === platform.id).map(skill => compactLine(skill, includePaths)), '');
  }
  return lines.join('\n');
}

function formatLlms(manifest, options = {}) {
  const includePaths = options.includePaths === true;
  const lines = [
    '# Local AI skills',
    '> Search first; load only the SKILL.md files relevant to the current task.',
    `> schema=${manifest.schemaVersion} generated=${manifest.generatedAt} skills=${manifest.summary.skills}`,
    ''
  ];
  for (const platform of manifest.platforms.filter(item => item.skillCount > 0)) {
    lines.push(`## ${platform.id}`);
    lines.push(...manifest.skills.filter(skill => skill.platform === platform.id && skill.invocable).map(skill => compactLine(skill, includePaths)));
    lines.push('');
  }
  return lines.join('\n');
}

function formatSearchContext(searchResult, options = {}) {
  const includePaths = options.includePaths !== false;
  const lines = [
    '# Relevant local skills',
    `Query: ${searchResult.query || '(all)'}`,
    `Matches: ${searchResult.count}`,
    '',
    'Use the exact call name below. Read the referenced SKILL.md only when that skill is selected.',
    ''
  ];
  lines.push(...searchResult.results.map(skill => compactLine(skill, includePaths)));
  return lines.join('\n');
}

function serializeManifest(manifest, format, options = {}) {
  switch (String(format || 'json').toLocaleLowerCase()) {
    case 'json':
      return JSON.stringify(options.includePaths === false ? withoutPaths(manifest) : manifest, null, 2);
    case 'markdown':
    case 'md':
      return formatMarkdown(manifest, options);
    case 'llms':
    case 'txt':
      return formatLlms(manifest, options);
    default:
      throw new RangeError(`Unsupported export format: ${format}`);
  }
}

module.exports = {
  SCHEMA_VERSION,
  buildSkillManifest,
  formatSearchContext,
  searchSkillManifest,
  serializeManifest,
  withoutPaths
};
