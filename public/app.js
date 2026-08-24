'use strict';

const state = { scanData: null, activeCategory: 'all', searchQuery: '', modalSkillQuery: '', selectedItem: null };

const el = Object.fromEntries([
  'stat-total-engines', 'stat-total-skills', 'stat-total-capabilities', 'stat-total-categories',
  'scan-status', 'result-summary', 'ai-cards-grid', 'category-filters', 'count-all',
  'search-input', 'rescan-btn', 'rescan-icon', 'export-btn', 'overview-page', 'detail-page',
  'modal-close-btn', 'modal-cancel-btn', 'modal-title', 'modal-vendor', 'modal-category',
  'modal-desc', 'modal-icon-box', 'modal-capabilities', 'capabilities-count',
  'modal-skills-grid', 'modal-skills-count', 'modal-skill-search', 'modal-paths-list',
  'modal-open-folder-btn', 'toast-container', 'export-agent-json-btn', 'export-agent-llms-btn',
  'copy-agent-query-btn', 'agent-query-endpoint'
].map(id => [id.replaceAll('-', '_'), document.getElementById(id)]));

const initials = name => String(name || 'AI').replace(/\([^)]*\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
const cleanCategory = name => String(name || '').replace(/^\S+\s*/, '');
const text = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
};

function button(label, className = 'button ghost') {
  const node = text('button', className, label);
  node.type = 'button';
  return node;
}

function showToast(message, type = 'info') {
  const toast = text('div', `toast ${type}`, message);
  el.toast_container.appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    window.setTimeout(() => toast.remove(), 220);
  }, 2800);
}

async function fetchScanData() {
  el.rescan_btn.disabled = true;
  el.rescan_icon.classList.add('spinning');
  el.scan_status.textContent = '正在扫描…';
  try {
    const response = await fetch('/api/scan', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '扫描服务异常');
    state.scanData = data;
    renderAll();
    syncRoute();
    const time = new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    el.scan_status.textContent = `${time} 扫描完成`;
    showToast(`已识别 ${data.totalDetected} 款工具与 ${data.totalSkills} 项技能`, 'success');
  } catch (error) {
    console.error(error);
    el.scan_status.textContent = '扫描失败';
    el.ai_cards_grid.replaceChildren(createEmptyState('扫描失败', error.message));
    showToast(`扫描失败：${error.message}`, 'error');
  } finally {
    el.rescan_btn.disabled = false;
    el.rescan_icon.classList.remove('spinning');
  }
}

function renderAll() {
  const { totalDetected, totalSkills, totalCapabilities, categories } = state.scanData;
  el.stat_total_engines.textContent = totalDetected;
  el.stat_total_skills.textContent = totalSkills;
  el.stat_total_capabilities.textContent = totalCapabilities;
  el.stat_total_categories.textContent = categories.length;
  el.count_all.textContent = totalDetected;
  renderCategoryFilters(categories);
  renderCards();
}

function renderCategoryFilters(categories) {
  const allButton = button('', 'filter-pill');
  allButton.dataset.category = 'all';
  allButton.append('全部 ', text('span', '', state.scanData.totalDetected));
  el.category_filters.replaceChildren(allButton);
  categories.forEach(category => {
    const item = button('', 'filter-pill');
    item.dataset.category = category.key;
    item.append(`${cleanCategory(category.name)} `, text('span', '', category.count));
    el.category_filters.appendChild(item);
  });
  updateActiveFilter();
}

function updateActiveFilter() {
  el.category_filters.querySelectorAll('[data-category]').forEach(node => {
    node.classList.toggle('active', node.dataset.category === state.activeCategory);
  });
}

function filteredItems() {
  const query = state.searchQuery.toLocaleLowerCase().trim();
  return state.scanData.items.filter(item => {
    if (state.activeCategory !== 'all' && item.categoryKey !== state.activeCategory) return false;
    if (!query) return true;
    const searchable = [item.name, item.vendor, item.categoryName, item.description, ...(item.capabilities || []), ...(item.skills || []).flatMap(skill => [skill.name, skill.desc, skill.type])];
    return searchable.some(value => String(value || '').toLocaleLowerCase().includes(query));
  });
}

function renderCards() {
  const items = filteredItems();
  el.result_summary.textContent = `显示 ${items.length} / ${state.scanData.totalDetected} 款工具`;
  if (!items.length) {
    el.ai_cards_grid.replaceChildren(createEmptyState('没有匹配结果', '尝试更换关键词或选择其他分类。'));
    return;
  }
  el.ai_cards_grid.replaceChildren(...items.map(createToolCard));
}

function createEmptyState(title, description) {
  const wrapper = text('div', 'empty-state');
  wrapper.append(text('h3', '', title), text('p', '', description));
  return wrapper;
}

