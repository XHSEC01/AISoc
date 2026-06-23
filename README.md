# SOC 日志研判AI助手

SOC 告警详情 AI 智能研判浏览器扩展，**同一套代码**支持 **Google Chrome** 与 **Microsoft Edge**（Chromium 版）。

## 系统要求

| 浏览器 | 最低版本 |
|--------|----------|
| Google Chrome | 114+ |
| Microsoft Edge | 114+ |

## 安装方式

### Google Chrome

1. 打开 `chrome://extensions`
2. 开启右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择本目录：`AISoc`

### Microsoft Edge

1. 打开 `edge://extensions`
2. 开启左下角 **开发人员模式**
3. 点击 **加载解压缩的扩展**
4. 选择本目录：`AISoc`（与 Chrome 相同文件夹）

> 也可双击运行 `install-edge.ps1`，会自动打开 Edge 扩展页并复制路径到剪贴板。

## 使用方法

1. 在 NGSOC 打开 **告警详情** 页
2. 点击扩展图标，或页面右下角 **「AI 研判」** 按钮
3. 首次使用：进入 **设置** → 配置 API URL / Key → 点击 **获取模型** → 保存
4. 点击 **抓取并研判当前告警**

## 功能

- 自动抓取告警详情（IP、攻击类型、HTTP 请求/响应等）
- Base64 载荷自动解码
- AI 研判攻击成功 / 未遂 / 误报
- 研判进度展示、报错记录
- 侧边栏完整查看

## 支持的 AI 服务

OpenAI 兼容接口（`/v1/chat/completions`）：

- OpenAI、DeepSeek、阿里云百炼、智谱 AI、本地 Ollama 等

## 目录结构

```
AISoc/
├── manifest.json       # 扩展清单（Chrome / Edge 通用）
├── background/         # 后台服务
├── content/            # 页面抓取脚本
├── popup/              # 弹窗界面
├── sidepanel/          # 侧边栏界面
├── shared/             # 公共模块（含 browser.js 跨浏览器适配）
└── icons/              # 图标
```

## 注意事项

- Chrome 与 Edge **共用同一扩展目录**，无需分别安装两份
- 安装或更新后需 **刷新** 已打开的 NGSOC 页面
- API Key 仅保存在本机，不会上传
- Edge 侧边栏：右键扩展图标 → **在侧边栏中显示**（可选）
