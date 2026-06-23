import { storageLocalGet, storageLocalSet } from './browser.js';

const ERROR_LOG_KEY = 'errorLogs';
const MAX_ERROR_LOGS = 50;

let memoryCache = null;
let memoryCacheTime = 0;
const MEMORY_TTL = 3000;

export async function recordErrorLog({ stage, message, detail, pageUrl, stack }) {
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
  const next = [entry, ...errorLogs].slice(0, MAX_ERROR_LOGS);
  await storageLocalSet({ [ERROR_LOG_KEY]: next });
  memoryCache = next;
  memoryCacheTime = Date.now();
  return entry;
}

export async function getErrorLogs(force = false) {
  if (!force && memoryCache && Date.now() - memoryCacheTime < MEMORY_TTL) {
    return memoryCache;
  }
  const { errorLogs = [] } = await storageLocalGet(ERROR_LOG_KEY);
  memoryCache = errorLogs;
  memoryCacheTime = Date.now();
  return errorLogs;
}

export async function clearErrorLogs() {
  await storageLocalSet({ [ERROR_LOG_KEY]: [] });
  memoryCache = [];
  memoryCacheTime = Date.now();
}

export function invalidateErrorLogCache() {
  memoryCache = null;
}

export function formatErrorTime(iso) {
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return iso;
  }
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderErrorLogs(container, logs) {
  if (!container) return;
  if (!logs.length) {
    container.textContent = '';
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '暂无报错记录';
    container.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const log of logs) {
    const details = document.createElement('details');
    details.className = 'error-item';

    const summary = document.createElement('summary');
    const timeSpan = document.createElement('span');
    timeSpan.className = 'error-time';
    timeSpan.textContent = formatErrorTime(log.time);

    const stageSpan = document.createElement('span');
    stageSpan.className = 'error-stage';
    stageSpan.textContent = log.stage;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'error-msg';
    msgSpan.textContent = log.message;

    summary.append(timeSpan, stageSpan, msgSpan);
    details.appendChild(summary);

    if (log.pageUrl || log.detail || log.stack) {
      const detailDiv = document.createElement('div');
      detailDiv.className = 'error-detail';
      if (log.pageUrl) {
        const pageDiv = document.createElement('div');
        pageDiv.innerHTML = `<strong>页面：</strong>${escapeHtml(log.pageUrl)}`;
        detailDiv.appendChild(pageDiv);
      }
      if (log.detail) {
        const pre = document.createElement('pre');
        pre.textContent = log.detail;
        detailDiv.appendChild(pre);
      }
      if (log.stack) {
        const pre = document.createElement('pre');
        pre.className = 'error-stack';
        pre.textContent = log.stack;
        detailDiv.appendChild(pre);
      }
      details.appendChild(detailDiv);
    }

    frag.appendChild(details);
  }

  container.textContent = '';
  container.appendChild(frag);
}
