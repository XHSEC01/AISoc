import {
  $, showStatus, setLoading, renderAnalysisResult, formatDurationSec,
  sendMessage, bindConfigForm, readConfigForm, openSidePanel
} from '../shared/ui.js';
import { runAlertAnalysis, cancelAlertAnalysis, AnalysisCancelledError } from '../shared/analysis.js';
import { getErrorLogs, clearErrorLogs, renderErrorLogs, invalidateErrorLogCache } from '../shared/errorLog.js';
import { queryActiveTab } from '../shared/browser.js';

const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.tab-panel');
const btnAnalyze = $('#btnAnalyze');
const btnCancelAnalyze = $('#btnCancelAnalyze');
const btnOpenPanel = $('#btnOpenPanel');
const progressEl = $('#progress');
const statusEl = $('#status');
const previewEl = $('#preview');
const previewText = $('#previewText');
const fieldCountEl = $('#fieldCount');
const resultEl = $('#result');
const configForm = $('#configForm');
const saveStatusEl = $('#saveStatus');
const errorLogsEl = $('#errorLogs');

let configLoaded = false;
let errorLogsRendered = false;

function switchTab(tab) {
  tabs.forEach((t) => t.classList.remove('active'));
  panels.forEach((p) => p.classList.remove('active'));
  tab.classList.add('active');
  document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    switchTab(tab);
    const name = tab.dataset.tab;
    if (name === 'settings') loadConfigLazy();
    if (name === 'errors') loadErrorLogsLazy();
  });
});

function loadConfigLazy() {
  if (configLoaded) return;
  configLoaded = true;
  requestAnimationFrame(() => loadConfig());
}

async function loadConfig() {
  const resp = await sendMessage('GET_CONFIG');
  if (resp?.ok) await bindConfigForm(configForm, resp.config, saveStatusEl);
}

async function loadErrorLogsLazy(force = false) {
  if (!force && errorLogsRendered) return;
  if (!errorLogsRendered) {
    errorLogsEl.innerHTML = '<p class="empty">加载中...</p>';
  }
  requestAnimationFrame(async () => {
    const logs = await getErrorLogs(force);
    renderErrorLogs(errorLogsEl, logs);
    errorLogsRendered = true;
  });
}

configForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const config = readConfigForm(configForm);
  if (!config.model) {
    showStatus(saveStatusEl, '请先获取并选择模型', 'error');
    return;
  }
  const resp = await sendMessage('SAVE_CONFIG', { config });
  showStatus(saveStatusEl, resp?.ok ? '配置已保存' : (resp?.error || '保存失败'), resp?.ok ? 'success' : 'error');
});

$('#btnRefreshErrors')?.addEventListener('click', () => loadErrorLogsLazy(true));
$('#btnClearErrors')?.addEventListener('click', async () => {
  await clearErrorLogs();
  errorLogsRendered = false;
  loadErrorLogsLazy(true);
});

btnOpenPanel.addEventListener('click', async () => {
  const tab = await queryActiveTab();
  if (tab?.id) await openSidePanel(tab.id);
});

btnCancelAnalyze.addEventListener('click', () => {
  cancelAlertAnalysis();
  showStatus(statusEl, '正在取消研判...', 'warning');
});

btnAnalyze.addEventListener('click', async () => {
  showStatus(statusEl, '');
  resultEl.hidden = true;
  previewEl.hidden = true;
  btnCancelAnalyze.hidden = false;
  setLoading(btnAnalyze, true, '研判中...');

  try {
    await runAlertAnalysis({
      progressContainer: progressEl,
      onStatus: (text, type) => showStatus(statusEl, text, type),
      onPreview: (alertData) => {
        previewEl.hidden = false;
        fieldCountEl.textContent = `(${alertData.fieldCount})`;
        const preview = Object.entries(alertData.fields)
          .slice(0, 12)
          .map(([k, v]) => `${k}: ${String(v).slice(0, 120)}${String(v).length > 120 ? '...' : ''}`)
          .join('\n');
        previewText.textContent = preview || alertData.rawTextPreview?.slice(0, 500) || '未识别到告警字段';
      },
      onResult: (result) => {
        resultEl.hidden = false;
        const duration = result.durationSec != null ? ` · 研判 ${formatDurationSec(result.durationSec)}` : '';
        resultEl.innerHTML = `<h3>研判报告 <small>(${result.model}${duration})</small></h3><div class="markdown">${renderAnalysisResult(result.content)}</div>`;
      }
    });
  } catch (e) {
    if (!(e instanceof AnalysisCancelledError)) {
      invalidateErrorLogCache();
      errorLogsRendered = false;
    }
  } finally {
    btnCancelAnalyze.hidden = true;
    setLoading(btnAnalyze, false);
  }
});
