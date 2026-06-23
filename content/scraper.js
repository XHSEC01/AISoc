/**
 * NGSOC / 通用 SOC 告警详情页数据抓取
 */
(function () {
  const SCRAPER_VERSION = '1.4.1';
  if (window.__AISOC_SCRAPER_VERSION__ === SCRAPER_VERSION) return;
  window.__AISOC_SCRAPER_VERSION__ = SCRAPER_VERSION;

  const ext = typeof chrome !== 'undefined' ? chrome : browser;

  /** 仅保留以下告警字段（输出键名 -> 页面标签匹配词） */
  const ALLOWED_FIELD_RULES = [
    { out: '源IP', match: ['源IP'] },
    { out: '源端口', match: ['源端口'] },
    { out: '目的端口', match: ['目的端口'] },
    { out: '攻击类型', match: ['攻击类型'] },
    { out: '域名', match: ['域名'] },
    { out: '响应包', match: ['响应包', '相应包', 'HTTP响应码', '响应码'] },
    { out: 'HTTP请求头', match: ['HTTP请求头', 'http请求头'] },
    { out: '请求体', match: ['请求体', 'HTTP请求体', 'http请求体', 'Http请求体', 'POST请求体', 'POST Body'] },
    { out: 'HTTP响应头', match: ['HTTP响应头', 'http响应头'] },
    { out: 'HTTP响应体', match: ['HTTP响应体', 'http响应体'] },
    { out: '数据源规则名称', match: ['数据源规则名称'] },
    { out: 'URI', match: ['URI'] },
    { out: 'URI资源路径', match: ['URI资源路径', 'URI资源'] }
  ];

  const FIELD_ORDER = ALLOWED_FIELD_RULES.map((r) => r.out).concat(['告警事件']);

  function decodeBase64InText(text) {
    if (!text || typeof text !== 'string') return [];
    const decoded = [];
    const patterns = [
      /(?:url|urlPath|uri)=([A-Za-z0-9+/=_-]{8,})/gi,
      /(?:base64[,:]?\s*)([A-Za-z0-9+/]{16,}={0,2})/gi
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(text)) !== null) {
        try {
          const raw = m[1].replace(/-/g, '+').replace(/_/g, '/');
          const pad = raw.length % 4 === 0 ? raw : raw + '='.repeat(4 - (raw.length % 4));
          const result = atob(pad);
          if (/^[\x20-\x7E\u4e00-\u9fff]+$/.test(result) && result.length > 4) {
            decoded.push({ encoded: m[1].slice(0, 60) + (m[1].length > 60 ? '...' : ''), decoded: result });
          }
        } catch (_) { /* skip invalid base64 */ }
      }
    }
    return decoded;
  }

  function normalizeKey(key) {
    return (key || '').replace(/\s+/g, '').replace(/[:：]/g, '').trim();
  }

  function normalizeValue(val) {
    if (!val) return '';
    return val.replace(/\s*收起\s*$/gm, '').replace(/\s*展开\s*$/gm, '').trim();
  }

  function matchAllowedField(normalizedKey) {
    for (const rule of ALLOWED_FIELD_RULES) {
      for (const m of rule.match) {
        if (normalizedKey === normalizeKey(m)) return rule.out;
      }
    }
    for (const rule of ALLOWED_FIELD_RULES) {
      for (const m of rule.match) {
        const nm = normalizeKey(m);
        if (nm.length >= 5 && normalizedKey.includes(nm)) return rule.out;
      }
    }
    return null;
  }

  function filterAllowedFields(rawFields) {
    const result = {};
    Object.entries(rawFields).forEach(([key, value]) => {
      const outKey = matchAllowedField(normalizeKey(key));
      if (!outKey) return;
      const v = normalizeValue(value);
      if (!v) return;
      if (!result[outKey] || v.length > result[outKey].length) {
        result[outKey] = v;
      }
    });
    return result;
  }

  function orderFields(fields) {
    const ordered = {};
    FIELD_ORDER.forEach((name) => {
      if (fields[name]) ordered[name] = fields[name];
    });
    return ordered;
  }

  function addField(map, key, value) {
    const k = normalizeKey(key);
    const v = normalizeValue(value);
    if (!k || !v) return;
    if (!map[k] || v.length > map[k].length) {
      map[k] = v;
    }
  }

  function scrapeAntDescriptions(root) {
    const map = {};
    root.querySelectorAll('.ant-descriptions-item, .ant-descriptions-row').forEach((row) => {
      const label = row.querySelector('.ant-descriptions-item-label, th');
      const content = row.querySelector('.ant-descriptions-item-content, td');
      if (label && content) addField(map, label.textContent, content.innerText || content.textContent);
    });
    return map;
  }

  function scrapeTableRows(root) {
    const map = {};
    root.querySelectorAll('table tr').forEach((tr) => {
      const cells = tr.querySelectorAll('td, th');
      if (cells.length >= 2) {
        addField(map, cells[0].textContent, cells[1].innerText || cells[1].textContent);
      }
    });
    return map;
  }

  function scrapeLabelValuePairs(root) {
    const map = {};
    const labelSelectors = [
      '[class*="label"]', '[class*="Label"]',
      '[class*="field-name"]', '[class*="fieldName"]',
      'dt', 'th', '.key', '.name'
    ];
    labelSelectors.forEach((sel) => {
      root.querySelectorAll(sel).forEach((labelEl) => {
        const key = labelEl.textContent;
        if (!key || key.length > 40) return;
        let valueEl = labelEl.nextElementSibling;
        if (!valueEl) {
          const parent = labelEl.closest('tr, .row, [class*="item"], [class*="field"]');
          if (parent) {
            valueEl = parent.querySelector('[class*="content"], [class*="value"], td:last-child, dd');
          }
        }
        if (valueEl && valueEl !== labelEl) {
          addField(map, key, valueEl.innerText || valueEl.textContent);
        }
      });
    });
    return map;
  }

  function scrapeTimeline(root) {
    const events = [];
    const timelineSelectors = [
      '[class*="timeline"] [class*="item"]',
      '[class*="event-list"] [class*="item"]',
      '[class*="alarm-detail"] [class*="left"] [class*="item"]',
      '.timeline-item', '.event-item'
    ];
    for (const sel of timelineSelectors) {
      root.querySelectorAll(sel).forEach((item) => {
        const text = (item.innerText || item.textContent || '').trim();
        if (text && text.length > 5 && text.length < 2000) {
          events.push(text.replace(/\s+/g, ' '));
        }
      });
      if (events.length) break;
    }
    return [...new Set(events)].slice(0, 30);
  }

  function findDetailRoot() {
    const hints = [
      '[class*="alarm-detail"]', '[class*="AlarmDetail"]',
      '[class*="log-detail"]', '[class*="event-detail"]',
      '.ant-descriptions', 'main', '#app', 'body'
    ];
    for (const sel of hints) {
      const el = document.querySelector(sel);
      if (el && el.innerText && el.innerText.length > 200) return el;
    }
    return document.body;
  }

  function scrapeAlertDetails() {
    const root = findDetailRoot();
    const maps = [
      scrapeAntDescriptions(root),
      scrapeTableRows(root),
      scrapeLabelValuePairs(root)
    ];
    const fields = {};
    maps.forEach((m) => Object.assign(fields, m));

    const timeline = scrapeTimeline(root);
    const pageTitle = document.title;
    const pageUrl = location.href;

    const filtered = filterAllowedFields(fields);

    if (timeline.length) {
      filtered['告警事件'] = timeline.map((e, i) => `${i + 1}. ${e}`).join('\n');
    }

    const ordered = orderFields(filtered);

    const base64Decoded = [];
    Object.values(ordered).forEach((v) => base64Decoded.push(...decodeBase64InText(v)));

    const uniqueDecoded = [];
    const seen = new Set();
    base64Decoded.forEach((item) => {
      if (!seen.has(item.decoded)) {
        seen.add(item.decoded);
        uniqueDecoded.push(item);
      }
    });

    return {
      scrapedAt: new Date().toISOString(),
      pageTitle,
      pageUrl,
      fieldCount: Object.keys(ordered).length,
      fields: ordered,
      timeline,
      base64Decoded: uniqueDecoded
    };
  }

  function injectFloatingButton() {
    if (document.getElementById('aisoc-fab')) return;
    const fab = document.createElement('button');
    fab.id = 'aisoc-fab';
    fab.textContent = 'AI 研判';
    fab.title = 'SOC 日志研判AI助手';
    Object.assign(fab.style, {
      position: 'fixed',
      right: '24px',
      bottom: '80px',
      zIndex: '2147483646',
      padding: '10px 16px',
      border: 'none',
      borderRadius: '24px',
      background: '#3b82f6',
      color: '#fff',
      fontSize: '13px',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,.25)',
      fontFamily: 'system-ui, sans-serif'
    });
    fab.addEventListener('click', async () => {
      await ext.storage.local.set({ pendingAnalysis: true });
      ext.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' });
    });
    document.documentElement.appendChild(fab);
  }

  ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'SCRAPE_ALERT') {
      try {
        sendResponse({ ok: true, data: scrapeAlertDetails() });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    }
    return true;
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectFloatingButton);
  } else {
    injectFloatingButton();
  }
})();
