const path = require('path');
const os = require('os');
const fs = require('fs');

const userHome = os.homedir();
const appDataRoaming = process.env.APPDATA || path.join(userHome, 'AppData', 'Roaming');
const appDataLocal = process.env.LOCALAPPDATA || path.join(userHome, 'AppData', 'Local');

/**
 * 辅助函数：从 Markdown 文件中安全提取 YAML Frontmatter 中的 name 和 description
 */
function parseSkillMd(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf-8');
    
    let name = '';
    let description = '';
    
    // 匹配 YAML Frontmatter
    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (fmMatch) {
      const yaml = fmMatch[1];
      const nameMatch = yaml.match(/^name:\s*(.+)$/m);
      const descMatch = yaml.match(/^description:\s*([\s\S]+?)(?=\n[a-zA-Z0-9_-]+:|$)/m);
      
      if (nameMatch) name = nameMatch[1].trim();
      if (descMatch) description = descMatch[1].replace(/\r?\n\s*/g, ' ').trim();
    }
    
    // 如果没有 yaml frontmatter，抓取第一行标题和第一段文字
    if (!name) {
      const h1Match = content.match(/^#\s+(.+)$/m);
      if (h1Match) name = h1Match[1].trim();
    }
    if (!description) {
      const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('#') && !l.startsWith('---'));
      if (lines.length > 0) description = lines[0].trim();
    }
    
    return { name, description };
  } catch (e) {
    return null;
  }
}

/**
 * 递归查找指定名称的目录（用于定位 skills 目录），限制最大深度避免扫得太深
 */
function findDirByName(rootDir, targetName, maxDepth = 8) {
  const matches = [];
  if (!rootDir || !fs.existsSync(rootDir)) return matches;

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === targetName) {
        matches.push(full);
        continue; // 命中目标目录后不再向下递归，避免重复扫描
      }
      walk(full, depth + 1);
    }
  }

  walk(rootDir, 0);
  return matches;
}

/**
 * 扫描一个 skills 目录下的所有技能包（每个子目录/SKILL.md 视为一项技能）
 */
function scanSkillsUnder(skillsDir, typeLabel) {
  const found = [];
  if (!skillsDir || !fs.existsSync(skillsDir)) return found;
  try {
    const items = fs.readdirSync(skillsDir);
    for (const item of items) {
      if (item === '.system' || item === '.git') continue;
      const full = path.join(skillsDir, item);
      let stat;
      try { stat = fs.statSync(full); } catch (e) { continue; }

      const isDir = stat.isDirectory();
      const skillMdPath = isDir ? path.join(full, 'SKILL.md') : full;
      if (!fs.existsSync(skillMdPath)) continue;

      const parsed = parseSkillMd(skillMdPath);
      const rawName = isDir ? item : item.replace(/\.md$/, '');
      const friendlyTitle = SKILL_FRIENDLY_NAMES[rawName] || (parsed && parsed.name) || rawName;
      const desc = (parsed && parsed.description) || `Claude 技能包 [${rawName}]`;

      found.push({
        name: `${rawName} (${friendlyTitle})`,
        rawName,
        type: typeLabel,
        desc,
        path: skillMdPath
      });
    }
  } catch (e) {}
  return found;
}

/**
 * 递归扫描插件缓存或多层 skills 目录，并保留可被 Agent 精确调用的名称。
 */
function scanSkillTree(rootDir, typeLabel, { maxDepth = 10, qualifyPackage = false } = {}) {
  const found = [];
  if (!rootDir || !fs.existsSync(rootDir)) return found;

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }

    const skillEntry = entries.find(entry => entry.isFile() && entry.name === 'SKILL.md');
    if (skillEntry) {
      const skillMdPath = path.join(dir, skillEntry.name);
      const parsed = parseSkillMd(skillMdPath);
      const rawName = (parsed && parsed.name) || path.basename(dir);
      const relativeParts = path.relative(rootDir, skillMdPath).split(path.sep);
      const skillsIndex = relativeParts.lastIndexOf('skills');
      const packageName = qualifyPackage && skillsIndex >= 2 ? relativeParts[skillsIndex - 2] : '';
      const callName = packageName ? `${packageName}:${rawName}` : rawName;
      const friendlyTitle = SKILL_FRIENDLY_NAMES[rawName] || rawName;
      found.push({
        name: `${callName} (${friendlyTitle})`,
        rawName,
        callName,
        package: packageName,
        type: typeLabel,
        desc: (parsed && parsed.description) || `${typeLabel} [${callName}]`,
        path: skillMdPath
      });
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === '.git' || entry.name === 'node_modules') continue;
      walk(path.join(dir, entry.name), depth + 1);
    }
  }

  walk(rootDir, 0);
  return found;
}

