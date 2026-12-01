# dsh-quick-chat（临时对话）

一个 DeepSeek Harness 插件：在侧栏加一个**不留痕的临时聊天面板**，像一个单纯的 chatbot——不建会话、不写文件、不存任何记录。

## 功能

- 侧栏新增「临时对话」图标，点击打开独立的中央聊天面板
- 与应用的**默认模型**（新会话所用的那个）进行流式对话
- **多轮上下文**保存在页面内存中：切换面板不丢失，同一窗口内连续追问
- 「新对话」一键清空重来；「停止」随时中断回答（同时中断上游模型请求）
- 打开面板或发送消息后，光标会回到输入框。回答生成期间也可以提前写下一条消息。
- **模型选择**：面板顶部可切换本次对话使用的模型（默认跟随应用设置）
- **思考模式选择**：模型选择器旁可挑选思考力度（如 关闭/低/高/最大，随模型而定）；「默认」跟随应用设置或模型自身默认值
- **配置实时同步**：在 DSH 里改默认模型、模型列表或思考力度后，已打开的面板会立即跟着更新，无需刷新页面
- **思考过程**：回答前的思考文本在思考时自动展开，思考完自动收起，可随时点击展开/收起
- **Markdown 渲染**：标题、加粗、行内代码、代码块、列表、表格、引用、链接
- **Token 统计**：每条回答下方显示 上下文（输入侧 prompt，随对话单调增长，含模型窗口上限）· 输出（可见回答）· 思考（无则显示 0；provider 上报精确值，否则按字符占比估算）· tok/s · 缓存命中率（provider 上报才显示）· 耗时
- 界面文案跟随应用语言（中/英）

## 不留痕承诺

| 项目 | 行为 |
| --- | --- |
| Session | 不创建，侧栏会话列表无痕 |
| 会话日志 / 文件 | 不写任何文件、缓存或数据库记录 |
| 上下文保存位置 | 仅浏览器页面内存 |
| 退出方式 | 关闭/刷新页面、或退出应用，即全部消失 |
| 工具权限 | 无——模型只收到聊天文本，不能访问文件或工具 |

## 安装

在 DSH 的 **Plugins > Add plugin** 中粘贴以下 GitHub 地址。

```text
git+https://github.com/xiaohan2004/dsh-quick-chat.git
```

也可以用 CLI 安装到 Web profile。

```sh
dsh plugin --profile web add "git+https://github.com/xiaohan2004/dsh-quick-chat.git"
```

这个地址会在安装时读取仓库默认分支的当前提交。要安装某次发布，可以用对应 [Release](https://github.com/xiaohan2004/dsh-quick-chat/releases) 里的带标签地址。

本机 Git 使用的 GitHub 凭据需要有此私有仓库的读取权限。如果改用本地源码，通过 **Plugins > Add plugin** 选择解压或克隆后的插件目录即可。

已在 DSH `0.2.2-rc.5` 的 Web profile 验证安装、启动和聊天路由注册。

## 工作原理

```
浏览器面板（内存历史） ──POST /dsh-quick-chat-api/chat──> Host 半（SSE 路由）
      ▲                                                    │
      └────────────── 流式回答（Server-Sent Events）──────────┴──> ctx.llm.stream ──> 默认模型
```

- **Client 半**（`client.js`）：注册 `main` 全局面板与 `sidebar.panellist` 侧栏入口；对话历史只存于模块级内存对象，组件卸载不丢、页面关闭即亡
- **Host 半**（`index.js`）：在本地 Web 服务上注册四个路由——
  - `GET /dsh-quick-chat-api/catalog`：返回可选模型目录（各 provider 的模型列表 + 应用默认模型）
  - `GET /dsh-quick-chat-api/efforts`：返回某个 provider/model 路由可选的思考力度列表
  - `GET /dsh-quick-chat-api/events`：SSE 推送流，配置变化时通知面板刷新
  - `POST /dsh-quick-chat-api/chat`：接收内存历史与可选的 provider/model、reasoningEffort，经 `llm.stream` 转发，SSE 流式返回（含 usage 与计时）
- Host 半监听 `llm/adapters-updated`、`llm/models-updated`、`loader/config-update`、`settings/document-updated`；另有 2 秒一次的选择指纹兜底（仅在有面板连接时运行），覆盖只发往所属 fiber 的 `volatile` 配置变更。任一信号到达即清空缓存并推送刷新
- Host 半自身无状态，天然不留痕；聊天路由仅接受本应用来源的请求

## 限制

- 思考模式选择基于模型自身的 effort 列表（`resolveModelInfo`）；不暴露思考力度的模型不显示该选择器
- 每次请求最多携带最近 60 条消息（更早的轮次不参与请求，但界面仍完整显示）
- 模型目录有 30 秒内存缓存，思考力度列表有 60 秒内存缓存；配置变更会立即清空它们，缓存只是遗漏事件时的兜底
- 页面切到后台再切回来时（`visibilitychange`）也会主动重新同步一次
- Markdown 为内置轻量渲染器（安全、无 HTML 注入），覆盖常见语法：标题、加粗、行内代码、代码块、列表、表格、引用、删除线、链接；复杂嵌套语法可能显示为纯文本
- 刷新页面即清空——这是特性，不是 bug

## 目录结构

```
dsh-quick-chat/
├── package.json        # bundle 清单（dsh.bundle.patch + dsh.client）
├── cordis.patch.yml    # 插件行注入
├── index.js            # Host 半：SSE 路由 + llm.stream 转发
├── client.js           # Client 半：面板 UI + 侧栏入口
├── icon.svg            # 侧栏/插件页图标
├── locale/             # 展示元数据（en / zh）
└── docs/               # 中英文插件详情页
```
