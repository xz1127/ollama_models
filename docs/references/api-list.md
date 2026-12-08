# OpenAI API 兼容性及专有 API 对比表

| API 类别 / 端点 | 方法 | 类型 | 功能描述 | **Ollama** | **LM Studio** | **llama.cpp** (llama-server) |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| **🟢 OpenAI 兼容层** | | | *标准接口，三者均支持 `/v1` 前缀* | | | |
| `/v1/chat/completions` | POST | 聊天 | 聊天补全 (流式/工具/视觉) | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1chatcompletions) | ✅ [文档](https://lmstudio.ai/docs/developer/openai-compat) | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#post-v1chatcompletions-openai-compatible-chat-completions-api) |
| `/v1/completions` | POST | 生成 | 文本补全 (Legacy) | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1completions) | ✅ [文档](https://lmstudio.ai/docs/developer/openai-compat) | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#post-v1completions-openai-compatible-completions-api) |
| `/v1/embeddings` | POST | 嵌入 | 向量嵌入 | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1embeddings) | ✅ [文档](https://lmstudio.ai/docs/developer/openai-compat) | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#post-v1embeddings-openai-compatible-embeddings-api) <br>⚠️ 需 `--embedding` 参数 |
| `/v1/models` | GET | 列表 | 列出可用模型 | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1models) (所有本地) | ✅ [文档](https://lmstudio.ai/docs/developer/openai-compat) (可见模型) | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#get-v1models-openai-compatible-model-info-api) <br>🔒 仅当前加载模型 |
| `/v1/models/{model}` | GET | 详情 | 获取特定模型详情 | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1modelsmodel) | ⚠️ 部分支持 | ❌ 不支持 |
| `/v1/responses` | POST | 响应 | Responses API (新标准/有状态) | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1responses) | ✅ [文档](https://lmstudio.ai/docs/developer/openai-compat) | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#post-v1responses-openai-compatible-responses-api) |
| `/v1/images/generations` | POST | 生成 | 图像生成 (DALL-E 风格) | ✅ [文档](https://docs.ollama.com/api/openai-compatibility#v1imagesgenerations-experimental) <br>⚠️ 实验性 | ❌ 不支持 | ❌ 不支持 |
| **🔵 专有：模型管理** | | | *各平台特有的模型加载、列表、详情接口* | | | |
| `/api/tags` | GET | 列表 | **原生**: 列出所有本地模型 (含大小/时间) | ✅ [文档](https://docs.ollama.com/api#list-local-models) | ❌ | ❌ |
| `/api/show` | POST | 详情 | **原生**: 获取模型详情 (Modelfile/参数/模板) | ✅ [文档](https://docs.ollama.com/api#show-model-information) | ❌ | ❌ |
| `/api/pull` | POST | 列表 | **原生**: 下载/拉取模型 | ✅ [文档](https://docs.ollama.com/api#pull-a-model) | ❌ (用 `/api/v1/models/download`) | ❌ |
| `/api/delete` | DELETE | 列表 | **原生**: 删除模型 | ✅ [文档](https://docs.ollama.com/api#delete-a-model) | ❌ | ❌ |
| `/api/copy` | POST | 列表 | **原生**: 复制/重命名模型 | ✅ [文档](https://docs.ollama.com/api#copy-a-model) | ❌ | ❌ |
| `/api/create` | POST | 列表 | **原生**: 从 Modelfile 创建模型 | ✅ [文档](https://docs.ollama.com/api#create-a-model) | ❌ | ❌ |
| `/api/ps` | GET | 列表 | **原生**: 查看运行中的模型 (显存占用) | ✅ [文档](https://docs.ollama.com/api#list-running-models) | ❌ | ❌ |
| `/api/v1/models` | GET | 列表 | **原生**: 列出本地可见模型 | ❌ (用 `/api/tags`) | ✅ [文档](https://lmstudio.ai/docs/local-server#list-models) | ❌ |
| `/api/v1/models/load` | POST | 列表 | **原生**: 主动加载模型到显存 | ❌ (自动管理) | ✅ [文档](https://lmstudio.ai/docs/local-server#load-a-model) | ❌ (启动时指定 `-m`) |
| `/api/v1/models/unload`| POST | 列表 | **原生**: 卸载模型释放显存 | ❌ (自动超时) | ✅ [文档](https://lmstudio.ai/docs/local-server#unload-a-model) | ❌ |
| `/api/v1/models/download`| POST | 列表 | **原生**: 触发下载任务 | ❌ (用 `/api/pull`) | ✅ [文档](https://lmstudio.ai/docs/local-server#download-a-model) | ❌ |
| `/props` | GET | 详情 | **原生**: 服务器属性 (上下文/版本) | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#props) |
| **🟠 专有：推理生成** | | | *非 OpenAI 格式的原生生成接口* | | | |
| `/api/generate` | POST | 生成 | **原生**: 单轮文本生成 (非聊天结构) | ✅ [文档](https://docs.ollama.com/api#generate-a-completion) | ❌ | ❌ |
| `/api/chat` | POST | 聊天 | **原生**: 聊天生成 (自定义消息结构) | ✅ [文档](https://docs.ollama.com/api#generate-a-chat-completion) | ❌ | ❌ |
| `/completion` | POST | 生成 | **原生**: 底层文本补全 (支持更多采样参数) | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#completion) |
| `/tokenize` | POST | 其他 | **原生**: 分词 (文本转 Token ID) | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#tokenize) |
| `/detokenize` | POST | 其他 | **原生**: 解词 (Token ID 转文本) | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#detokenize) |
| **🟣 专有：嵌入 (Embedding)**| | | *非 OpenAI 格式的原生嵌入接口* | | | |
| `/api/embeddings` | POST | 嵌入 | **原生**: 嵌入生成 (Ollama 特有格式) | ✅ [文档](https://docs.ollama.com/api#generate-embeddings) | ❌ | ❌ |
| `/embedding` | POST | 嵌入 | **原生**: 嵌入生成 (详细配置) | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#embedding) |
| **🟤 其他兼容协议** | | | *非 OpenAI 但兼容其他大厂协议* | | | |
| `/v1/messages` | POST | 聊天 | **Anthropic 兼容**: Messages API | ❌ | ❌ | ✅ [文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md#post-v1messages-anthropic-compatible-messages-api) |
| `/v1/rerank` | POST | 重排序 | **重排序**: Rerank API | ❌ | ⚠️ 部分插件支持 | ⚠️ 部分分支支持 |
| **⚙️ 其他特性** | | | | | | |
| **动态模型切换** | - | - | 不重启服务切换模型文件 | ✅ 自动 | ✅ 手动 API 控制 | ❌ 需重启进程 |
| **默认端口** | - | - | - | `11434` | `1234` | `8080` |
| **认证方式** | - | - | - | 任意 Key | 任意 Key | 任意 Key (`sk-no-key-required`) |

---

## 📚 官方文档索引速查

| 工具 | 核心文档页面 | 主要涵盖内容 |
| :--- | :--- | :--- |
| **Ollama** | [OpenAI Compatibility](https://docs.ollama.com/api/openai-compatibility) | 支持的 OpenAI 端点 (Chat, Completions, Embeddings, Models, Responses, Images)。 |
| **Ollama** | [Native API](https://docs.ollama.com/api) | 完整的原生 API (`/api/...`)，包含模型管理、生成和嵌入。 |
| **LM Studio** | [OpenAI Compat](https://lmstudio.ai/docs/developer/openai-compat) | 确认支持的 OpenAI 端点列表。 |
| **LM Studio** | [Local Server](https://lmstudio.ai/docs/local-server) | 特有的模型管理 API (`/api/v1/models/...`)。 |
| **llama.cpp** | [llama-server README](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) | 所有原生端点及 OpenAI/Anthropic 兼容层细节。 |
| **OpenAI** | [API Reference](https://platform.openai.com/docs/api-reference) | 官方标准定义。 |

> **💡 类型说明**：
> *   **列表**: 获取模型清单、状态或管理模型文件（下载/删除）。
> *   **详情**: 获取单个模型的元数据或服务器配置。
> *   **生成**: 纯文本补全或图像生成。
> *   **聊天**: 多轮对话交互。
> *   **响应**: 新的有状态 Responses API。
> *   **嵌入**: 向量化处理。
> *   **重排序**: Rerank 相关接口。
> *   **其他**: 分词、解词等工具类接口。