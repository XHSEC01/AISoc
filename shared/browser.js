/** Chrome / Edge（Chromium）共用扩展 API */
export const api = typeof globalThis.chrome !== 'undefined'
  ? globalThis.chrome
  : globalThis.browser;

const CONNECTION_ERROR = /Receiving end does not exist|Could not establish connection|context invalidated/i;

export function isConnectionError(err) {
  const msg = err?.message || String(err || '');
  return CONNECTION_ERROR.test(msg);
}

export function isScrapeableUrl(url) {
  if (!url) return false;
  const blocked = /^(chrome|edge|about|devtools|view-source|chrome-extension|extension|moz-extension):/i;
  return !blocked.test(url);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function openSidePanel(tabId) {
  if (api.sidePanel?.open && tabId) {
    await api.sidePanel.open({ tabId });
  }
}

export function onMessage(listener) {
  api.runtime.onMessage.addListener(listener);
}

export async function sendRuntimeMessage(message, retries = 2) {
  let lastError;
  for (let i = 0; i <= retries; i++) {
    try {
      return await api.runtime.sendMessage(message);
    } catch (e) {
      lastError = e;
      if (!isConnectionError(e) || i === retries) break;
      await sleep(200 * (i + 1));
    }
  }
  throw lastError || new Error('无法连接扩展后台，请重新加载扩展后重试');
}

export async function queryActiveTab() {
  const tabs = await api.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

export async function injectContentScript(tabId) {
  if (!api.scripting?.executeScript) {
    throw new Error('当前浏览器不支持脚本注入，请刷新 SOC 页面后重试');
  }
  await api.scripting.executeScript({
    target: { tabId, allFrames: false },
    files: ['content/scraper.js']
  });
}

export async function sendTabMessage(tabId, message, { inject = true, retries = 1 } = {}) {
  let lastError;
  for (let i = 0; i <= retries; i++) {
    try {
      return await api.tabs.sendMessage(tabId, message);
    } catch (e) {
      lastError = e;
      if (!isConnectionError(e) || i === retries) break;
      if (inject) {
        await injectContentScript(tabId);
        await sleep(100);
      }
    }
  }
  throw lastError;
}

export async function scrapeAlertFromTab(tab) {
  if (!tab?.id) throw new Error('无法获取当前标签页');
  if (!isScrapeableUrl(tab.url)) {
    throw new Error('当前页面不支持抓取，请先打开 SOC 告警详情页（不能是浏览器设置页或空白页）');
  }

  let resp;
  try {
    resp = await sendTabMessage(tab.id, { type: 'SCRAPE_ALERT' }, { inject: true, retries: 2 });
  } catch (e) {
    if (isConnectionError(e)) {
      throw new Error('页面脚本未就绪，请刷新 SOC 告警详情页（F5）后重试');
    }
    throw e;
  }

  if (!resp?.ok) {
    throw new Error(resp?.error || '告警详情抓取失败，请确认已打开 SOC 告警详情页');
  }
  return resp.data;
}

export async function storageLocalGet(keys) {
  return api.storage.local.get(keys);
}

export async function storageLocalSet(data) {
  return api.storage.local.set(data);
}

export async function storageLocalRemove(keys) {
  return api.storage.local.remove(keys);
}

export async function storageSyncGet(keys) {
  return api.storage.sync.get(keys);
}

export async function storageSyncSet(data) {
  return api.storage.sync.set(data);
}
