
# OpenAI API 兼容性及专有 API 对比表

| API 类别 / 端点 | 方法 | 功能描述 | **Ollama** (原生) | **LM Studio** (原生) | **llama.cpp** (llama-server) |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **🟢 OpenAI 兼容层** | | *标准接口，三者均支持 `/v1` 前缀* | | | |
| `/v1/chat/completions` | POST | 聊天补全 (流式/工具) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/openai.md#chat-completions) | ✅ [文档](https://lmstudio.ai/docs/local-server#openai-compatibility) | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#api-endpoints) |
| `/v1/completions` | POST | 文本补全 (Legacy) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/openai.md#completions) | ✅ [文档](https://lmstudio.ai/docs/local-server#openai-compatibility) | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#api-endpoints) |
| `/v1/embeddings` | POST | 向量嵌入 | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/openai.md#embeddings) | ✅ [文档](https://lmstudio.ai/docs/local-server#openai-compatibility) | ⚠️ [需编译支持](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#embedding-endpoint) |
| `/v1/models` | GET | 列出模型 | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/openai.md#models) (所有) | ✅ [文档](https://lmstudio.ai/docs/local-server#openai-compatibility) (可见) | 🔒 [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#api-endpoints) (仅当前) |
| **🔵 专有：模型管理** | | *各平台特有的模型加载、列表、详情接口* | | | |
| `/api/tags` | GET | **列出所有本地模型** (含大小/修改时间) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#list-local-models) | ❌ (使用 `/api/v1/models`) | ❌ |
| `/api/show` | POST | **获取模型详情** (系统提示词/参数/模板) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#show-model-information) | ❌ | ❌ |
| `/api/pull` | POST | **下载模型** (从注册表) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#pull-a-model) | ❌ (使用 `/api/v1/models/download`) | ❌ |
| `/api/delete` | DELETE | **删除模型** | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#delete-a-model) | ❌ | ❌ |
| `/api/copy` | POST | **复制/重命名模型** | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#copy-a-model) | ❌ | ❌ |
| `/api/create` | POST | **创建模型** (从 Modelfile) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#create-a-model) | ❌ | ❌ |
| `/api/ps` | GET | **查看运行中的模型** (显存占用等) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#list-running-models) | ❌ | ❌ |
| `/api/v1/models` | GET | **列出本地可见模型** (含未加载项) | ❌ (使用 `/api/tags`) | ✅ [文档](https://lmstudio.ai/docs/local-server#list-models) | ❌ |
| `/api/v1/models/load` | POST | **主动加载模型** 到显存 | ❌ (自动管理) | ✅ [文档](https://lmstudio.ai/docs/local-server#load-a-model) | ❌ (启动时指定) |
| `/api/v1/models/unload`| POST | **卸载模型** 释放显存 | ❌ (自动超时卸载) | ✅ [文档](https://lmstudio.ai/docs/local-server#unload-a-model) | ❌ |
| `/api/v1/models/download`| POST | **触发下载任务** | ❌ (使用 `/api/pull`) | ✅ [文档](https://lmstudio.ai/docs/local-server#download-a-model) | ❌ |
| `/props` | GET | **服务器属性** (上下文大小/版本) | ❌ | ❌ | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#props) |
| **🟠 专有：推理生成** | | *非 OpenAI 格式的原生生成接口* | | | |
| `/api/generate` | POST | **原生生成** (单轮，非聊天结构) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#generate-a-completion) | ❌ | ❌ |
| `/api/chat` | POST | **原生聊天** (支持自定义消息结构) | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#generate-a-chat-completion) | ❌ | ❌ |
| `/completion` | POST | **原生补全** (支持更多底层参数) | ❌ | ❌ | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#completion) |
| `/tokenize` | POST | **分词** (文本转 Token ID) | ❌ (需通过 show 间接查看) | ❌ | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#tokenize) |
| `/detokenize` | POST | **解词** (Token ID 转文本) | ❌ | ❌ | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#detokenize) |
| **🟣 专有：嵌入 (Embedding)**| | *非 OpenAI 格式的原生嵌入接口* | | | |
| `/api/embeddings` | POST | **原生嵌入生成** | ✅ [文档](https://github.com/ollama/ollama/blob/main/docs/api.md#generate-embeddings) | ❌ | ❌ |
| `/embedding` | POST | **原生嵌入生成** (详细配置) | ❌ | ❌ | ✅ [文档](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md#embedding) |
| **⚙️ 其他特性** | | | | | |
| **动态模型切换** | - | 不重启服务切换模型文件 | ✅ 自动 | ✅ 手动 API 控制 | ❌ 需重启进程 |
| **默认端口** | - | - | `11434` | `1234` | `8080` |
| **认证方式** | - | - | 无 (或任意 Key) | 无 (或任意 Key) | 无 (或任意 Key) |

---

# 📚 官方文档索引速查

| 工具 | 核心文档页面 | 主要涵盖内容 |
| :--- | :--- | :--- |
| **Ollama** | [Ollama API Reference](https://github.com/ollama/ollama/blob/main/docs/api.md) | 完整的原生 API (`/api/...`) 及 OpenAI 兼容层说明。 |
| **Ollama** | [Ollama OpenAI Compat](https://github.com/ollama/ollama/blob/main/docs/openai.md) | 专门针对 OpenAI 兼容性的映射说明。 |
| **LM Studio** | [LM Studio Local Server](https://lmstudio.ai/docs/local-server) | 服务器启动、OpenAI 兼容层及特有的模型管理 API (`/api/v1/models/...`)。 |
| **llama.cpp** | [llama-server README](https://github.com/ggerganov/llama.cpp/blob/master/examples/server/README.md) | `llama-server` 的所有原生端点 (`/completion`, `/tokenize` 等) 及 OpenAI 兼容层细节。 |
| **OpenAI** | [OpenAI API Reference](https://platform.openai.com/docs/api-reference) | 官方标准定义，用于对照参数和行为。 |

> **💡 使用建议**：
> *   **通用开发**：优先使用 **🟢 OpenAI 兼容层**，代码可无缝迁移。
> *   **模型运维**：若需脚本化管理模型（下载、删除、查看详细信息），**Ollama** 的原生 API 最丰富；若需图形化辅助下的精确显存控制，**LM Studio** 的加载/卸载 API 更直观。
> *   **底层调试**：若需进行分词测试或获取最底层的推理参数，**llama.cpp** 的 `/tokenize` 和 `/completion` 接口最为强大。
