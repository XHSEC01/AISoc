import { sendMessage, scrapeCurrentTab } from './ui.js';
import { AnalysisProgress, ANALYSIS_STEPS } from './progress.js';
import { recordErrorLog } from './errorLog.js';
import { compressAlertData } from './alertCompress.js';
import { queryActiveTab, storageLocalSet } from './browser.js';

export class AnalysisCancelledError extends Error {
  constructor() {
    super('研判已取消');
    this.name = 'AnalysisCancelledError';
  }
}

let analysisGeneration = 0;
let analysisRunning = false;

export function isAnalysisRunning() {
  return analysisRunning;
}

export function cancelAlertAnalysis() {
  analysisGeneration += 1;
  sendMessage('CANCEL_ANALYZE').catch(() => {});
}

function assertNotCancelled(gen) {
  if (gen !== analysisGeneration) throw new AnalysisCancelledError();
}

export async function runAlertAnalysis({ progressContainer, onPreview, onResult, onStatus }) {
  analysisGeneration += 1;
  const gen = analysisGeneration;
  analysisRunning = true;

  const progress = new AnalysisProgress(progressContainer);
  progress.reset();
  const analysisStartAt = Date.now();

  let alertData = null;
  let pageUrl = '';

  try {
    progress.startStep(0);
    onStatus?.('正在连接告警页面...', 'info');
    const tab = await queryActiveTab();
    assertNotCancelled(gen);
    pageUrl = tab?.url || '';
    if (!tab?.id) throw new Error('无法获取当前浏览器标签页');
    progress.completeStep(0);

    progress.startStep(1);
    onStatus?.('正在抓取告警详情...', 'info');
    alertData = await scrapeCurrentTab();
    assertNotCancelled(gen);
    pageUrl = alertData.pageUrl || pageUrl;
    progress.completeStep(1);

    progress.startStep(2);
    onStatus?.('正在解析告警字段...', 'info');
    onPreview?.(alertData);
    progress.completeStep(2);

    progress.startStep(3);
    const compressed = compressAlertData(alertData);
    onStatus?.('正在提交 AI 研判...', 'info');
    progress.completeStep(3);

    progress.startStep(4);
    const aiStartAt = Date.now();
    assertNotCancelled(gen);
    const resp = await sendMessage('ANALYZE_ALERT', { alertData: compressed });
    assertNotCancelled(gen);
    if (!resp?.ok) {
      if (resp?.error === 'CANCELLED' || resp?.error?.includes('取消')) {
        throw new AnalysisCancelledError();
      }
      throw new Error(resp?.error || 'AI 研判失败');
    }
    progress.completeStep(4);

    const durationSec = Math.round((Date.now() - analysisStartAt) / 1000);
    const aiDurationSec = Math.round((Date.now() - aiStartAt) / 1000);
    const result = {
      ...resp.result,
      durationSec,
      aiDurationSec
    };

    progress.startStep(5);
    onResult?.(result, alertData);
    progress.completeStep(5);
    progress.complete();
    onStatus?.(`研判完成 (${result.model}) · 耗时 ${durationSec} 秒`, 'success');

    storageLocalSet({
      lastAlertData: alertData,
      lastAnalysis: result
    });

    return { alertData, result };
  } catch (e) {
    if (e instanceof AnalysisCancelledError) {
      progress.hide();
      onStatus?.('研判已取消', 'warning');
      throw e;
    }

    const failIndex = progress.currentIndex >= 0 ? progress.currentIndex : 0;
    progress.failStep(failIndex);

    const stage = progress.currentIndex >= 0
      ? ANALYSIS_STEPS[progress.currentIndex]?.label
      : '告警分析';

    await recordErrorLog({
      stage,
      message: e.message,
      detail: alertData ? `已抓取 ${alertData.fieldCount} 个字段` : '',
      pageUrl,
      stack: e.stack
    });

    onStatus?.(e.message, 'error');
    throw e;
  } finally {
    analysisRunning = false;
  }
}
