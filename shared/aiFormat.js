/** AI 研判固定输出格式与响应解析 */

export const ANALYSIS_SYSTEM_PROMPT = `你是 SOC 告警研判专家。无论用户使用何种大模型，你必须且只能按下列固定模板输出研判结果。

【硬性规则】
1. 必须输出全部 6 个章节，标题文字不可更改、不可省略、不可合并
2. 禁止使用 Markdown 标题(#)、禁止 JSON、禁止表格
3. 置信度必须是 0-100 的整数百分比
4. 研判结论四选一：确认为误报 / 攻击成功 / 攻击未遂 / 需人工复核
5. emoji 与结论对应：误报=🟢、攻击成功=🔴、攻击未遂=🟡、需人工复核=🟠
6. 证据链标题：误报用「误报证据链」，攻击成功/未遂用「攻击证据链」，需人工复核用「复核证据链」

【固定输出模板——逐字保留章节名】

【研判结论】{emoji} {结论四选一} (置信度 {N}%)
【触发规则】{数据源规则名称或告警规则，未知则写「未知」}
【攻击特征载荷】{从 HTTP请求头/请求体/URI/URI资源路径/告警事件 提取的关键攻击片段；无则写「无明确载荷」}
------------------------------------------------
📋 {误报证据链|攻击证据链|复核证据链} (AI 归因逻辑)
  • 来源环境：{源IP、源端口及内外网/历史行为判断}
  • 请求对象：{URI/URI资源路径/域名}
  • 关键{误报|攻击|复核}因子：
    ① {结合响应包/HTTP响应头/HTTP响应体/攻击类型的分析点1}
    ② {分析点2}
    ③ {分析点3，无则写「无」}
  • AI 综合定性：{一句话总结}

🛠 处置建议与规则优化
  • {可执行建议1}
  • {可执行建议2}
  • {规则优化或跟进建议3}

只输出上述模板填充后的正文，不要任何前言或后记。`;

export function buildAnalysisUserPrompt(alertData) {
  const fieldsText = Object.entries(alertData?.fields || {})
    .map(([k, v]) => `${k}:\n${v}`)
    .join('\n\n');

  const decodedText = (alertData?.base64Decoded || []).length
    ? `\n\n【Base64解码】\n${alertData.base64Decoded.map((d) => d.decoded).join('\n')}`
    : '';

  return `请研判以下 SOC 告警，严格按系统要求的固定模板输出。

页面: ${alertData?.pageTitle || '未知'}
URL: ${alertData?.pageUrl || '未知'}

【告警数据】
${fieldsText || '（无结构化字段）'}${decodedText}`;
}

export function extractMessageContent(data) {
  const choice = data?.choices?.[0];
  if (!choice) return { content: '', finishReason: '' };

  const finishReason = choice.finish_reason || choice.finishReason || '';
  const msg = choice.message || choice.delta || {};

  let content = msg.content ?? choice.text ?? data?.output?.text ?? '';

  if (Array.isArray(content)) {
    content = content
      .map((part) => {
        if (typeof part === 'string') return part;
        return part?.text || part?.content || '';
      })
      .join('');
  }

  if (typeof content !== 'string') content = String(content || '');

  content = content.trim();

  // 部分推理模型 content 为空但有 reasoning，提示换模型
  if (!content && msg.reasoning_content) {
    return { content: '', finishReason: finishReason || 'reasoning_only' };
  }

  // 兼容 message 嵌套在 output 中
  if (!content && data?.output?.[0]?.content?.[0]?.text) {
    content = data.output[0].content[0].text.trim();
  }

  return { content, finishReason };
}

export function validateAnalysisFormat(content) {
  const required = [
    '【研判结论】',
    '【触发规则】',
    '【攻击特征载荷】',
    'AI 归因逻辑',
    '🛠 处置建议与规则优化'
  ];
  const missing = required.filter((k) => !content.includes(k));
  return { valid: missing.length === 0, missing };
}

export function buildRetryUserPrompt(originalPrompt) {
  return `${originalPrompt}

【重要】上次输出无效或为空。请必须完整输出固定模板的全部 6 个章节，从「【研判结论】」开头，到「🛠 处置建议与规则优化」结束。`;
}
