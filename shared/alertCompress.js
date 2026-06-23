/** 压缩告警数据，减少 AI 请求体积以加快研判速度 */
const LONG_FIELD_LIMIT = 1000;
const MAX_DECODED = 8;

export function compressAlertData(alertData) {
  const fields = {};
  for (const [k, v] of Object.entries(alertData?.fields || {})) {
    const s = String(v);
    fields[k] = s.length > LONG_FIELD_LIMIT
      ? `${s.slice(0, LONG_FIELD_LIMIT)}\n...(截断，共 ${s.length} 字符)`
      : s;
  }

  const compressed = {
    pageTitle: alertData?.pageTitle || '',
    pageUrl: alertData?.pageUrl || '',
    scrapedAt: alertData?.scrapedAt || '',
    fields,
    base64Decoded: (alertData?.base64Decoded || []).slice(0, MAX_DECODED)
  };

  return compressed;
}

export function estimatePayloadSize(data) {
  return JSON.stringify(data).length;
}
