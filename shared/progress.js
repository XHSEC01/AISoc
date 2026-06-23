export const ANALYSIS_STEPS = [
  { key: 'connect', label: '连接告警页面', weight: 10 },
  { key: 'scrape', label: '抓取告警详情', weight: 25 },
  { key: 'parse', label: '解析字段与载荷', weight: 15 },
  { key: 'build', label: '构建研判上下文', weight: 10 },
  { key: 'ai', label: 'AI 研判分析', weight: 35 },
  { key: 'finish', label: '整理分析结论', weight: 5 }
];

export class AnalysisProgress {
  constructor(container) {
    this.container = container;
    this.currentIndex = -1;
    if (container) this.render();
  }

  render() {
    if (!this.container) return;
    this.container.hidden = false;
    this.container.innerHTML = `
      <div class="progress-header">
        <span class="progress-label">研判进度</span>
        <span class="progress-percent" id="progressPercent">0%</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div>
      <ul class="progress-steps" id="progressSteps">
        ${ANALYSIS_STEPS.map((s, i) => `
          <li class="progress-step" data-step="${i}">
            <span class="step-icon">○</span>
            <span class="step-label">${s.label}</span>
          </li>
        `).join('')}
      </ul>
    `;
    this.percentEl = this.container.querySelector('#progressPercent');
    this.fillEl = this.container.querySelector('#progressFill');
    this.stepEls = this.container.querySelectorAll('.progress-step');
  }

  reset() {
    this.currentIndex = -1;
    this.render();
    this._updateBar(0);
  }

  hide() {
    if (this.container) this.container.hidden = true;
  }

  _calcPercent(index, partial = 1) {
    let done = 0;
    for (let i = 0; i < index; i++) done += ANALYSIS_STEPS[i].weight;
    if (index >= 0 && index < ANALYSIS_STEPS.length) {
      done += ANALYSIS_STEPS[index].weight * partial;
    }
    return Math.min(100, Math.round(done));
  }

  _updateBar(percent) {
    if (this.percentEl) this.percentEl.textContent = `${percent}%`;
    if (this.fillEl) this.fillEl.style.width = `${percent}%`;
  }

  startStep(index) {
    this.currentIndex = index;
    this.stepEls?.forEach((el, i) => {
      el.classList.remove('active', 'done', 'error');
      const icon = el.querySelector('.step-icon');
      if (i < index) {
        el.classList.add('done');
        if (icon) icon.textContent = '✓';
      } else if (i === index) {
        el.classList.add('active');
        if (icon) icon.textContent = '●';
      } else if (icon) {
        icon.textContent = '○';
      }
    });
    this._updateBar(this._calcPercent(index, 0.1));
  }

  completeStep(index) {
    const el = this.stepEls?.[index];
    if (el) {
      el.classList.remove('active');
      el.classList.add('done');
      const icon = el.querySelector('.step-icon');
      if (icon) icon.textContent = '✓';
    }
    this._updateBar(this._calcPercent(index + 1));
  }

  failStep(index) {
    const el = this.stepEls?.[index];
    if (el) {
      el.classList.remove('active');
      el.classList.add('error');
      const icon = el.querySelector('.step-icon');
      if (icon) icon.textContent = '✗';
    }
  }

  complete() {
    this.stepEls?.forEach((el) => {
      el.classList.remove('active');
      el.classList.add('done');
      const icon = el.querySelector('.step-icon');
      if (icon) icon.textContent = '✓';
    });
    this._updateBar(100);
  }
}