function createToolCard(item) {
  const card = text('article', 'ai-card');
  card.style.setProperty('--card-color', item.color || '#4adcca');

  const top = text('div', 'card-top');
  const icon = text('span', 'tool-icon', initials(item.name));
  const heading = text('div', 'card-heading');
  heading.append(text('h3', '', item.name), text('span', 'vendor', item.vendor));
  top.append(icon, heading, text('span', 'status-tag', '已识别'));

  const meta = text('div', 'card-meta');
  meta.append(text('span', 'meta-chip', `${(item.skills || []).length} Skills`), text('span', 'meta-chip', `${(item.capabilities || []).length} 能力`));

  const preview = text('div', 'skill-preview');
  const source = item.skills?.length ? item.skills : (item.capabilities || []).map(name => ({ name }));
  source.slice(0, 3).forEach(skill => preview.appendChild(text('span', 'skill-pill', skill.rawName || skill.name)));
  if (source.length > 3) preview.appendChild(text('span', 'skill-pill more', `+${source.length - 3} 更多`));

  const footer = text('div', 'card-footer');
  const detailButton = button('查看详情 →');
  detailButton.addEventListener('click', () => openDetailPage(item));
  const folderButton = button('目录 ↗', 'button ghost folder');
  folderButton.title = '在系统文件管理器中打开已识别目录';
  folderButton.addEventListener('click', () => openFolderInExplorer(item.mainPath));
  footer.append(detailButton, folderButton);

  card.append(top, text('p', 'card-desc', item.description), meta, preview, footer);
  return card;
}

function renderModalSkills() {
  const item = state.selectedItem;
  if (!item) return;
  const query = state.modalSkillQuery.toLocaleLowerCase().trim();
  const skills = (item.skills || []).filter(skill => [skill.name, skill.desc, skill.type].some(value => String(value || '').toLocaleLowerCase().includes(query)));
  el.modal_skills_count.textContent = `${skills.length} / ${item.skills?.length || 0} 项`;
  if (!skills.length) {
    el.modal_skills_grid.replaceChildren(createEmptyState(query ? '没有匹配技能' : '未发现独立技能', query ? '换一个关键词试试。' : '该工具可能采用内置能力。'));
    return;
  }
  const rows = skills.map(skill => {
    const row = text('div', 'skill-row');
    const copy = text('div', 'skill-copy');
    copy.append(text('span', 'skill-name', skill.name), text('span', 'skill-desc', skill.desc || '专属能力扩展'));
    row.append(copy, text('span', 'skill-type', skill.type || 'Skill'));
    return row;
  });
  el.modal_skills_grid.replaceChildren(...rows);
}

