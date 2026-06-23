import {
  sendRuntimeMessage,
  queryActiveTab,
  scrapeAlertFromTab,
  storageLocalGet,
  storageLocalSet,
  openSidePanel
} from './browser.js';

export const PRESET_API_BASES = [
  { label: 'OpenAI', value: 'https://api.openai.com/v1' },
  { label: 'DeepSeek', value: 'https://api.deepseek.com/v1' },
  { label: '阿里云百炼', value: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { label: '智谱 AI', value: 'https://open.bigmodel.cn/api/paas/v4' },
  { label: '本地 Ollama', value: 'http://localhost:11434/v1' }
];

const MODEL_CACHE_KEY = 'cachedModels';
const MODEL_CACHE_TTL = 3600000;

export function $(sel, root = document) {
  return root.querySelector(sel);
}

export function showStatus(el, text, type = 'info') {
  if (!el) return;
  el.textContent = text;
  el.className = `status status-${type}`;
  el.hidden = !text;
}

export function setLoading(btn, loading, label = '研判中...') {
  if (!btn) return;
  btn.disabled = loading;
  if (loading) {
    btn.dataset.origText = btn.textContent;
    btn.textContent = label;
  } else if (btn.dataset.origText) {
    btn.textContent = btn.dataset.origText;
  }
}

export function formatDurationSec(sec) {
  if (sec == null || Number.isNaN(sec)) return '';
  const n = Math.max(0, Math.round(Number(sec)));
  return `${n} 秒`;
}

export function renderAnalysisResult(text) {
  if (!text) return '';
  const escaped = String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div class="analysis-result">${escaped}</div>`;
}

/** @deprecated 使用 renderAnalysisResult */
export function renderMarkdownSimple(text) {
  return renderAnalysisResult(text);
}

export async function sendMessage(type, payload = {}) {
  return sendRuntimeMessage({ type, ...payload });
}

export async function scrapeCurrentTab() {
  const tab = await queryActiveTab();
  return scrapeAlertFromTab(tab);
}

function escapeAttr(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function populateModelSelect(modelEl, models, selectedModel) {
  if (!modelEl) return;
  if (!models.length) {
    modelEl.innerHTML = '<option value="">未获取到模型</option>';
    return;
  }
  modelEl.innerHTML = models
    .map((m) => `<option value="${escapeAttr(m)}">${escapeAttr(m)}</option>`)
    .join('');
  if (selectedModel && models.includes(selectedModel)) {
    modelEl.value = selectedModel;
  }
}

function setModelSelectSaved(modelEl, model) {
  if (!modelEl) return;
  if (model) {
    modelEl.innerHTML = `<option value="${escapeAttr(model)}" selected>${escapeAttr(model)}</option>`;
  } else {
    modelEl.innerHTML = '<option value="">点击「获取模型」加载列表</option>';
  }
}

async function getCachedModels(apiBaseUrl) {
  const { [MODEL_CACHE_KEY]: cached } = await storageLocalGet(MODEL_CACHE_KEY);
  if (!cached || cached.url !== apiBaseUrl) return null;
  if (Date.now() - cached.time > MODEL_CACHE_TTL) return null;
  return cached.models || null;
}

async function saveModelCache(apiBaseUrl, models) {
  await storageLocalSet({
    [MODEL_CACHE_KEY]: { url: apiBaseUrl, models, time: Date.now() }
  });
}

export async function refreshModelList(form, selectedModel, statusEl, { silent = false } = {}) {
  const apiBaseUrl = $('#apiBaseUrl', form)?.value?.trim();
  const apiKey = $('#apiKey', form)?.value?.trim() || '';
  const modelEl = $('#model', form);
  const btnFetch = $('#btnFetchModels', form);

  if (!apiBaseUrl) {
    if (!silent) showStatus(statusEl, '请先填写 API Base URL', 'error');
    return [];
  }

  setLoading(btnFetch, true, '获取中...');
  if (!silent) showStatus(statusEl, '正在获取模型列表...', 'info');

  try {
    const resp = await sendMessage('FETCH_MODELS', { apiBaseUrl, apiKey });
    if (!resp?.ok) throw new Error(resp?.error || '获取模型失败');

    const models = resp.models || [];
    populateModelSelect(modelEl, models, selectedModel);
    await saveModelCache(apiBaseUrl, models);
    if (!silent) showStatus(statusEl, `已加载 ${models.length} 个模型`, 'success');
    return models;
  } catch (e) {
    if (!silent) {
      populateModelSelect(modelEl, [], '');
      showStatus(statusEl, e.message, 'error');
    }
    return [];
  } finally {
    setLoading(btnFetch, false);
  }
}

export function initConfigForm(form, statusEl) {
  if (form.dataset.aisocInit) return;
  form.dataset.aisocInit = '1';

  const presetSelect = $('#apiPreset', form);
  const apiBase = $('#apiBaseUrl', form);
  const btnFetch = $('#btnFetchModels', form);

  if (presetSelect && apiBase) {
    presetSelect.innerHTML = '<option value="">自定义 URL</option>'
      + PRESET_API_BASES.map((p) => `<option value="${p.value}">${p.label}</option>`).join('');
    presetSelect.addEventListener('change', () => {
      if (presetSelect.value) apiBase.value = presetSelect.value;
    });
  }

  btnFetch?.addEventListener('click', async (e) => {
    e.preventDefault();
    const model = $('#model', form)?.value;
    await refreshModelList(form, model, statusEl);
  });
}

/** 仅填充表单，不发起网络请求（模型列表用本地缓存或已保存项） */
export async function bindConfigForm(form, config, statusEl) {
  initConfigForm(form, statusEl);

  const apiBase = $('#apiBaseUrl', form);
  const apiKey = $('#apiKey', form);
  const temperature = $('#temperature', form);
  const presetSelect = $('#apiPreset', form);
  const modelEl = $('#model', form);

  if (apiBase) apiBase.value = config.apiBaseUrl || '';
  if (apiKey) apiKey.value = config.apiKey || '';
  if (temperature) temperature.value = config.temperature ?? 0.2;

  if (presetSelect) {
    const match = PRESET_API_BASES.find((p) => p.value === config.apiBaseUrl);
    presetSelect.value = match ? match.value : '';
  }

  if (!modelEl) return;

  if (config.apiBaseUrl) {
    const cached = await getCachedModels(config.apiBaseUrl);
    if (cached?.length) {
      populateModelSelect(modelEl, cached, config.model);
      return;
    }
  }

  setModelSelectSaved(modelEl, config.model);
}

export function readConfigForm(form) {
  return {
    apiBaseUrl: $('#apiBaseUrl', form)?.value?.trim() || 'https://api.openai.com/v1',
    apiKey: $('#apiKey', form)?.value?.trim() || '',
    model: $('#model', form)?.value?.trim() || '',
    temperature: parseFloat($('#temperature', form)?.value) || 0.1,
    maxTokens: 2048
  };
}

export { openSidePanel };
