const fs = require('fs');
const path = require('path');
const { AI_FINGERPRINTS, userHome, appDataRoaming, appDataLocal } = require('./fingerprints');

/**
 * 扫描当前主机上已安装和配置的 AI 工具与生态
 */
function scanAIEcosystem() {
  const detectedItems = [];
  const categoryMap = {};

  for (const fp of AI_FINGERPRINTS) {
    const existingPaths = fp.detectPaths.filter(p => {
      try {
        return fs.existsSync(p);
      } catch (e) {
        return false;
      }
    });

    if (existingPaths.length > 0) {
      // 提取生态与技能
      let ecoInfo = {
        skills: [],
        capabilities: [],
        configPaths: existingPaths,
        mcpStatus: '未启用'
      };

      if (typeof fp.ecosystemExtractor === 'function') {
        try {
          ecoInfo = fp.ecosystemExtractor(existingPaths);
        } catch (err) {
          console.error(`解析 ${fp.name} 生态出错:`, err.message);
        }
      }

      const item = {
        id: fp.id,
        name: fp.name,
        aliases: fp.aliases || [],
        vendor: fp.vendor,
        categoryKey: fp.categoryKey,
        categoryName: fp.categoryName,
        description: fp.description,
        icon: fp.icon,
        color: fp.color,
        detectedPaths: existingPaths,
        mainPath: existingPaths[0],
        skills: ecoInfo.skills || [],
        capabilities: ecoInfo.capabilities || [],
        mcpStatus: ecoInfo.mcpStatus || '正常',
        installed: true
      };

      detectedItems.push(item);

      // 分类汇总
      if (!categoryMap[fp.categoryKey]) {
        categoryMap[fp.categoryKey] = {
          key: fp.categoryKey,
          name: fp.categoryName,
          count: 0,
          items: []
        };
      }
      categoryMap[fp.categoryKey].count += 1;
      categoryMap[fp.categoryKey].items.push(item.id);
    }
  }

  // 统计总体指标
  const totalSkills = detectedItems.reduce((acc, cur) => acc + (cur.skills ? cur.skills.length : 0), 0);
  const totalCapabilities = detectedItems.reduce((acc, cur) => acc + (cur.capabilities ? cur.capabilities.length : 0), 0);

  return {
    timestamp: new Date().toISOString(),
    userHome,
    totalDetected: detectedItems.length,
    totalSkills,
    totalCapabilities,
    categories: Object.values(categoryMap),
    items: detectedItems
  };
}

module.exports = {
  scanAIEcosystem
};