function uniqueSkills(skills) {
  const seen = new Set();
  return skills.filter(skill => {
    const key = `${skill.callName || skill.rawName || skill.name}|${skill.path || ''}`.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 常见英文技能名称的中文友好对照表，帮助用户一眼看懂
 */
const SKILL_FRIENDLY_NAMES = {
  // Claude Code / Claude Desktop 常用技能
  'docx': 'Word 文档处理与生成',
  'pdf-reading': 'PDF 阅读与内容提取',
  'pptx': 'PPT 演示文稿制作',
  'xlsx': 'Excel 表格处理与数据分析',
  'frontend-design': '前端视觉与界面设计',
  'schedule': '定时任务调度与自动化',
  'setup-cowork': 'Cowork 环境配置向导',
  'consolidate-memory': '记忆整理与归档',
  'explain-usage': 'Token 用量解析与图表',
  'init': '项目初始化与文档生成',
  'security-review': '代码安全审查',
  'code-review': '代码双轴审查 (规范与需求核对)',
  'diagnosing-bugs': 'Bug 诊断与根因排查',
  'domain-modeling': '领域驱动建模与架构设计',
  'git-guardrails-claude-code': 'Git 安全守卫与代码提交护栏',
  'grill-me': '需求方案高强度质询 (Grill-Me)',
  'grill-with-docs': '结合文档的深度方案质询',
  'grilling': '架构与设计多轮对齐质询',
  'gsap-core': 'GSAP 核心动画动效',
  'gsap-performance': 'GSAP 动画性能分析与优化',
  'gsap-plugins': 'GSAP 动画高级插件',
  'gsap-react': 'GSAP React 动画组件库',
  'gsap-scrolltrigger': 'GSAP 滚动视差与触发器动画',
  'gsap-timeline': 'GSAP 复杂时间线动画编排',
  'handoff': '多 Agent / 人机上下文交接 (Handoff)',
  'claude-handoff': 'Claude 与 Codex 上下文智能交接',
  'implement': '高保真代码实现与工程落地',
  'improve-codebase-architecture': '代码库架构重构与整洁度提升',
  'loop-me': '闭环自主迭代与循环反馈',
  'migrate-to-shoehorn': '工程架构现代化迁移',
  'pdf': 'PDF 深度解析与结构化文档处理',
  'prototype': '极速原型搭建与概念验证 (PoC)',
  'research': '深度调研与代码库全景探索',
  'resolving-merge-conflicts': 'Git 分支合并冲突智能解决',
  'scaffold-exercises': '编程练习与项目脚手架搭建',
  'setup-matt-pocock-skills': '全套专业技能包环境初始化',
  'setup-pre-commit': 'Pre-commit 提交前代码合规校验',
  'setup-ts-deep-modules': 'TypeScript 深度模块化架构配置',
  'skill-navigator': '技能导航器 (Skill Navigator)',
  'tdd': '测试驱动开发 (TDD 循环)',
  'teach': '交互式编程教学与知识传授',
  'to-questionnaire': '对话沉淀为结构化调研问卷',
  'to-spec': '对话一键提炼为技术规范 (Spec)',
  'to-tickets': '技术规范拆解为开发任务工单 (Tickets)',
  'triage': 'Issue 与 Bug 自动分类分诊',
  'uiverse-design': 'Uiverse 视觉与 UI 组件设计',
  'wait-what': '困惑排查与深度背景解释 (Wait-What)',
  'wayfinder': '项目路径导航与全局罗盘',
  'wizard': '交互式向导与多步脚手架',
  'writing-beats': '节奏化写作与文案编排',
  'writing-for-agents': '面向 Agent 的提示词与指令工程',
  'writing-fragments': '碎片化文档整理与提炼',
  'writing-shape': '篇章结构塑造与文档润色',
  'cocoloop': '智能协作反馈循环',
  'ask-matt': 'Matt 专家问答系统'
};

const AI_FINGERPRINTS = [
  // 1. OpenAI Codex
  {
    id: 'codex',
    name: 'OpenAI Codex (全功能智能体)',
    aliases: ['Codex Agent', 'OpenAI Desktop & CLI', 'Codex Suite'],
    vendor: 'OpenAI',
    categoryKey: 'agent_cli',
    categoryName: '🤖 顶级自主 Agent / 代码智能体',
    description: 'OpenAI 官方自主智能体环境，配备丰富的专项技能库 (Skills)、插件生态、规则体系与计算机自主控制能力。',
    icon: 'zap',
    color: '#10A37F',
    detectPaths: [
      path.join(userHome, '.codex'),
      path.join(appDataLocal, 'OpenAI'),
      path.join(appDataLocal, 'CodexDreamSkin')
    ],
    ecosystemExtractor: (detectedPaths) => {
      const skills = [];
      const capabilities = [];
      const codexDir = path.join(userHome, '.codex');

      // 1. 深度扫描 .codex/skills 目录下的所有技能
      const skillsDir = path.join(codexDir, 'skills');
      if (fs.existsSync(skillsDir)) {
        try {
          const subdirs = fs.readdirSync(skillsDir);
          for (const sub of subdirs) {
            if (sub === '.system') continue;
            const fullSkillDir = path.join(skillsDir, sub);
            if (fs.statSync(fullSkillDir).isDirectory()) {
              const skillMd = path.join(fullSkillDir, 'SKILL.md');
              const parsed = parseSkillMd(skillMd);
              
              const friendlyTitle = SKILL_FRIENDLY_NAMES[sub] || (parsed && parsed.name) || sub;
              const desc = (parsed && parsed.description) || `Codex 专属技能包 [${sub}]`;
              
              skills.push({
                name: `${sub} (${friendlyTitle})`,
                rawName: sub,
                type: '专项技能包 (Skill)',
                desc: desc,
                path: fullSkillDir
              });
            }
          }
        } catch (err) {
          console.error('扫描 Codex skills 出错:', err);
        }
      }

      // 1.1 系统技能与官方插件缓存也属于 Agent 可调用能力。
      skills.push(...scanSkillsUnder(path.join(skillsDir, '.system'), '系统技能 (System Skill)'));
      skills.push(...scanSkillTree(path.join(codexDir, 'plugins', 'cache'), '官方插件技能 (Plugin Skill)', { qualifyPackage: true }));

      // 2. 读取 config.toml 中的插件与模型配置
      const configToml = path.join(codexDir, 'config.toml');
      let currentModel = 'GPT-5.6 / o3 系列';
      if (fs.existsSync(configToml)) {
        try {
          const tomlContent = fs.readFileSync(configToml, 'utf-8');
          const modelMatch = tomlContent.match(/^model\s*=\s*"([^"]+)"/m);
          if (modelMatch) {
            currentModel = modelMatch[1];
            capabilities.push(`当前绑定模型: ${currentModel}`);
          }
          const reasoningMatch = tomlContent.match(/^model_reasoning_effort\s*=\s*"([^"]+)"/m);
          if (reasoningMatch) {
            capabilities.push(`深度推理等级: ${reasoningMatch[1]}`);
          }

          // 提取启用的插件
          const pluginMatches = tomlContent.matchAll(/\[plugins\."([^"]+)"\]\r?\nenabled\s*=\s*true/g);
          for (const pm of pluginMatches) {
            const pluginName = pm[1];
            skills.push({
              name: `🔌 插件: ${pluginName}`,
              rawName: pluginName,
              type: '官方扩展插件 (Plugin)',
              desc: `已在 config.toml 中激活启用的 [${pluginName}] 扩展组件`,
              path: configToml
            });
          }
        } catch (e) {}
      }

      // 3. 检查 Computer Use 计算机自主控制能力
      const computerUseDir = path.join(codexDir, 'computer-use');
      if (fs.existsSync(computerUseDir)) {
        capabilities.push('🖥️ 计算机自主视觉与鼠标键盘控制 (Computer Use)');
      }

      // 4. 检查 Rules 规矩与个性化设定
      const rulesDir = path.join(codexDir, 'rules');
      if (fs.existsSync(rulesDir)) {
        try {
          const ruleFiles = fs.readdirSync(rulesDir);
          ruleFiles.forEach(rf => {
            skills.push({
              name: `📜 行为规则: ${rf}`,
              rawName: rf,
              type: '个性化规则 (Rule)',
              desc: `Codex 行为与代码编写规范提示词 [${rf}]`,
              path: path.join(rulesDir, rf)
            });
          });
        } catch (e) {}
      }

      capabilities.push('自主终端 Shell 执行与多文件重构');
      capabilities.push('长期多轮会话记忆与项目历史索引');
      capabilities.push('多子智能体并行协同 (Parallel Sub-Agents)');

      return {
        skills: uniqueSkills(skills),
        capabilities,
        configPaths: detectedPaths,
        mcpStatus: `共激活 ${skills.length} 项技能包与插件 (当前模型: ${currentModel})`
      };
    }
  },

  // 2. Google Antigravity
  {
    id: 'antigravity',
    name: 'Google Antigravity (智能编程 IDE)',
    aliases: ['Antigravity IDE', 'Gemini Antigravity', 'AGY'],
    vendor: 'Google',
    categoryKey: 'ide',
    categoryName: '💻 AI 智能编程 IDE / 引擎',
    description: 'Google 深度研发的 AI 原生代码编辑器与多智能体系统，内置强大 Agent 与多领域技能扩展机制。',
    icon: 'sparkles',
    color: '#4285F4',
    detectPaths: [
      path.join(userHome, '.gemini'),
      path.join(userHome, '.antigravity-ide'),
      path.join(appDataRoaming, 'Antigravity'),
      path.join(appDataRoaming, 'Antigravity IDE'),
      path.join(appDataLocal, 'Programs', 'antigravity')
    ],
    ecosystemExtractor: (detectedPaths) => {
      const skills = [];
      const capabilities = [
        '自主多步任务规划 (Planning Mode)',
        '终端命令行执行与沙箱隔离',
        '全代码库语义检索与智能重构',
        '多智能体协同 (Multi-Subagents)',
        'MCP (模型上下文协议) 外挂工具集成'
      ];
      
      // 深度提取插件中的真实技能描述
      const pluginsDir = path.join(userHome, '.gemini', 'config', 'plugins');
      if (fs.existsSync(pluginsDir)) {
        try {
          const pluginFolders = fs.readdirSync(pluginsDir);
          for (const pf of pluginFolders) {
            const skillDir = path.join(pluginsDir, pf, 'skills');
            if (fs.existsSync(skillDir)) {
              const subItems = fs.readdirSync(skillDir);
              for (const sk of subItems) {
                const fullP = path.join(skillDir, sk);
                let skillMdPath = fullP;
                let skillName = sk;
                if (fs.statSync(fullP).isDirectory()) {
                  skillMdPath = path.join(fullP, 'SKILL.md');
                } else if (sk.endsWith('.md')) {
                  skillName = sk.replace(/\.md$/, '');
                }

                const parsed = parseSkillMd(skillMdPath);
                skills.push({
                  name: `${skillName} [插件: ${pf}]`,
                  rawName: skillName,
                  type: '插件技能包 (Plugin Skill)',
                  desc: (parsed && parsed.description) || `插件 [${pf}] 提供的专项能力`,
                  path: skillMdPath
                });
              }
            }
          }
        } catch (e) {}
      }

      // 提取内置技能描述
      const builtinSkills = path.join(userHome, '.gemini', 'antigravity', 'builtin', 'skills');
      if (fs.existsSync(builtinSkills)) {
        try {
          const files = fs.readdirSync(builtinSkills);
          for (const f of files) {
            const fullP = path.join(builtinSkills, f);
            const skillMdPath = fs.statSync(fullP).isDirectory() ? path.join(fullP, 'SKILL.md') : fullP;
            const parsed = parseSkillMd(skillMdPath);
            skills.push({
              name: f,
              rawName: f,
              type: '系统内置技能 (Built-in Skill)',
              desc: (parsed && parsed.description) || 'Antigravity 系统预装的开箱即用基础技能',
              path: skillMdPath
            });
          }
        } catch (e) {}
      }

      // 兼容 Antigravity 的全局 Agent Skills 目录。
      const globalSkillRoots = [
        path.join(userHome, '.gemini', 'antigravity', 'skills'),
        path.join(userHome, '.gemini', 'skills')
      ];
      globalSkillRoots.forEach(root => skills.push(...scanSkillTree(root, '全局技能包 (Agent Skill)')));

      return {
        skills: uniqueSkills(skills),
        capabilities,
        configPaths: detectedPaths,
        mcpStatus: `已加载 ${skills.length} 项专业技能包`
      };
    }
  },

  // 3. Claude Code & Desktop
  {
    id: 'claude_code',
    name: 'Claude Code & Desktop',
    aliases: ['Claude CLI', 'Claude AI', 'CC-Switch'],
    vendor: 'Anthropic',
    categoryKey: 'agent_cli',
    categoryName: '🤖 命令行自主 Agent / 桌面助手',
    description: 'Anthropic 官方智能体工具，具备自主读写文件、终端交互与 MCP 外部扩展工具。',
    icon: 'terminal',
    color: '#D97706',
    detectPaths: [
      path.join(userHome, '.claude'),
      path.join(userHome, '.claude.json'),
      path.join(appDataRoaming, 'Claude'),
      path.join(appDataRoaming, 'Claude-3p'),
      path.join(appDataRoaming, 'com.ccswitch.desktop'),
      path.join(appDataLocal, 'Claude-Data'),
      path.join(appDataLocal, 'Claude-3p')
    ],
    ecosystemExtractor: (detectedPaths) => {
      const skills = [];
      let mcpServers = [];

      // 0. Claude Code 个人技能目录 ~/.claude/skills
      const ccSkillsDir = path.join(userHome, '.claude', 'skills');
      if (fs.existsSync(ccSkillsDir)) {
        try {
          skills.push(...scanSkillsUnder(ccSkillsDir, '个人技能包 (Claude Code Skill)'));
        } catch (e) {}
      }

      // Claude Code 插件可能采用多层缓存目录，递归识别其中的 SKILL.md。
      skills.push(...scanSkillTree(path.join(userHome, '.claude', 'plugins'), 'Claude 插件技能 (Plugin Skill)', { qualifyPackage: true }));

      // 1. Claude 桌面端插件技能目录 AppData\Local\Claude-3p（递归查找所有 skills 目录）
      const claude3pRoot = path.join(appDataLocal, 'Claude-3p');
      if (fs.existsSync(claude3pRoot)) {
        try {
          const skillDirs = findDirByName(claude3pRoot, 'skills');
          const seen = new Set();
          for (const sd of skillDirs) {
            for (const s of scanSkillsUnder(sd, '插件技能包 (Plugin Skill)')) {
              const key = `${s.rawName}|${s.path}`;
              if (seen.has(key)) continue;
              seen.add(key);
              skills.push(s);
            }
          }
        } catch (e) {}
      }

      // 2. 读取 .claude.json 中的 MCP 服务器
      const claudeJson = path.join(userHome, '.claude.json');
      if (fs.existsSync(claudeJson)) {
        try {
          const content = JSON.parse(fs.readFileSync(claudeJson, 'utf-8'));
          if (content.mcpServers) {
            mcpServers = Object.keys(content.mcpServers);
            mcpServers.forEach(srv => {
              skills.push({
                name: `MCP 工具: ${srv}`,
                rawName: srv,
                type: '外挂扩展工具 (MCP Server)',
                desc: `通过 MCP 协议挂载的外部服务与工具 [${srv}]`,
                path: claudeJson
              });
            });
          }
        } catch (e) {}
      }

      // 3. 检查 cc-switch 配置
      const ccSwitch = path.join(userHome, '.cc-switch');
      if (fs.existsSync(ccSwitch)) {
        skills.push({
          name: 'CC-Switch 多账号/端快速切换',
          type: '环境管理技能',
          desc: '便捷切换 Claude Code API 端点与凭证',
          path: ccSwitch
        });
      }

      const capabilities = [
        '终端自主编码与多文件修补',
        '自适应执行 Git 与 Bash 命令行',
        'MCP (Model Context Protocol) 扩展协议',
        'Skills 技能包深度扩展体系',
        'Claude 3.5 Sonnet / Claude 3.7 旗舰推理'
      ];

      return {
        skills: uniqueSkills(skills),
        capabilities,
        configPaths: detectedPaths,
        mcpStatus: skills.length > 0 ? `已挂载 ${skills.length} 项技能包与工具` : '就绪'
      };
    }
  },

  // 4. TRAE
  {
    id: 'trae',
    name: 'TRAE (字节跳动 AI IDE)',
    aliases: ['Trae Solo', 'MarsCode Trae'],
    vendor: 'ByteDance 字节跳动',
    categoryKey: 'ide',
    categoryName: '💻 AI 智能编程 IDE / 引擎',
    description: '字节跳动全新推出的 AI 原生集成开发环境，具备 Builder 模式与深度智能代码理解能力。',
    icon: 'layout',
    color: '#00C787',
    detectPaths: [
      path.join(userHome, '.trae-cn'),
      path.join(userHome, '.marscode'),
      path.join(appDataRoaming, 'TRAE SOLO CN')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: 'Builder 智能体模式', type: '自主技能', desc: '自主多文件创建、调试与执行', path: detectedPaths[0] },
          { name: 'Inline Chat 行内交互', type: '交互技能', desc: '选区代码针对性重构与注释生成', path: detectedPaths[0] },
          { name: 'MarsCode 智能代码索引', type: '上下文技能', desc: '基于 AST 的全代码库智能感知', path: detectedPaths[0] }
        ],
        capabilities: [
          '全自动项目上下文索引与代码理解',
          '多模型无缝切换 (Claude 3.5 / GPT-4o / 深度思考模型)',
          '智能终端命令建议与执行',
          '全流程结对编程'
        ],
        configPaths: detectedPaths,
        mcpStatus: '已集成字节跳动原生生态'
      };
    }
  },

  // 5. Cursor
  {
    id: 'cursor',
    name: 'Cursor AI',
    aliases: ['Cursor IDE', 'Anysphere Cursor'],
    vendor: 'Anysphere',
    categoryKey: 'ide',
    categoryName: '💻 AI 智能编程 IDE / 引擎',
    description: '风靡全球的 AI 代码编辑器，以强大的 Composer 多文件生成、代码索引和极速补全著称。',
    icon: 'code',
    color: '#8B5CF6',
    detectPaths: [
      path.join(userHome, '.cursor'),
      path.join(appDataRoaming, 'Cursor')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: 'Composer 多文件生成', type: '核心技能', desc: '跨文件并行生成与批量重构', path: detectedPaths[0] },
          { name: 'Codebase 语义检索', type: '上下文技能', desc: '向量化检索全项目代码与依赖', path: detectedPaths[0] },
          { name: 'Cursor Rules 自定义规则', type: '规则设定', desc: '支持 .cursorrules 项目个性化规范', path: detectedPaths[0] }
        ],
        capabilities: [
          'AI Agent 自主修改多文件',
          'Terminal 终端报错一键自动修复',
          '网页与文档 URL 即时引用与问答',
          '支持 MCP (Model Context Protocol) 协议'
        ],
        configPaths: detectedPaths,
        mcpStatus: '支持 Cursor MCP 协议'
      };
    }
  },

  // 6. Qoder (腾讯)
  {
    id: 'qoder',
    name: 'Qoder (腾讯 AI 编程助手)',
    aliases: ['Qoder CN', 'QoderSec'],
    vendor: 'Tencent 腾讯',
    categoryKey: 'plugin',
    categoryName: '🧩 编辑器 AI 编程插件 / 助手',
    description: '腾讯研发的面向开发者的智能编程辅助工具，支持代码补全、生成与安全防护检测。',
    icon: 'shield',
    color: '#0052D9',
    detectPaths: [
      path.join(userHome, '.qoder-cn'),
      path.join(userHome, '.qodersec'),
      path.join(userHome, '.qoderwake-cn')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: '混元代码补全与续写', type: '核心编程', desc: '单行及多行代码智能预测与上下文感知', path: detectedPaths[0] },
          { name: 'QoderSec 安全漏洞审计', type: '安全防护', desc: '代码潜在安全风险与开源缺陷分析', path: detectedPaths[0] },
          { name: '单元测试一键生成', type: '测试提效', desc: '智能生成对应测试框架的代码用例', path: detectedPaths[0] }
        ],
        capabilities: [
          '腾讯混元代码大模型驱动',
          '行内代码智能推荐',
          '代码注释与文档生成'
        ],
        configPaths: detectedPaths,
        mcpStatus: '独立插件生态'
      };
    }
  },

  // 7. CodeGeeX (智谱)
  {
    id: 'codegeex',
    name: 'CodeGeeX (智谱 AI 代码助手)',
    aliases: ['CodeGeeX 插件', '智谱 CodeGeeX'],
    vendor: 'Zhipu AI 智谱',
    categoryKey: 'plugin',
    categoryName: '🧩 编辑器 AI 编程插件 / 助手',
    description: '智谱 AI 推出的多语言开源代码生成助手，具备跨语言翻译、代码解释与智能问答能力。',
    icon: 'cpu',
    color: '#10B981',
    detectPaths: [
      path.join(userHome, '.codegeex'),
      path.join(userHome, 'CodeGeeXProjects')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: '跨语言代码转换 (Code Translate)', type: '翻译能力', desc: '支持将 Python/Java/JS/C++ 代码互相翻译转换', path: detectedPaths[0] },
          { name: '代码解释与注释生成', type: '文档能力', desc: '自动解析复杂代码逻辑并生成中文详细说明', path: detectedPaths[0] },
          { name: '智能研发问答', type: '研发知识库', desc: '基于研发知识库提供编程指导与 Bug 分析', path: detectedPaths[0] }
        ],
        capabilities: [
          'CodeGeeX 系列多语言大模型支持',
          '沉浸式代码补全与上下文感知',
          '本地工程代码模板推荐'
        ],
        configPaths: detectedPaths,
        mcpStatus: '扩展插件架构'
      };
    }
  },

  // 8. Moonshot Kimi
  {
    id: 'kimi',
    name: 'Kimi (月之暗面智能助手)',
    aliases: ['Kimi Desktop', 'Kimi WebBridge'],
    vendor: 'Moonshot AI 月之暗面',
    categoryKey: 'desktop_chat',
    categoryName: '💬 桌面/综合智能对话助手',
    description: '月之暗面推出的大模型助手，以超长上下文处理、网页与文档深度阅读、桌面桥接著称。',
    icon: 'message-square',
    color: '#06B6D4',
    detectPaths: [
      path.join(userHome, '.kimi-webbridge'),
      path.join(userHome, '.kimi-work'),
      path.join(appDataRoaming, 'kimi-desktop'),
      path.join(appDataLocal, 'kimi-desktop-updater')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: '200万字超长上下文长文本速读', type: '核心技能', desc: '支持极长 PDF、论文、合同与代码库快速研读', path: detectedPaths[0] },
          { name: 'Kimi WebBridge 网页互联', type: '系统技能', desc: '桌面与浏览器深度协同桥接', path: detectedPaths[0] },
          { name: '实时联网搜索与知识总结', type: '搜索技能', desc: '全网检索最新信息并总结出处', path: detectedPaths[0] }
        ],
        capabilities: [
          'Moonshot 系列超长上下文模型',
          '多文档对比与数据提取',
          '智能对话与写作润色'
        ],
        configPaths: detectedPaths,
        mcpStatus: '桌面应用集成'
      };
    }
  },

  // 9. 豆包
  {
    id: 'doubao',
    name: '豆包 (Doubao - 字节跳动)',
    aliases: ['豆包 AI', 'Doubao Desktop'],
    vendor: 'ByteDance 字节跳动',
    categoryKey: 'desktop_chat',
    categoryName: '💬 桌面/综合智能对话助手',
    description: '字节跳动推出的大众化通用 AI 助手，提供全场景对话、翻译、写作与桌面便捷工具。',
    icon: 'smile',
    color: '#F59E0B',
    detectPaths: [
      path.join(appDataRoaming, 'Doubao'),
      path.join(appDataLocal, 'Doubao')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: '桌面划词翻译与润色', type: '桌面快捷技能', desc: '选中文本一键呼出解释与翻译', path: detectedPaths[0] },
          { name: '多模态音视频与语音对话', type: '语音技能', desc: '高拟真语音实时交互', path: detectedPaths[0] },
          { name: '文案策划与知识库问答', type: '创作技能', desc: '支持各种文体写作与创意生成', path: detectedPaths[0] }
        ],
        capabilities: [
          '字节跳动云雀大模型家族',
          '系统级全局快捷键唤起',
          '办公助理与日常答疑'
        ],
        configPaths: detectedPaths,
        mcpStatus: '桌面客户端生态'
      };
    }
  },

  // 10. DeepSeek
  {
    id: 'deepseek',
    name: 'DeepSeek (深度求索 / Harness)',
    aliases: ['DeepSeek Harness', 'DeepSeek AI'],
    vendor: 'DeepSeek 深度求索',
    categoryKey: 'reasoning_agent',
    categoryName: '🧠 深度思考与推理 Agent',
    description: '开源 AI 领军者 DeepSeek 的本地工具与环境，专注于 R1 深度思考推理与极致性价比代码生成。',
    icon: 'brain',
    color: '#3B82F6',
    detectPaths: [
      path.join(appDataRoaming, 'Deepseek Harness EAC')
    ],
    ecosystemExtractor: (detectedPaths) => {
      const skills = [
        { name: 'DeepSeek-R1 强化学习深度思考', type: '推理技能', desc: '提供长链条复杂逻辑推理与数学解题', path: detectedPaths[0] },
        { name: 'DeepSeek-V3 极速编程辅助', type: '代码技能', desc: '高效精准的代码编写与逻辑分析', path: detectedPaths[0] }
      ];

      const settingsJson = path.join(appDataRoaming, 'Deepseek Harness EAC', 'settings.json');
      if (fs.existsSync(settingsJson)) {
        try {
          const cfg = JSON.parse(fs.readFileSync(settingsJson, 'utf-8'));
          if (cfg.webPort) {
            skills.push({
              name: `本地 Web 控制台 (端口: ${cfg.webPort})`,
              type: '服务端口',
              desc: `DeepSeek Harness 本地通信与调度通道`,
              path: settingsJson
            });
          }
        } catch (e) {}
      }

      return {
        skills,
        capabilities: [
          '思维链 (CoT) 过程透明化',
          '强大的逻辑与数学推理能力',
          '高适配性的 API 与本地模型权重'
        ],
        configPaths: detectedPaths,
        mcpStatus: '标准 API / 本地生态'
      };
    }
  },

  // 11. GitHub Copilot
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    aliases: ['Copilot', 'Microsoft Copilot'],
    vendor: 'GitHub / Microsoft',
    categoryKey: 'plugin',
    categoryName: '🧩 编辑器 AI 编程插件 / 助手',
    description: '微软与 GitHub 联合推出的行业级 AI 结对编程辅助工具，无缝集成在主流 IDE 中。',
    icon: 'github',
    color: '#24292F',
    detectPaths: [
      path.join(userHome, '.copilot')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: 'Ghost Text 行内实时代码预测', type: '核心补全', desc: '基于光标当前上下文快速预测整段代码', path: detectedPaths[0] },
          { name: 'Copilot Chat 对话', type: '智能交互', desc: '在侧边栏讨论项目架构与代码逻辑', path: detectedPaths[0] },
          { name: 'Copilot Agent 模式', type: '自主执行', desc: '自主多步执行与问题修复', path: detectedPaths[0] }
        ],
        capabilities: [
          'GPT-4o / Claude 3.5 Sonnet / o1 等多模型加持',
          '多 IDE (VS Code, Visual Studio, JetBrains) 深度集成',
          '企业级代码隐私保护与合规过滤'
        ],
        configPaths: detectedPaths,
        mcpStatus: '扩展机制支持'
      };
    }
  },

  // 12. Python Multi-Agent 生态
  {
    id: 'langchain_crewai',
    name: 'Python Multi-Agent 开发生态',
    aliases: ['LangChain', 'CrewAI', 'AutoGen', 'MetaGPT'],
    vendor: 'Python 开源生态',
    categoryKey: 'framework',
    categoryName: '📦 多智能体编排与开发库',
    description: '用于构建复杂自主 Agent、协同团队与 RAG 应用的 Python 核心开发框架。',
    icon: 'boxes',
    color: '#306998',
    detectPaths: [
      path.join(userHome, '.conda'),
      path.join(appDataLocal, 'conda'),
      path.join(appDataLocal, 'uv')
    ],
    ecosystemExtractor: (detectedPaths) => {
      return {
        skills: [
          { name: '多智能体协同协作 (CrewAI / AutoGen)', type: '编排能力', desc: '多角色分工完成复杂工程任务', path: detectedPaths[0] },
          { name: '链式调用与记忆模块 (LangChain)', type: '构建能力', desc: '支持短期与长期对话记忆管理', path: detectedPaths[0] },
          { name: '工具调用 (Tool / Function Calling)', type: '扩展能力', desc: '允许 Agent 自主调用 Python 函数和 Web API', path: detectedPaths[0] }
        ],
        capabilities: [
          '灵活的 Python / Conda 环境调度',
          '与向量数据库 (Chroma, FAISS, Pinecone) 深度整合',
          '支持定制企业级工作流与自主决策流程'
        ],
        configPaths: detectedPaths,
        mcpStatus: '支持自定义 Tool 与 MCP Client'
      };
    }
  }
];

module.exports = {
  AI_FINGERPRINTS,
  userHome,
  appDataRoaming,
  appDataLocal
};
