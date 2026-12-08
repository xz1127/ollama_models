# Ollama Models Manager

> 基于 Ollama API 的多供应商本地 LLM 模型管理工具 —— 纯前端实现，无需后端，开箱即用。

---

## ✨ 简介

**Ollama Models Manager** 是一个轻量级的 Web 应用，用于集中管理和浏览多个 Ollama 实例（供应商）上的本地模型。它通过调用 Ollama 官方 API 获取模型清单与详细信息，将数据持久化到浏览器的 IndexedDB 中，并以丰富的筛选器、排序器和可视化图表帮助你快速找到目标模型。

整个项目是纯前端实现（HTML + CSS + 原生 JavaScript），**不依赖任何框架**，直接用浏览器打开 `src/index.html` 即可运行。

---

## 🚀 快速开始

1. 克隆或下载本仓库。
2. 启动一个或多个 Ollama 实例（默认 `http://127.0.0.1:11434`）。
3. 在浏览器中打开 `src/index.html`。
4. 切换到「供应商管理」，点击「新增供应商」，填写地址后保存，再点击「刷新」拉取模型。

> **注意**：从浏览器直接访问 Ollama API 可能遇到 CORS 限制。你可以在启动 Ollama 时设置环境变量允许跨域：
> ```powershell
> $env:OLLAMA_ORIGINS="*"; ollama serve
> ```

---

## 🧩 主要功能

### 📊 模型总览
- 供应商数量、模型总数、实体模型数、孤本模型数、最新模型数等关键指标卡片
- 各维度饼图 / 棒图 / 表格三种视图自由切换（基于 Chart.js）

### 🗂️ 模型管理
- **10+ 筛选维度**：供应商、来源、标识、家族、简称、标签、系列、量化级别、签名、修改日期
- **参数 / 大小双滑块**：支持单值与区间两种模式，实时过滤
- **能力多选**：completion / vision / tools / thinking / embedding / audio，支持「与 / 或」组合逻辑
- 自定义日期范围选择器（Element UI 风格）
- 表头点击排序，支持多列链式排序
- 字段隐藏功能：可根据需要隐藏不关心的列

### 🏪 供应商管理
- 多供应商 CRUD，一键测试连接（自动探测 `/api/tags` 与 `/v1/models`）
- 刷新时自动拉取并合并模型列表
- 支持「关联扩展模式」：刷新供应商时自动批量更新模型扩展信息
- 供应商层面的模型统计（总数 / 实体 / 孤本 / latest）

### 📦 扩展信息查询
- 批量 / 全量扩展，对每个模型逐个调用 Ollama `/api/show` 获取完整元数据
- 实时进度条、暂停 / 取消 / 查看日志

### ⚙️ 系统配置
- 大小显示单位（B / MB / 动态自适应）
- 上下文长度单位（B / KB）
- 能力筛选逻辑、刷新扩展模式、字段显隐
- 数据导入 / 导出（JSON 格式，便于迁移与备份）

---

## 🖼️ 界面效果

### 模型总览
![Dashboard](snapshot/1dashboard.png)

### 模型管理
![Models](snapshot/2models.png)

### 模型详情
![Model Detail](snapshot/3model-detail.png)

### 供应商管理
![Providers](snapshot/4providers.png)

### 系统配置
![Settings](snapshot/5config.png)

---

## 🔧 技术栈

| 类别 | 技术 |
| --- | --- |
| 前端 | 原生 HTML5 + CSS3 + JavaScript（ES6+） |
| 图表 | Chart.js 4 + chartjs-plugin-datalabels |
| 存储 | IndexedDB（离线可用，无需后端） |
| API | Ollama REST API |

项目不使用任何构建工具，也没有第三方依赖安装步骤。

---

## 📂 项目结构

```
ollama-models/
├── src/
│   ├── index.html    # 页面结构（四个 Tab、弹窗、筛选器）
│   ├── app.js        # 全部业务逻辑（IndexedDB、API、UI 交互）
│   └── style.css     # 样式
├── snapshot/         # 界面截图（README 引用）
│   ├── 1dashboard.png
│   ├── 2models.png
│   ├── 3model-detail.png
│   ├── 4providers.png
│   └── 5config.png
└── README.md
```

---

## 📡 Ollama API 参考

本项目使用了 Ollama 官方 API 的以下端点：

| 端点 | 用途 |
| --- | --- |
| `GET /api/tags` | 获取当前已安装的模型列表（含基础 details） |
| `GET /api/show` | 获取单个模型的完整元信息（参数、上下文、能力等） |
| `GET /v1/models` | OpenAI 兼容端点，用于连接性测试 |

> 完整 API 文档：[https://github.com/ollama/ollama/blob/main/docs/api.md](https://github.com/ollama/ollama/blob/main/docs/api.md)

---

## 📝 License

[GNU General Public License v3.0](LICENSE) © 2026

