import {
  openSidePanel,
  onMessage,
  storageLocalGet,
  storageLocalSet,
  storageSyncGet,
  storageSyncSet
} from '../shared/browser.js';
import { compressAlertData } from '../shared/alertCompress.js';
import {
  ANALYSIS_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  buildRetryUserPrompt,
  extractMessageContent,
  validateAnalysisFormat
} from '../shared/aiFormat.js';

const DEFAULT_CONFIG = {
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: '',
  temperature: 0.1,
  maxTokens: 2048
};

const ERROR_LOG_KEY = 'errorLogs';
const MAX_ERROR_LOGS = 50;

let configCache = null;
let configCacheTime = 0;
const CONFIG_CACHE_TTL = 60000;

async function getConfig(force = false) {
  if (!force && configCache && Date.now() - configCacheTime < CONFIG_CACHE_TTL) {
    return configCache;
  }
  const [synced, local] = await Promise.all([
    storageSyncGet(DEFAULT_CONFIG),
    storageLocalGet(['apiKey'])
  ]);
  configCache = { ...DEFAULT_CONFIG, ...synced, ...local };
  configCacheTime = Date.now();
  return configCache;
}

async function saveConfig(config) {
  const { apiKey, ...toSave } = config;
  await storageSyncSet(toSave);
  await storageLocalSet({ apiKey: apiKey || '' });
  configCache = { ...DEFAULT_CONFIG, ...toSave, apiKey: apiKey || '' };
  configCacheTime = Date.now();
}

async function recordErrorLog({ stage, message, detail, pageUrl, stack }) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    time: new Date().toISOString(),
    stage: stage || '未知环节',
    message: message || '未知错误',
    detail: detail || '',
    pageUrl: pageUrl || '',
    stack: stack || ''
  };
  const { errorLogs = [] } = await storageLocalGet(ERROR_LOG_KEY);
  await storageLocalSet({
    [ERROR_LOG_KEY]: [entry, ...errorLogs].slice(0, MAX_ERROR_LOGS)
  });
  return entry;
}

async function fetchModels(apiBaseUrl, apiKey) {
  const baseUrl = (apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl).replace(/\/$/, '');
  if (!baseUrl) throw new Error('请填写 API Base URL');

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const resp = await fetch(`${baseUrl}/models`, { method: 'GET', headers });
  const data = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    const errMsg = data.error?.message || data.message || `HTTP ${resp.status}`;
    throw new Error(errMsg);
  }

  const models = (data.data || data.models || [])
    .map((m) => (typeof m === 'string' ? m : (m.id || m.name)))
    .filter(Boolean);

  return [...new Set(models)].sort((a, b) => a.localeCompare(b));
}

let activeAnalysisAbort = null;
let analysisCancelledByUser = false;

function cancelActiveAnalysis() {
  analysisCancelledByUser = true;
  activeAnalysisAbort?.abort();
}

async function requestChatCompletion(config, userContent, maxTokens) {
  const apiKey = config.apiKey?.trim();
  const model = config.model?.trim();
  const baseUrl = (config.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl).replace(/\/$/, '');
  const url = `${baseUrl}/chat/completions`;

  const body = {
    model,
    temperature: config.temperature ?? 0.1,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: ANALYSIS_SYSTEM_PROMPT },
      { role: 'user', content: userContent }
    ]
  };

  const controller = new AbortController();
  activeAnalysisAbort = controller;
  analysisCancelledByUser = false;
  const timeout = setTimeout(() => controller.abort(), 120000);

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error?.message || data.message || `HTTP ${resp.status}`;
      throw new Error(errMsg);
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') {
      if (analysisCancelledByUser) {
        const err = new Error('CANCELLED');
        err.code = 'CANCELLED';
        throw err;
      }
      throw new Error('AI 请求超时（120秒），请检查网络或更换模型');
    }
    throw e;
  } finally {
    clearTimeout(timeout);
    if (activeAnalysisAbort === controller) activeAnalysisAbort = null;
  }
}

async function callAI(config, alertData) {
  if (!config.apiKey?.trim()) throw new Error('请先在插件设置中配置 API Key');
  if (!config.model?.trim()) throw new Error('请先在设置中获取并选择模型');

  const compressed = compressAlertData(alertData);
  const basePrompt = buildAnalysisUserPrompt(compressed);
  const tokenSteps = [
    Math.min(config.maxTokens ?? 2048, 4096),
    Math.min(Math.max(config.maxTokens ?? 2048, 2048), 4096)
  ];

  let lastReason = '';
  let lastError = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    const userContent = attempt === 0 ? basePrompt : buildRetryUserPrompt(basePrompt);
    const maxTokens = tokenSteps[attempt];

    const data = await requestChatCompletion(config, userContent, maxTokens);
    const { content, finishReason } = extractMessageContent(data);
    lastReason = finishReason;

    if (!content) {
      if (finishReason === 'reasoning_only') {
        throw new Error('当前模型为推理模型且未返回正文，请换用 deepseek-chat / gpt-4o-mini 等标准对话模型');
      }
      lastError = `AI 返回内容为空 (finish_reason: ${finishReason || 'unknown'})`;
      continue;
    }

    const check = validateAnalysisFormat(content);
    if (!check.valid && attempt === 0) {
      lastError = `格式不完整，缺少: ${check.missing.join('、')}`;
      continue;
    }

    return {
      content,
      model: config.model,
      usage: data.usage,
      formatValid: check.valid
    };
  }

  throw new Error(
    lastError || `AI 返回内容为空 (${lastReason})，请换用 gpt-4o-mini、deepseek-chat 等标准模型后重试`
  );
}

onMessage((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'GET_CONFIG') {
        sendResponse({ ok: true, config: await getConfig() });
      } else if (msg.type === 'SAVE_CONFIG') {
        await saveConfig(msg.config);
        sendResponse({ ok: true });
      } else if (msg.type === 'ANALYZE_ALERT') {
        const config = await getConfig();
        const result = await callAI(config, msg.alertData);
        sendResponse({ ok: true, result });
      } else if (msg.type === 'FETCH_MODELS') {
        const models = await fetchModels(msg.apiBaseUrl, msg.apiKey);
        sendResponse({ ok: true, models });
      } else if (msg.type === 'GET_ERROR_LOGS') {
        const { errorLogs = [] } = await storageLocalGet(ERROR_LOG_KEY);
        sendResponse({ ok: true, logs: errorLogs });
      } else if (msg.type === 'CLEAR_ERROR_LOGS') {
        await storageLocalSet({ [ERROR_LOG_KEY]: [] });
        sendResponse({ ok: true });
      } else if (msg.type === 'CANCEL_ANALYZE') {
        cancelActiveAnalysis();
        sendResponse({ ok: true });
      } else if (msg.type === 'OPEN_SIDE_PANEL') {
        const tabId = sender.tab?.id;
        if (tabId) await openSidePanel(tabId);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: '未知消息类型' });
      }
    } catch (e) {
      if (msg.type === 'ANALYZE_ALERT' && (e.code === 'CANCELLED' || e.message === 'CANCELLED')) {
        sendResponse({ ok: false, error: 'CANCELLED' });
        return;
      }
      if (['FETCH_MODELS'].includes(msg.type)) {
        await recordErrorLog({
          stage: '获取模型列表',
          message: e.message,
          detail: msg.apiBaseUrl || '',
          stack: e.stack
        });
      }
      sendResponse({ ok: false, error: e.message });
    }
  })();
  return true;
});
