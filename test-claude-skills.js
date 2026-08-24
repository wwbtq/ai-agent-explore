/**
 * 快速验证脚本：检查 Claude Code & Desktop 的技能是否被扫描到
 * 运行方式: node test-claude-skills.js
 */
'use strict';
const { AI_FINGERPRINTS, userHome, appDataLocal } = require('./src/fingerprints');

const claudeFp = AI_FINGERPRINTS.find(f => f.id === 'claude_code');

console.log('=== Claude 指纹检查 ===');
console.log('Claude 指纹存在:', !!claudeFp);

// 1. 检查 detectPaths 哪些存在
console.log('\n--- detectPaths 存在性 ---');
const existingPaths = claudeFp.detectPaths.filter(p => {
  const fs = require('fs');
  try { return fs.existsSync(p); } catch { return false; }
});
existingPaths.forEach(p => console.log('  [存在]', p));
console.log(`共 ${existingPaths.length}/${claudeFp.detectPaths.length} 个路径存在`);

// 2. 直接运行 ecosystemExtractor
console.log('\n--- 运行 ecosystemExtractor ---');
const result = claudeFp.ecosystemExtractor(existingPaths);
console.log('mcpStatus:', result.mcpStatus);
console.log(`\n发现 ${result.skills.length} 项技能/扩展:`);
result.skills.forEach((s, i) => {
  console.log(`  ${i + 1}. ${s.name} [${s.type}]`);
  console.log(`     描述: ${s.desc}`);
  console.log(`     路径: ${s.path}`);
});

// 3. 与 Codex 对比
const codexFp = AI_FINGERPRINTS.find(f => f.id === 'codex');
const codexExisting = codexFp.detectPaths.filter(p => {
  const fs = require('fs');
  try { return fs.existsSync(p); } catch { return false; }
});
const codexResult = codexFp.ecosystemExtractor(codexExisting);
console.log('\n=== 对比: Codex ===');
console.log(`Codex 发现 ${codexResult.skills.length} 项技能/扩展`);
codexResult.skills.slice(0, 8).forEach((s, i) => console.log(`  ${i + 1}. ${s.name} [${s.type}]`));

console.log('\n完成。');
