import {
  $, showStatus, setLoading, renderAnalysisResult, formatDurationSec,
  sendMessage, bindConfigForm, readConfigForm
} from '../shared/ui.js';
import { runAlertAnalysis, cancelAlertAnalysis, AnalysisCancelledError } from '../shared/analysis.js';
import { getErrorLogs, clearErrorLogs, renderErrorLogs, escapeHtml, invalidateErrorLogCache } from '../shared/errorLog.js';
import { storageLocalGet, storageLocalRemove } from '../shared/browser.js';

const btnAnalyze = $('#btnAnalyze');
const btnCancelAnalyze = $('#btnCancelAnalyze');
const btnSettings = $('#btnSettings');
const btnErrors = $('#btnErrors');
const progressEl = $('#progress');
const statusEl = $('#status');
const alertFields = $('#alertFields');
const resultEl = $('#result');
const errorSection = $('#errorSection');
const errorLogsEl = $('#errorLogs');
const settingsDialog = $('#settingsDialog');
const configForm = $('#configForm');

let configLoaded = false;
let errorLogsRendered = false;

function renderFields(fields) {
  if (!fields || !Object.keys(fields).length) {
    alertFields.innerHTML = '<p class="empty">未抓取到告警字段，请打开 SOC 告警详情页后重试。</p>';
    return;
  }
  alertFields.innerHTML = Object.entries(fields)
    .map(([k, v]) => {
      const val = String(v).length > 600
        ? `<details><summary>${escapeHtml(String(v).slice(0, 80))}...</summary><pre>${escapeHtml(v)}</pre></details>`
        : `<span>${escapeHtml(v)}</span>`;
      return `<div class="field-row"><div class="field-key">${escapeHtml(k)}</div><div class="field-val">${val}</div></div>`;
    })
    .join('');
}

function renderResult(result) {
  if (!result?.content) {
    resultEl.textContent = '暂无研判结果。';
    return;
  }
  const duration = result.durationSec != null
    ? `<div class="analysis-meta">研判耗时：${formatDurationSec(result.durationSec)}${result.aiDurationSec != null ? `（AI ${formatDurationSec(result.aiDurationSec)}）` : ''}</div>`
    : '';
  resultEl.innerHTML = duration + renderAnalysisResult(result.content);
}

async function loadErrorLogsLazy(force = false) {
  if (!force && errorLogsRendered) return;
  if (!errorLogsRendered) {
    errorLogsEl.innerHTML = '<p class="empty">加载中...</p>';
  }
  const logs = await getErrorLogs(force);
  renderErrorLogs(errorLogsEl, logs);
  errorLogsRendered = true;
}

async function loadConfigLazy() {
  if (configLoaded) return;
  configLoaded = true;
  const resp = await sendMessage('GET_CONFIG');
  if (resp?.ok) await bindConfigForm(configForm, resp.config, $('#modelFetchStatus', configForm));
}

async function runAnalysis() {
  setLoading(btnAnalyze, true, '研判中...');
  btnCancelAnalyze.hidden = false;
  showStatus(statusEl, '');

  try {
    await runAlertAnalysis({
      progressContainer: progressEl,
      onStatus: (text, type) => showStatus(statusEl, text, type),
      onPreview: (alertData) => renderFields(alertData.fields),
      onResult: (result) => renderResult(result)
    });
  } catch (e) {
    if (!(e instanceof AnalysisCancelledError)) {
      invalidateErrorLogCache();
      errorLogsRendered = false;
      errorSection.hidden = false;
      loadErrorLogsLazy(true);
    }
  } finally {
    btnCancelAnalyze.hidden = true;
    setLoading(btnAnalyze, false);
  }
}

btnCancelAnalyze.addEventListener('click', () => {
  cancelAlertAnalysis();
  showStatus(statusEl, '正在取消研判...', 'warning');
});

btnAnalyze.addEventListener('click', runAnalysis);

btnSettings.addEventListener('click', () => {
  settingsDialog.showModal();
  requestAnimationFrame(() => loadConfigLazy());
});

btnErrors.addEventListener('click', () => {
  errorSection.hidden = !errorSection.hidden;
  if (!errorSection.hidden) loadErrorLogsLazy();
});

$('#btnClearErrors')?.addEventListener('click', async () => {
  await clearErrorLogs();
  errorLogsRendered = false;
  loadErrorLogsLazy(true);
});

$('#btnCloseDialog').addEventListener('click', () => settingsDialog.close());

configForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const config = readConfigForm(configForm);
  if (!config.model) {
    showStatus($('#modelFetchStatus', configForm), '请先获取并选择模型', 'error');
    return;
  }
  await sendMessage('SAVE_CONFIG', { config });
  settingsDialog.close();
});

async function loadCached() {
  const stored = await storageLocalGet([
    'lastAlertData', 'lastLogData', 'lastAnalysis', 'pendingAnalysis'
  ]);
  const alertData = stored.lastAlertData || stored.lastLogData;
  if (alertData) renderFields(alertData.fields);
  if (stored.lastAnalysis) renderResult(stored.lastAnalysis);
  if (stored.pendingAnalysis) {
    await storageLocalRemove('pendingAnalysis');
    runAnalysis();
  }
}

loadCached();
