'use strict';

const fs = require('fs');
const path = require('path');
const { scanAIEcosystem } = require('./scanner');
const { buildSkillManifest, formatSearchContext, searchSkillManifest, serializeManifest } = require('./skill-registry');

function optionValue(args, name) {
  const exactIndex = args.indexOf(name);
  if (exactIndex >= 0) return args[exactIndex + 1] || '';
  const prefixed = args.find(value => value.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : '';
}

function printHumanReport(result) {
  console.log('\n===============================================================');
  console.log('🤖 本地 AI 工具与技能全景扫描报告');
  console.log('===============================================================');
  console.log(`⏱️ 扫描时间: ${result.timestamp}`);
  console.log(`🎯 共识别到 AI 工具: ${result.totalDetected} 款`);
  console.log(`🧩 总技能/能力点: ${result.totalSkills + result.totalCapabilities} 项`);
  console.log('---------------------------------------------------------------');
  console.log('\n📊 分类统计:');
  result.categories.forEach(category => console.log(`  - ${category.name}: ${category.count} 款`));
  console.log('\n🔍 详细 AI 清单与技能:');
  result.items.forEach((item, index) => {
    console.log(`\n[${index + 1}] ${item.name} (${item.vendor}) - ${item.categoryName}`);
    console.log(`    📁 路径: ${item.mainPath}`);
    if (item.skills.length > 0) {
      console.log(`    🧩 扩展技能 (${item.skills.length} 项):`);
      item.skills.forEach(skill => console.log(`       * ${skill.callName || skill.name} [${skill.type}]: ${skill.desc}`));
    }
    if (item.capabilities.length > 0) {
      console.log('    ✨ 核心能力:');
      item.capabilities.forEach(capability => console.log(`       - ${capability}`));
    }
  });
  console.log('\n===============================================================\n');
}

function main() {
  const args = process.argv.slice(2);
  const result = scanAIEcosystem();
  const exportFormat = optionValue(args, '--export');
  if (!exportFormat) return printHumanReport(result);

  const manifest = buildSkillManifest(result);
  const query = optionValue(args, '--query');
  const platform = optionValue(args, '--platform');
  const includePaths = !args.includes('--no-paths');
  const content = query || platform
    ? (exportFormat === 'json'
      ? JSON.stringify(searchSkillManifest(manifest, { query, platform, limit: 200 }), null, 2)
      : formatSearchContext(searchSkillManifest(manifest, { query, platform, limit: 200 }), { includePaths }))
    : serializeManifest(manifest, exportFormat, { includePaths });
  const outputPath = optionValue(args, '--out');

  if (!outputPath) {
    process.stdout.write(`${content}\n`);
    return;
  }
  const resolved = path.resolve(outputPath);
  fs.writeFileSync(resolved, content, 'utf8');
  console.log(`已导出: ${resolved}`);
}

if (require.main === module) main();

module.exports = { main, optionValue, printHumanReport };