function openDetailPage(item, updateHistory = true) {
  state.selectedItem = item;
  state.modalSkillQuery = '';
  el.modal_skill_search.value = '';
  el.modal_title.textContent = item.name;
  el.modal_vendor.textContent = item.vendor;
  el.modal_category.textContent = cleanCategory(item.categoryName);
  el.modal_desc.textContent = item.description;
  el.modal_icon_box.textContent = initials(item.name);
  el.modal_icon_box.style.setProperty('--card-color', item.color || '#4adcca');

  const capabilities = (item.capabilities || []).map(value => text('div', 'cap-item', value));
  el.modal_capabilities.replaceChildren(...(capabilities.length ? capabilities : [text('div', 'cap-item', '标准通用模型能力')]));
  el.capabilities_count.textContent = `${item.capabilities?.length || 0} 项`;
  renderModalSkills();

  const paths = (item.detectedPaths || []).map(targetPath => {
    const row = text('div', 'path-item');
    const pathText = text('span', 'path-text', targetPath);
    pathText.title = targetPath;
    const openButton = button('定位 ↗');
    openButton.addEventListener('click', () => openFolderInExplorer(targetPath));
    row.append(pathText, openButton);
    return row;
  });
  el.modal_paths_list.replaceChildren(...paths);
  el.modal_open_folder_btn.onclick = () => openFolderInExplorer(item.mainPath);
  el.overview_page.hidden = true;
  el.detail_page.hidden = false;
  document.body.classList.add('detail-active');
  if (updateHistory) history.pushState({ toolId: item.id }, '', `#tool/${encodeURIComponent(item.id)}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showOverview(updateHistory = true) {
  el.detail_page.hidden = true;
  el.overview_page.hidden = false;
  document.body.classList.remove('detail-active');
  state.selectedItem = null;
  if (updateHistory) history.pushState({ view: 'overview' }, '', `${location.pathname}${location.search}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function syncRoute() {
  if (!state.scanData) return;
  const match = location.hash.match(/^#tool\/(.+)$/);
  const toolId = match ? decodeURIComponent(match[1]) : null;
  const item = toolId && state.scanData.items.find(candidate => candidate.id === toolId);
  if (item) openDetailPage(item, false);
  else showOverview(false);
}

function returnToOverview() {
  history.replaceState({ view: 'overview' }, '', `${location.pathname}${location.search}`);
  showOverview(false);
}

async function openFolderInExplorer(targetPath) {
  if (!targetPath) return;
  try {
    const response = await fetch('/api/open-path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetPath }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || '打开失败');
    showToast('已交给系统文件管理器打开', 'success');
  } catch (error) {
    showToast(`无法打开：${error.message}`, 'error');
  }
}

function escapeMarkdown(value) { return String(value || '').replaceAll('|', '\\|').replaceAll('`', '\\`'); }

function exportReport() {
  if (!state.scanData) return showToast('请先完成扫描', 'error');
  const { timestamp, totalDetected, totalSkills, totalCapabilities, categories, items } = state.scanData;
  const lines = ['# 本地 AI Agent 生态报告', '', `- 扫描时间：${new Date(timestamp).toLocaleString()}`, `- 工具：${totalDetected} 款`, `- Skills / 插件：${totalSkills} 项`, `- 核心能力：${totalCapabilities} 项`, '', '## 分类', ''];
  categories.forEach(category => lines.push(`- **${escapeMarkdown(category.name)}**：${category.count} 款`));
  lines.push('', '## 工具明细', '');
  items.forEach((item, index) => {
    lines.push(`### ${index + 1}. ${escapeMarkdown(item.name)}`, '', `- 厂商：${escapeMarkdown(item.vendor)}`, `- 分类：${escapeMarkdown(item.categoryName)}`, `- 位置：\`${escapeMarkdown(item.mainPath)}\``, `- 描述：${escapeMarkdown(item.description)}`);
    if (item.capabilities?.length) { lines.push('- 核心能力：'); item.capabilities.forEach(value => lines.push(`  - ${escapeMarkdown(value)}`)); }
    if (item.skills?.length) { lines.push('- Skills 与扩展：'); item.skills.forEach(skill => lines.push(`  - **${escapeMarkdown(skill.name)}**（${escapeMarkdown(skill.type)}）：${escapeMarkdown(skill.desc)}`)); }
    lines.push('');
  });
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `AI-Agent-Report-${new Date().toISOString().slice(0, 10)}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
  showToast('Markdown 报告已导出', 'success');
}

function downloadAgentExport(format) {
  if (!state.scanData) return showToast('请先完成扫描', 'error');
  const anchor = document.createElement('a');
  anchor.href = `/api/skills/export?format=${encodeURIComponent(format)}`;
  anchor.click();
  showToast(format === 'json' ? 'Agent JSON 已导出' : '紧凑 Agent 上下文已导出', 'success');
}

async function copyAgentQuery() {
  const endpoint = `${location.origin}/api/skills/search?q=<任务关键词>&limit=12`;
  try {
    await navigator.clipboard.writeText(endpoint);
    showToast('Agent 查询地址已复制', 'success');
  } catch {
    const input = document.createElement('textarea');
    input.value = endpoint;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    showToast(copied ? 'Agent 查询地址已复制' : '浏览器不允许复制，请手动复制', copied ? 'success' : 'error');
  }
}

function initEvents() {
  el.rescan_btn.addEventListener('click', fetchScanData);
  el.export_btn.addEventListener('click', exportReport);
  document.querySelector('[data-export]').addEventListener('click', () => document.getElementById('agent-share-panel').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  el.export_agent_json_btn.addEventListener('click', () => downloadAgentExport('json'));
  el.export_agent_llms_btn.addEventListener('click', () => downloadAgentExport('llms'));
  el.copy_agent_query_btn.addEventListener('click', copyAgentQuery);
  document.querySelector('[data-focus-search]').addEventListener('click', () => { el.search_input.focus(); el.search_input.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  el.search_input.addEventListener('input', event => { state.searchQuery = event.target.value; renderCards(); });
  el.category_filters.addEventListener('click', event => { const target = event.target.closest('[data-category]'); if (!target) return; state.activeCategory = target.dataset.category; updateActiveFilter(); renderCards(); });
  el.modal_skill_search.addEventListener('input', event => { state.modalSkillQuery = event.target.value; renderModalSkills(); });
  el.modal_close_btn.addEventListener('click', returnToOverview);
  el.modal_cancel_btn.addEventListener('click', returnToOverview);
  window.addEventListener('popstate', syncRoute);
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); el.search_input.focus(); }
    if (event.key === 'Escape' && !el.detail_page.hidden) returnToOverview();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  el.agent_query_endpoint.textContent = `${location.origin}/api/skills/search?q=<任务关键词>&limit=12`;
  initEvents();
  fetchScanData();
});
