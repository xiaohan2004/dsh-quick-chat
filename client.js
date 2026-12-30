/**
 * dsh-quick-chat — browser half.
 *
 * Registers a global main panel (`main` keyed slot, id `dsh-quick-chat`) with a
 * matching sidebar launcher (`sidebar.panellist`). The conversation lives in
 * a module-scoped in-memory store only: it survives switching panels, dies
 * with the page, and is never persisted anywhere. Each turn POSTs the current
 * history to the Host half's SSE route and streams the answer, including a
 * lightweight Markdown rendering, a collapsible reasoning section, a model
 * picker with a thinking-mode (reasoning-effort) picker, and per-turn token
 * statistics.
 */
window.__ModuleLoader__.load({
  id: 'dsh-quick-chat',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    let ui;
    try { ui = require('@deepseek-ai/dsh-client-ui-primitives'); }
    catch { /* Use the themed HTML button on hosts without shared controls. */ }
    const Button = ui?.Button;
    const Switch = ui?.Switch;
    const PlusIcon = ui?.IconPlusOutlineRegular;
    const FenceCodeBlock = ui?.FenceCodeBlock;
    const FenceMathBlock = ui?.FenceMathBlock;

    const NS = 'dshQuickChat';
    const PANEL_ID = 'dsh-quick-chat';
    const MODEL_SLOT = 'conversation.input.model';
    const CHAT_URL = '/dsh-quick-chat-api/chat';
    const CATALOG_URL = '/dsh-quick-chat-api/catalog';
    const EFFORTS_URL = '/dsh-quick-chat-api/efforts';
    const TOOLS_URL = '/dsh-quick-chat-api/tools';
    const EVENTS_URL = '/dsh-quick-chat-api/events';
    const MAX_REQUEST_MESSAGES = 60;
    const MAX_SELECTED_TOOLS = 40;
    const TOOL_STORAGE_KEY = 'dsh-quick-chat.tools.v1';
    const TOOL_ENABLED_KEY = 'dsh-quick-chat.tools-enabled.v1';

    const dictEn = {
      panel: 'Quick chat',
      title: 'Quick chat',
      placeholder: 'Write a message…',
      send: 'Send',
      stop: 'Stop',
      clear: 'New chat',
      clearHint: 'New tab', closeTab: 'Close tab', rename: 'Rename',
      generating: 'Generating', finished: 'Reply ready', confirmClose: 'Stop generating and close this tab?',
      toBottom: 'Back to bottom',
      emptyTitle: 'Start a quick chat',
      empty: 'Your conversation stays in this page and clears when you close or reload it.',
      hint: 'Enter to send · Shift+Enter for a new line',
      errorPrefix: 'Request failed',
      assistant: 'Assistant',
      thinking: 'Thinking…',
      thought: 'Thought',
      model: 'Model',
      ctx: 'Context',
      out: 'Output',
      reasoningOut: 'Reasoning',
      cache: 'Cache',
      defaultModel: 'App default',
      noModel: 'No model configured',
      effort: 'Thinking',
      defaultEffort: 'Default',
      effortHint: 'Thinking mode for this conversation; "Default" follows the app or the model\'s own default.',
      tools: 'Tools',
      toolsEnabled: 'Use tools',
      toolsDisabled: 'Tools off',
      toolsHint: 'Choose tools for this chat.',
      toolsOffHint: 'Tool calls are off. Checked tools stay checked when you turn tools back on.',
      toolToggleOff: 'Turn tool calls off',
      toolToggleOn: 'Turn tool calls on',
      toolPersistHint: 'Checked tools stay on for new chats and are remembered in this browser.',
      toolLimit: 'Up to 40 tools; uncheck one to add another.',
      webSearch: 'Web search',
      toolSearch: 'Filter tools…',
      toolLoading: 'Loading tools…',
      toolLoadFailed: 'Could not load tools.',
      toolEmpty: 'No matching tools.',
      toolNeedsSession: 'Requires a regular DSH session',
      toolNeedsApproval: 'Allow in Settings → Quick chat',
      toolUnregistered: 'Tool is no longer registered',
      searchUnavailable: 'Search is unavailable for this model',
      toolRunning: 'Running',
      toolFinished: 'Finished',
      toolFailed: 'Failed',
      toolStopped: 'Stopped',
      toolUnavailable: 'Unavailable',
      toolSources: 'Sources',
      copyCode: 'Copy',
      codeCopied: 'Copied',
      codeCopyFailed: 'Copy failed',
      settingsHelp: 'Choose which tools a quick chat may run. Save them here, then turn them on in the Tools menu.',
      settingsScope: 'Allow tools you trust to run without a DSH session, workspace, or approval prompt.',
      settingsSearch: 'Availability follows the DSH web search provider for the selected model.',
      settingsLoading: 'Loading preferences…',
      settingsUnavailable: 'Quick chat tool preferences are unavailable.',
      settingsReadOnly: 'This profile is read-only.',
      settingsRetry: 'Retry',
      settingsSave: 'Save',
      settingsSaving: 'Saving…',
      settingsSaved: 'Tool preferences saved.',
      settingsSaveFailed: 'Could not save tool preferences. Your edits are still here.',
    };
    const dictZh = {
      panel: '临时对话',
      title: '临时对话',
      placeholder: '输入消息…',
      send: '发送',
      stop: '停止',
      clear: '新对话',
      clearHint: '新建标签页', closeTab: '关闭标签页', rename: '重命名',
      generating: '正在生成', finished: '回复已完成', confirmClose: '停止生成并关闭此标签页？',
      toBottom: '回到底部',
      emptyTitle: '开始临时对话',
      empty: '对话只保存在当前页面，关闭或刷新后清空。',
      hint: 'Enter 发送 · Shift+Enter 换行',
      errorPrefix: '请求失败',
      assistant: '助手',
      thinking: '思考中…',
      thought: '已思考',
      model: '模型',
      ctx: '上下文',
      out: '输出',
      reasoningOut: '思考',
      cache: '缓存',
      defaultModel: '跟随默认',
      noModel: '未配置模型',
      effort: '思考',
      defaultEffort: '默认',
      effortHint: '本次对话的思考模式；「默认」跟随应用设置或模型自身的默认值。',
      tools: '工具',
      toolsEnabled: '启用工具',
      toolsDisabled: '工具已关闭',
      toolsHint: '为本次对话勾选工具。',
      toolsOffHint: '当前不调用工具，已勾选的工具仍会保留，重新开启即可继续使用。',
      toolToggleOff: '关闭工具调用',
      toolToggleOn: '启用工具调用',
      toolPersistHint: '勾选的工具会保留到新对话，并记住在这个浏览器中。',
      toolLimit: '最多 40 个工具，取消勾选一个后可添加其他工具。',
      webSearch: '网页搜索',
      toolSearch: '筛选工具…',
      toolLoading: '正在加载工具…',
      toolLoadFailed: '工具目录加载失败。',
      toolEmpty: '没有匹配的工具。',
      toolNeedsSession: '需要正式 DSH 会话',
      toolNeedsApproval: '请在「设置 → 临时对话」中允许',
      toolUnregistered: '工具已取消注册',
      searchUnavailable: '所选模型的搜索服务不可用',
      toolRunning: '运行中',
      toolFinished: '已完成',
      toolFailed: '失败',
      toolStopped: '已停止',
      toolUnavailable: '不可用',
      toolSources: '来源',
      copyCode: '复制',
      codeCopied: '已复制',
      codeCopyFailed: '复制失败',
      settingsHelp: '选择允许临时对话运行哪些工具。保存后可在「工具」菜单中勾选。',
      settingsScope: '请只允许你信任且可脱离 DSH 会话、工作区和审批独立运行的工具。',
      settingsSearch: '可用性取决于所选模型的 DSH 网页搜索服务。',
      settingsLoading: '正在加载设置…',
      settingsUnavailable: '暂时无法读取临时对话的工具设置。',
      settingsReadOnly: '当前配置为只读。',
      settingsRetry: '重试',
      settingsSave: '保存',
      settingsSaving: '正在保存…',
      settingsSaved: '工具设置已保存。',
      settingsSaveFailed: '工具设置保存失败，修改已保留。',
    };

    /**
     * Checked tools are the one quick-chat preference that outlives a
     * conversation: the allowlist rarely changes between chats, so re-checking
     * the same tools after every "New chat" is busywork. `remembered` mirrors
     * browser storage (what the user checked); the live pick in
     * `chat.enabledTools` is that set minus tools this session cannot run.
     * Chat history still lives in page memory and never reaches this store.
     * The master switch is remembered beside the set: it decides whether a
     * request sends tool schemas at all, so turning tools off never erases the
     * checked tools. Reopening restores both the switch and the selection.
     */
    const storage = (() => {
      try {
        const store = globalThis.localStorage;
        if (!store) return null;
        // Probe the write path: some embeddings expose the object but throw.
        store.setItem('__dsh_quick_chat_probe__', '1');
        store.removeItem('__dsh_quick_chat_probe__');
        return store;
      } catch {
        return null;
      }
    })();

    function storedTools() {
      if (!storage) return [];
      try {
        const value = JSON.parse(storage.getItem(TOOL_STORAGE_KEY) ?? '[]');
        if (!Array.isArray(value)) return [];
        return value
          .filter(name => typeof name === 'string' && name.length > 0)
          .slice(0, MAX_SELECTED_TOOLS);
      } catch {
        return [];
      }
    }

    const events = { controller: null, timer: null, retry: 0 };
    /** Reopen the invalidation stream after a drop, backing off to a steady retry. */
    function scheduleEventsReconnect() {
      if (events.timer !== null) return;
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(events.retry, 5));
      events.retry += 1;
      events.timer = setTimeout(() => {
        events.timer = null;
        connectEvents();
      }, delay);
    }

    /**
     * Follow the Host half's invalidation stream: a DSH configuration or
     * settings change pushes one event, and the open panel reloads the model
     * catalog and the current route's thinking modes without a page refresh.
     */
    async function connectEvents() {
      if (events.controller) return;
      const controller = new AbortController();
      events.controller = controller;
      try {
        const res = await fetch(EVENTS_URL, { signal: controller.signal });
        if (!res.ok) return;
        for await (const event of readEvents(res)) {
          if (event.type === 'ready') {
            events.retry = 0;
            tabs.forEach(tab => void tab.loadTools());
          } else if (event.type === 'invalidate') {
            if (event.reason === 'tools') tabs.forEach(tab => void tab.loadTools());
            else tabs.forEach(tab => void tab.refreshFromHost());
          }
        }
      } catch { /* Reconnect after a dropped stream. */ }
      finally {
        if (events.controller === controller) {
          events.controller = null;
          scheduleEventsReconnect();
        }
      }
    }

    /** Detach the stream and any pending retry; used when the plugin unloads. */
    function closeEvents() {
      if (events.timer !== null) { clearTimeout(events.timer); events.timer = null; }
      const controller = events.controller;
      events.controller = null;
      controller?.abort();
    }

    async function* readEvents(response) {
      if (!response.body) return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          buffer += decoder.decode(value, { stream: true });
          let split;
          while ((split = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            if (!frame.startsWith('data: ')) continue;
            let event;
            try { event = JSON.parse(frame.slice(6)); } catch { continue; }
            if (event && typeof event === 'object') yield event;
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }

    function createSession(previous) {
      const remembered = new Set(previous?.remembered ?? storedTools());

      function rememberTools() {
        if (!storage) return;
        try {
          if (remembered.size === 0) storage.removeItem(TOOL_STORAGE_KEY);
          else storage.setItem(TOOL_STORAGE_KEY, JSON.stringify([...remembered]));
        } catch { /* A full or blocked store only costs the preference. */ }
      }

      /** The tools master switch; a missing key keeps tools on for old installs. */
      function storedToolsEnabled() {
        if (!storage) return true;
        try {
          return storage.getItem(TOOL_ENABLED_KEY) !== '0';
        } catch {
          return true;
        }
      }

      function rememberToolsEnabled(enabled) {
        if (!storage) return;
        try { storage.setItem(TOOL_ENABLED_KEY, enabled ? '1' : '0'); } catch { /* preference only */ }
      }

      /** Check or uncheck a tool for this conversation and the stored preference. */
      function pickTool(name, enabled) {
        if (enabled) { remembered.add(name); chat.enabledTools.add(name); }
        else { remembered.delete(name); chat.enabledTools.delete(name); }
        rememberTools();
      }

      /** Turn tool calls off or on without touching the remembered checkboxes. */
      function setToolsEnabled(enabled) {
        if (chat.toolsEnabled === enabled) return;
        chat.toolsEnabled = enabled;
        rememberToolsEnabled(enabled);
        chat.notify();
      }

      /** Per-tab ephemeral store: survives panel unmount, dies with the page. */
      const chat = {
        remembered, draft: '', top: 0, following: true,
        messages: [],
        streaming: false,
        controller: null,
        listeners: new Set(),
        catalog: previous?.catalog ?? null,
        catalogRequested: false,
        catalogFailed: false,
        /** Explicit model pick; null/null follows the app default. */
        provider: previous?.provider ?? null,
        model: previous?.model ?? null,
        /** Reasoning efforts of the currently selected route (or null while unknown). */
        efforts: previous?.efforts ?? null,
        /** What "Default" resolves to for this route, when the host reports one. */
        defaultEffort: previous?.defaultEffort ?? null,
        /** Explicit reasoning-effort pick; null follows the route default. */
        effort: previous?.effort ?? null,
        effortsRequestedKey: previous?.effortsRequestedKey ?? null,
        tools: null,
        toolsFailed: false,
        toolsRequest: 0,
        enabledTools: new Set(previous?.enabledTools ?? remembered),
        /** Master switch: false sends no tool schemas but keeps the picks. */
        toolsEnabled: previous?.toolsEnabled ?? storedToolsEnabled(),
        subscribe(listener) {
          this.listeners.add(listener);
          return () => { this.listeners.delete(listener); };
        },
        notify() {
          for (const listener of this.listeners) listener();
        },
      };

      function historyForRequest() {
        const recent = chat.messages
          .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text && !m.error)
          .slice(-MAX_REQUEST_MESSAGES);
        return recent.slice(recent.findIndex((m) => m.role === 'user'))
          .map((m) => ({ role: m.role, text: m.text }));
      }

      async function loadCatalog() {
        try {
          const res = await fetch(CATALOG_URL);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          chat.catalog = await res.json();
          chat.catalogFailed = false;
          // A pick whose model vanished from the catalog (removed or renamed in
          // the DSH configuration) would otherwise pin a dead route forever.
          if (chat.provider && chat.model) {
            const listed = chat.catalog.providers.some((provider) => provider.id === chat.provider
              && provider.models.some((model) => model.id === chat.model));
            if (!listed) { chat.provider = null; chat.model = null; chat.effort = null; }
          }
        } catch {
          chat.catalogFailed = true;
        }
        chat.notify();
      }

      /** The route the current picks resolve to, as [provider, model] or null. */
      function currentRoute() {
        if (chat.provider && chat.model) return [chat.provider, chat.model];
        const catalog = chat.catalog;
        if (catalog?.default?.provider && catalog?.default?.model) {
          return [catalog.default.provider, catalog.default.model];
        }
        return null;
      }

      async function loadTools() {
        const request = ++chat.toolsRequest;
        const [provider] = currentRoute() ?? [];
        try {
          const query = provider ? `?provider=${encodeURIComponent(provider)}` : '';
          const res = await fetch(TOOLS_URL + query);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const { tools } = await res.json();
          if (request !== chat.toolsRequest) return;
          chat.tools = tools.sort((left, right) =>
            Number(Boolean(left.unavailable)) - Number(Boolean(right.unavailable)) || left.name.localeCompare(right.name));
          // Reconcile the stored pick with this catalog: a remembered tool that
          // has registered again becomes live, one that is merely missing only
          // leaves this session, and one that can never run here (no allowlist
          // entry, needs a session) is forgotten so it cannot resurrect later.
          let forgotten = false;
          for (const name of [...remembered]) {
            const tool = tools.find(candidate => candidate.name === name);
            if (!tool) chat.enabledTools.delete(name);
            else if (tool.unavailable === 'toolNeedsApproval' || tool.unavailable === 'toolNeedsSession') {
              remembered.delete(name);
              chat.enabledTools.delete(name);
              forgotten = true;
            } else chat.enabledTools.add(name);
          }
          if (forgotten) rememberTools();
          chat.toolsFailed = false;
        } catch {
          if (request !== chat.toolsRequest) return;
          chat.toolsFailed = true;
        }
        chat.notify();
      }

      /** Load the selected route's reasoning efforts once per route change. */
      async function loadEfforts() {
        const route = currentRoute();
        const key = route ? route.join('|||') : '';
        if (chat.effortsRequestedKey !== key) {
          chat.effort = null;
          chat.defaultEffort = null;
          chat.efforts = null;
        }
        chat.effortsRequestedKey = key;
        if (!route) { chat.efforts = null; chat.notify(); return; }
        try {
          const res = await fetch(`${EFFORTS_URL}?provider=${encodeURIComponent(route[0])}&model=${encodeURIComponent(route[1])}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (chat.effortsRequestedKey !== key) return; // a newer pick superseded this load
          chat.efforts = Array.isArray(data.efforts) ? data.efforts : [];
          chat.defaultEffort = typeof data.defaultEffort === 'string' ? data.defaultEffort : null;
          if (!chat.efforts.some((entry) => entry.id === chat.effort)) chat.effort = null;
        } catch {
          if (chat.effortsRequestedKey !== key) return;
          // A failed lookup hides the picker; the route's own default still
          // applies. The next route change retries the load.
          chat.efforts = [];
          chat.defaultEffort = null;
        }
        chat.notify();
      }

      function stopStreaming() {
        if (chat.controller) chat.controller.abort();
      }

      /** Reload everything the DSH configuration shapes, keeping best-known values on failure. */
      async function refreshFromHost() {
        await loadCatalog();
        await Promise.all([loadEfforts(), loadTools()]);
      }

      async function sendMessage(text) {
        const content = text.trim();
        if (!content || chat.streaming) return;
        chat.messages.push({ role: 'user', text: content });
        const turn = {
          role: 'assistant', text: '', reasoning: '', error: null, running: true, reasoningManual: undefined, tools: new Map(),
        };
        chat.messages.push(turn);
        chat.streaming = true;
        updatePanel();
        chat.notify();

        const controller = new AbortController();
        chat.controller = controller;
        // Batch per-frame during streaming: hundreds of deltas a second must not
        // each trigger a full Markdown re-parse and re-render.
        let notifyQueued = false;
        const scheduleNotify = () => {
          if (notifyQueued) return;
          notifyQueued = true;
          requestAnimationFrame(() => {
            notifyQueued = false;
            chat.notify();
          });
        };
        const patch = (mutate) => { mutate(turn); scheduleNotify(); };

        try {
          const res = await fetch(CHAT_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              messages: historyForRequest(),
              ...(chat.provider && chat.model ? { provider: chat.provider, model: chat.model } : {}),
              ...(chat.effort ? { reasoningEffort: chat.effort } : {}),
              ...(chat.toolsEnabled && chat.enabledTools.size > 0 ? { tools: [...chat.enabledTools] } : {}),
            }),
            signal: controller.signal,
          });
          if (!res.ok) {
            let message = `HTTP ${res.status}`;
            try {
              const data = await res.json();
              if (data && data.error) message = data.error;
            } catch { /* keep the HTTP status message */ }
            patch((m) => { m.error = message; });
            return;
          }
          for await (const event of readEvents(res)) {
            if (event.type === 'meta') {
              patch((m) => { m.meta = { provider: event.provider, model: event.model, contextWindow: event.contextWindow }; });
            } else if (event.type === 'delta') {
              patch((m) => { m.text += event.text; });
            } else if (event.type === 'reasoning') {
              patch((m) => { m.reasoning += event.text; });
            } else if (event.type === 'usage') {
              patch((m) => { m.usage = event.usage; m.modelMs = event.modelMs; });
            } else if (event.type === 'tool-start' || event.type === 'tool-result' || event.type === 'tool-unavailable') {
              const key = event.type === 'tool-unavailable' ? `unavailable:${event.name}` : event.id;
              patch((m) => { m.tools.set(key, event); });
            } else if (event.type === 'error') {
              patch((m) => { m.error = event.message; });
            } else if (event.type === 'done') {
              patch((m) => { m.elapsedMs = event.elapsedMs; });
            }
          }
        } catch (error) {
          if (!(error && (error.name === 'AbortError' || String(error).includes('abort')))) {
            patch((m) => { m.error = error instanceof Error ? error.message : String(error); });
          }
        } finally {
          patch((m) => { m.running = false; });
          if (chat.controller === controller) {
            chat.streaming = false;
            chat.controller = null;
            session.unread = session !== active;
            updatePanel();
          }
          chat.notify();
        }
      }

      // ---------- lightweight Markdown renderer (safe: no HTML anywhere) ----------

      const CODE_FENCE_RE = /^\s*(`{3,}|~{3,})\s*(\S*)/;
      const CLOSING_CODE_FENCE_RE = /^\s*(`{3,}|~{3,})\s*$/;
      const INLINE_RE = new RegExp([
        /(?<![\\`])(?<ticks>`+)(?!`)(?<code>.+?)(?<!`)\k<ticks>(?!`)/,
        /(?<![\\$])\$(?![\s$])(?<dollars>(?:\\.|[^\\$\n])+?)(?<!\s)\$(?![$\d])/,
        /(?<!\\)\\\((?<latex>.+?)\\\)/,
        /(?<bold>\*\*[^*\n]+\*\*|__[^_\n]+__)/,
        /(?<em>\*[^*\n]+\*)/,
        /(?<strike>~~[^~\n]+~~)/,
        /(?<link>\[[^\]\n]*\]\([^)\s]+\))/,
        /https?:\/\/[^\s<>()"']+/,
      ].map(pattern => pattern.source).join('|'), 'g');

      function renderInline(text) {
        const children = [];
        let last = 0;
        // matchAll runs on a per-call copy of the regex: nested renderInline
        // calls (bold/italic contents) can never disturb this scan, which a
        // shared exec() loop would — and did, looping forever.
        for (const match of text.matchAll(INLINE_RE)) {
          const token = match[0];
          const { code, dollars, latex, bold, em, strike, link } = match.groups;
          if (match.index > last) children.push(text.slice(last, match.index));
          const key = children.length;
          if (code !== undefined) {
            children.push(h('code', { key, className: 'qkc-md-inline-code' }, code));
          } else if (dollars || latex) {
            children.push(h(MathFormula, { key, code: dollars ?? latex, source: token, inline: true }));
          } else if (bold) {
            children.push(h('strong', { key }, renderInline(token.slice(2, -2))));
          } else if (em) {
            children.push(h('em', { key }, renderInline(token.slice(1, -1))));
          } else if (strike) {
            children.push(h('del', { key }, renderInline(token.slice(2, -2))));
          } else if (link) {
            const split = token.indexOf('](');
            const label = token.slice(1, split);
            const href = token.slice(split + 2, -1);
            children.push(h('a', { key, href, target: '_blank', rel: 'noreferrer' }, label || href));
          } else {
            children.push(h('a', { key, href: token, target: '_blank', rel: 'noreferrer' }, token));
          }
          last = match.index + token.length;
        }
        if (last < text.length) children.push(text.slice(last));
        return children;
      }

      function mdBlocks(text) {
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        const blocks = [];
        let i = 0;
        while (i < lines.length) {
          const line = lines[i];
          const codeFence = CODE_FENCE_RE.exec(line);
          const math = readDisplayMath(lines, i);
          if (codeFence) {
            const [, fence, lang] = codeFence;
            const code = [];
            i++;
            while (i < lines.length) {
              const closer = CLOSING_CODE_FENCE_RE.exec(lines[i])?.[1];
              if (closer?.[0] === fence[0] && closer.length >= fence.length) break;
              code.push(lines[i]);
              i++;
            }
            i++; // skip the closing fence (or run past the end)
            blocks.push({ type: 'code', lang, code: code.join('\n') });
          } else if (math) {
            blocks.push({ type: 'math', code: math.code, text: lines.slice(i, math.end).join('\n') });
            i = math.end;
          } else if (/^\s*#{1,6}\s+/.test(line)) {
            const level = Math.min(line.match(/^\s*(#+)/)[1].length, 4);
            blocks.push({ type: 'heading', level, text: line.replace(/^\s*#+\s+/, '') });
            i++;
          } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
            blocks.push({ type: 'hr' });
            i++;
          } else if (/^\s*>/.test(line)) {
            const quote = [];
            while (i < lines.length && /^\s*>/.test(lines[i])) {
              quote.push(lines[i].replace(/^\s*>\s?/, ''));
              i++;
            }
            blocks.push({ type: 'quote', text: quote.join('\n') });
          } else if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
            const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
            const header = cells(line);
            i += 2;
            const rows = [];
            while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
            blocks.push({ type: 'table', header, rows });
          } else if (/^\s*([-*+])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
            const ordered = /^\s*\d/.test(line);
            const items = [];
            while (i < lines.length) {
              const match = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
              if (match) { items.push(match[1]); i++; continue; }
              if (/^\s{2,}\S/.test(lines[i]) && items.length > 0) { items[items.length - 1] += `\n${lines[i].trim()}`; i++; continue; }
              break;
            }
            blocks.push({ type: 'list', ordered, items });
          } else if (line.trim() === '') {
            i++;
          } else if (looksLikeMath(line)) {
            blocks.push({ type: 'math', code: line.trim(), text: line });
            i++;
          } else {
            const paragraph = [line];
            i++;
            while (i < lines.length && lines[i].trim() !== ''
              && !CODE_FENCE_RE.test(lines[i])
              && !/^\s*(\$\$(?!\$)|\\\[|#{1,6}\s|>|(-{3,}|\*{3,}|_{3,})\s*$|\|.*\|\s*$|([-*+]|\d+[.)])\s+)/.test(lines[i])
              && !looksLikeMath(lines[i])) {
              paragraph.push(lines[i]);
              i++;
            }
            blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
          }
        }
        return blocks;
      }

      function readDisplayMath(lines, start) {
        const line = lines[start].trim();
        const sameLine = /^\$\$(?!\$)(.+?)(?<!\\)\$\$$|^\\\[(.+?)\\\]$/.exec(line);
        if (sameLine) return { code: (sameLine[1] ?? sameLine[2]).trim(), end: start + 1 };
        const closer = line === '$$' ? '$$' : line === '\\[' ? '\\]' : null;
        if (!closer) return null;
        for (let i = start + 1; i < lines.length; i++) {
          if (lines[i].trim() === closer) return { code: lines.slice(start + 1, i).join('\n'), end: i + 1 };
          if (CODE_FENCE_RE.test(lines[i])) break;
        }
        return null;
      }

      function looksLikeMath(line) {
        if (/[`$]/.test(line) || !/^\s*[\w\\({\u0370-\u03ff-]/.test(line)) return false;
        if (!/[=^_≤≥≠≈]|\\[A-Za-z]+/.test(line)) return false;
        // Bare formulas may contain commands, but ordinary sentences should stay as prose.
        const remainder = line.replace(/\\(?:text|operatorname)\{[^{}]*\}|\\[A-Za-z]+/g, '');
        return !/[A-Za-z]{3,}|[^\x00-\x7f\u0370-\u03ff\u2200-\u22ff]/.test(remainder);
      }

      function MathFormula({ code, source, inline = false }) {
        const ref = React.useRef(null);
        const [failedCode, setFailedCode] = React.useState(null);
        // Markdown-escaped limits such as \sum\_{n} still denote subscripts.
        const tex = code.replace(/(\\(?:sum|prod|coprod|lim(?:inf|sup)?|[a-z]?int))\\_(?=\{)/g, '$1_');
        React.useLayoutEffect(() => {
          const formula = ref.current;
          if (!formula) return;
          const unknownCommand = [...formula.querySelectorAll('mstyle[mathcolor="#cc0000"] mtext')]
            .some(node => /^\\[A-Za-z]+$/.test(node.textContent));
          if (!formula.querySelector('.katex') || formula.querySelector('.katex-error, merror') || unknownCommand) {
            setFailedCode(tex);
          }
        }, [tex]);
        if (!FenceMathBlock || failedCode === tex) {
          return inline ? source : h('p', { className: 'qkc-md-p' }, source);
        }
        return h(inline ? 'span' : 'div', {
          ref, className: inline ? 'qkc-md-math-inline' : 'qkc-md-math',
        }, h(FenceMathBlock, { code: inline ? '\\textstyle ' + tex : tex }));
      }

      function usePlainCopy(text) {
        const [status, setStatus] = React.useState(null);
        React.useEffect(() => {
          if (!status) return;
          const timeout = window.setTimeout(() => setStatus(null), 1600);
          return () => window.clearTimeout(timeout);
        }, [status]);
        return {
          copied: status === 'codeCopied',
          failed: status === 'codeCopyFailed',
          async onCopy() {
            try {
              await navigator.clipboard.writeText(text);
              setStatus('codeCopied');
            } catch {
              setStatus('codeCopyFailed');
            }
          },
        };
      }

      const useAnswerCopy = ui?.useClipboardCopy ?? usePlainCopy;
      function AnswerCopy({ text, t }) {
        const { copied, failed, onCopy } = useAnswerCopy(text);
        const label = t(failed ? 'codeCopyFailed' : copied ? 'codeCopied' : 'copyCode');
        const Icon = copied ? ui?.IconCheckOutlineRegular : ui?.IconCopyOutlineRegular;
        const button = h('button', {
          type: 'button', className: 'qkc-answer-copy', onClick: onCopy,
          'aria-label': label, title: ui?.Tooltip ? undefined : label,
        }, Icon ? h(Icon) : copied ? '✓' : '⧉');
        return ui?.Tooltip ? h(ui.Tooltip, { label, side: 'bottom' }, button) : button;
      }

      function PlainCodeBlock({ code, lang, t }) {
        const { copied, failed, onCopy } = usePlainCopy(code);
        return h('div', { className: 'qkc-md-code-block' },
          h('div', { className: 'qkc-md-code-header' },
            h('span', null, lang),
            h(ChatButton, {
              className: 'qkc-md-code-copy',
              onClick: onCopy,
            }, t(failed ? 'codeCopyFailed' : copied ? 'codeCopied' : 'copyCode'))),
          h('pre', { className: 'qkc-md-pre' }, h('code', { className: 'qkc-md-code' }, code)));
      }

      function renderMarkdown(text, streaming, t) {
        return h('div', { className: 'qkc-md' }, mdBlocks(text).map((block, index) => {
          switch (block.type) {
            case 'code':
              return FenceCodeBlock
                ? h(FenceCodeBlock, {
                  key: index, code: block.code, lang: block.lang || undefined, streaming,
                  labels: { copyLabel: t('copyCode'), copiedLabel: t('codeCopied') },
                })
                : h(PlainCodeBlock, { key: index, code: block.code, lang: block.lang, t });
            case 'math':
              return h(MathFormula, { key: index, code: block.code, source: block.text });
            case 'heading': {
              const tag = `h${Math.min(block.level + 1, 5)}`; // h2..h5 inside a message
              return h(tag, { key: index, className: `qkc-md-h qkc-md-h${block.level}` }, renderInline(block.text));
            }
            case 'hr':
              return h('hr', { key: index, className: 'qkc-md-hr' });
            case 'quote':
              return h('blockquote', { key: index, className: 'qkc-md-quote' }, renderMarkdown(block.text, streaming, t));
            case 'table':
              return h('table', { key: index, className: 'qkc-md-table' },
                h('thead', {},
                  h('tr', {}, block.header.map((cell, cellIndex) =>
                    h('th', { key: cellIndex }, renderInline(cell))))),
                h('tbody', {}, block.rows.map((row, rowIndex) =>
                  h('tr', { key: rowIndex }, row.map((cell, cellIndex) =>
                    h('td', { key: cellIndex }, renderInline(cell)))))));
            case 'list':
              return block.ordered
                ? h('ol', { key: index, className: 'qkc-md-list' }, block.items.map((item, itemIndex) =>
                  h('li', { key: itemIndex }, renderInline(item))))
                : h('ul', { key: index, className: 'qkc-md-list' }, block.items.map((item, itemIndex) =>
                  h('li', { key: itemIndex }, renderInline(item))));
            default:
              return h('p', { key: index, className: 'qkc-md-p' }, renderInline(block.text));
          }
        }));
      }

      function renderMarkdownSafe(text, streaming, t) {
        try {
          return renderMarkdown(text, streaming, t);
        } catch {
          return h('div', { className: 'qkc-md' }, text);
        }
      }

      // ---------- panel pieces ----------

      function formatTokens(value) {
        return value >= 10_000 ? `${(value / 1000).toFixed(1)}k` : String(value);
      }

      function ReasoningSection({ message, t }) {
        if (!message.reasoning) return null;
        const effectiveOpen = message.running
          ? message.reasoningManual !== false
          : message.reasoningManual === true;
        const toggle = () => {
          message.reasoningManual = !effectiveOpen;
          chat.notify();
        };
        return h('div', { className: 'qkc-reasoning' },
          h('button', { type: 'button', className: 'qkc-reasoning-toggle', onClick: toggle },
            h('span', { className: `qkc-chevron${effectiveOpen ? ' qkc-open' : ''}`, 'aria-hidden': true }, '▸'),
            message.running ? t('thinking') : t('thought')),
          effectiveOpen ? h('div', { className: 'qkc-reasoning-body' }, message.reasoning) : null);
      }

      function StatsRow({ message, t }) {
        const usage = message.usage;
        const parts = [];
        if (usage) {
          // Use the latest model step for its input size and the whole turn for output.
          const prompt = usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
          if (prompt > 0) {
            parts.push(message.meta?.contextWindow
              ? `${t('ctx')} ${formatTokens(prompt)} / ${formatTokens(message.meta.contextWindow)}`
              : `${t('ctx')} ${formatTokens(prompt)}`);
          }
          if (typeof usage.outputTokens === 'number' && usage.outputTokens > 0) {
            // Split the reported output into reasoning and visible parts.
            // Providers that report reasoningTokens make this exact; the rest
            // get a character-share estimate (thinking never re-enters
            // history, so the two together always equal outputTokens).
            let reasoning = 0;
            if (typeof usage.reasoningTokens === 'number') {
              reasoning = Math.min(usage.reasoningTokens, usage.outputTokens);
            } else if (message.reasoning) {
              const total = message.reasoning.length + message.text.length;
              if (total > 0) {
                reasoning = Math.min(usage.outputTokens, Math.max(1, Math.round(usage.outputTokens * message.reasoning.length / total)));
              }
            }
            const visible = usage.outputTokens - reasoning;
            parts.push(`${t('out')} ${formatTokens(visible)}`);
            parts.push(`${t('reasoningOut')} ${formatTokens(reasoning)}`);
          }
          const modelMs = message.modelMs ?? message.elapsedMs;
          if (usage.outputTokens > 0 && modelMs > 0) {
            parts.push(`${(usage.outputTokens / modelMs * 1000).toFixed(1)} tok/s`);
          }
          const cached = usage.cacheReadTokens;
          if (cached !== undefined) {
            const denominator = usage.inputTokens + cached + (usage.cacheWriteTokens ?? 0);
            if (denominator > 0) parts.push(`${t('cache')} ${Math.round(cached / denominator * 100)}%`);
          }
        }
        if (message.elapsedMs > 0) parts.push(`${(message.elapsedMs / 1000).toFixed(1)}s`);
        if (parts.length === 0) return null;
        const items = [];
        parts.forEach((part, index) => {
          if (index > 0) items.push(h('span', { key: `s${index}`, className: 'qkc-stat-sep', 'aria-hidden': true }, '·'));
          items.push(h('span', { key: `v${index}`, className: 'qkc-stat' }, part));
        });
        return h('div', { className: 'qkc-stats' }, items);
      }

      function MessageRow({ message, t }) {
        const rowClass = message.role === 'user' ? 'qkc-row qkc-user' : 'qkc-row qkc-assistant';
        const children = [];
        if (message.role === 'assistant') {
          children.push(h('div', { key: 'byline', className: 'qkc-byline' }, t('assistant')));
          children.push(h(ReasoningSection, { key: 'reasoning', message, t }));
          for (const [key, tool] of message.tools) {
            const state = tool.type === 'tool-unavailable' ? 'toolUnavailable'
              : tool.type === 'tool-start' ? (message.running ? 'toolRunning' : 'toolStopped')
                : (tool.isError ? 'toolFailed' : 'toolFinished');
            const heading = [
              h('span', { key: 'name', className: 'qkc-tool-name' }, tool.name === 'web_search' ? t('webSearch') : tool.name),
              h('span', { key: 'state', className: 'qkc-tool-state' }, t(state)),
            ];
            const detail = tool.reason ? t(tool.reason) : tool.preview;
            children.push(detail || tool.sources?.length
              ? h('details', { key, className: 'qkc-tool-card', 'data-state': state },
                h('summary', null, heading),
                detail ? h('div', { className: 'qkc-tool-preview' }, detail) : null,
                tool.sources?.length ? h('ul', { className: 'qkc-tool-sources', 'aria-label': t('toolSources') },
                  tool.sources.map(source => h('li', { key: source.url },
                    h('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer' }, source.title)))) : null)
              : h('div', { key, className: 'qkc-tool-card', 'data-state': state, role: 'status' }, heading));
          }
          children.push(h('div', { key: 'text', className: 'qkc-text' },
            message.text ? renderMarkdownSafe(message.text, message.running, t)
              : (message.running && !message.reasoning && message.tools.size === 0
                ? h('span', { className: 'qkc-pending' }, t('thinking')) : null)));
          if (message.error) {
            children.push(h('div', { key: 'error', className: 'qkc-error' }, `${t('errorPrefix')}: ${message.error}`));
          }
          children.push(h('div', { key: 'footer', className: 'qkc-answer-footer' },
            !message.running && message.text?.trim() ? h(AnswerCopy, { text: message.text, t }) : null,
            h(StatsRow, { message, t })));
        } else {
          children.push(h('div', { key: 'text', className: 'qkc-text' }, message.text));
        }
        return h('div', { className: rowClass }, h('div', { className: 'qkc-bubble' }, children));
      }

      function ModelPicker({ t }) {
        const catalog = chat.catalog;
        const disabled = chat.streaming || !catalog || catalog.providers.length === 0;
        if (chat.catalogFailed) {
          return h('span', { className: 'qkc-model' }, t('defaultModel'));
        }
        if (!catalog) {
          return h('span', { className: 'qkc-model qkc-model-loading' }, `${t('model')}…`);
        }
        const defaultKey = catalog.default ? `${catalog.default.provider}|||${catalog.default.model}` : null;
        const selectedKey = chat.provider && chat.model
          ? `${chat.provider}|||${chat.model}`
          : (defaultKey ?? '');
        const options = [];
        const seen = new Set();
        const pushOption = (provider, model) => {
          const key = `${provider}|||${model}`;
          if (seen.has(key)) return;
          seen.add(key);
          options.push({ key, provider, model });
        };
        if (defaultKey) {
          pushOption(catalog.default.provider, catalog.default.model);
        }
        for (const provider of catalog.providers) {
          for (const model of provider.models) {
            pushOption(provider.id, model.id);
          }
        }
        if (options.length === 0) {
          return h('span', { className: 'qkc-model' }, t('noModel'));
        }
        return h('select', {
          className: 'qkc-select',
          value: selectedKey,
          disabled,
          title: t('model'),
          'aria-label': t('model'),
          onChange: (event) => {
            const [provider, model] = event.target.value.split('|||');
            if (defaultKey && event.target.value === defaultKey) {
              chat.provider = null;
              chat.model = null;
            } else {
              chat.provider = provider;
              chat.model = model;
            }
            chat.notify();
          },
        }, options.map((option) => h('option', { key: option.key, value: option.key },
          `${option.provider} · ${option.model}`)));
      }

      function ChatButton({ className, variant = 'ghost', children, ...props }) {
        return Button
          ? h(Button, { className, type: 'button', size: 'sm', variant, ...props }, children)
          : h('button', {
            className: 'qkc-btn ' + className, type: 'button', 'data-variant': variant, ...props,
          }, children);
      }

      function toolLabel(tool, t) {
        return tool.name === 'web_search' ? `${t('webSearch')} · ${tool.name}` : tool.name;
      }

      function matchesTool(tool, filter, t) {
        return `${toolLabel(tool, t)} ${tool.description ?? ''}`.toLowerCase().includes(filter);
      }

      function ToolSettings({ t, form, reloadSettings }) {
        const [, renderCatalog] = React.useReducer(value => value + 1, 0);
        const [filter, setFilter] = React.useState('');
        const [edits, setEdits] = React.useState(() => new Map());
        const [saving, setSaving] = React.useState(false);
        const [result, setResult] = React.useState(null);
        const snapshot = React.useSyncExternalStore(
          React.useCallback(listener => form.subscribe(listener), [form]),
          React.useCallback(() => form.getSnapshot(), [form]),
        );
        React.useEffect(() => {
          const unsubscribe = chat.subscribe(renderCatalog);
          void loadTools();
          void connectEvents();
          return unsubscribe;
        }, []);

        const saved = new Set(snapshot.value?.standaloneTools ?? []);
        const rows = new Map((chat.tools ?? []).map(tool => [tool.name, tool]));
        for (const name of saved) {
          if (!rows.has(name)) rows.set(name, { name, unavailable: 'toolUnregistered' });
        }
        const matches = [...rows.values()].filter(tool => matchesTool(tool, filter.trim().toLowerCase(), t));
        const pending = [...edits].filter(([name, enabled]) => enabled !== saved.has(name));
        const writable = snapshot.status === 'ready' && snapshot.writable;

        async function save() {
          if (!writable || saving || pending.length === 0) return;
          const allowed = new Set(saved);
          for (const [name, enabled] of pending) {
            if (enabled) allowed.add(name);
            else allowed.delete(name);
          }
          setSaving(true);
          setResult(null);
          try {
            if (!await form.mutate([{ op: 'set', path: ['standaloneTools'], value: [...allowed] }], snapshot.revision)) {
              setResult('settingsSaveFailed');
              return;
            }
            setEdits(new Map());
            setResult('settingsSaved');
            void loadTools();
          } catch {
            setResult('settingsSaveFailed');
          } finally {
            setSaving(false);
          }
        }

        const notice = snapshot.status === 'loading' ? 'settingsLoading'
          : snapshot.status !== 'ready' ? 'settingsUnavailable'
            : snapshot.writable ? null : 'settingsReadOnly';
        return h('section', { className: 'qkc-settings', 'aria-label': t('title') },
          h('header', { className: 'qkc-settings-header' },
            h('h2', null, t('tools')),
            h('p', null, t('settingsHelp')),
            h('p', null, t('settingsScope'))),
          notice ? h('p', { role: 'status', className: 'qkc-settings-notice' }, t(notice)) : null,
          chat.toolsFailed || snapshot.status === 'unavailable' ? h('div', { className: 'qkc-settings-error' },
            chat.toolsFailed ? h('p', { role: 'status' }, t('toolLoadFailed')) : null,
            h(ChatButton, {
              className: 'qkc-settings-retry', variant: 'outline',
              onClick: () => { void loadTools(); void reloadSettings(); },
            }, t('settingsRetry'))) : null,
          h('input', {
            type: 'search', className: 'qkc-tool-filter qkc-settings-filter', value: filter,
            placeholder: t('toolSearch'), 'aria-label': t('toolSearch'),
            onChange: event => setFilter(event.target.value),
          }),
          matches.length > 0 ? h('ul', { className: 'qkc-settings-list' }, matches.map(tool => {
            const checked = edits.get(tool.name) ?? saved.has(tool.name);
            const canEnable = !tool.useSearchService
              && (tool.unavailable === undefined || tool.unavailable === 'toolNeedsApproval');
            const hint = tool.useSearchService ? 'settingsSearch'
              : tool.unavailable === 'toolNeedsApproval' ? null : tool.unavailable;
            const disabled = !writable || saving || (!canEnable && !checked);
            const toggle = enabled => {
              setEdits(current => new Map(current).set(tool.name, enabled));
              setResult(null);
            };
            return h('li', { key: tool.name, className: 'qkc-settings-tool' },
              h('div', { className: 'qkc-settings-info' },
                h('span', { className: 'qkc-tool-name' }, toolLabel(tool, t)),
                tool.description ? h('p', null, tool.description) : null,
                hint ? h('p', { className: 'qkc-settings-tool-hint' }, t(hint)) : null),
              tool.useSearchService && !checked ? null : Switch
                ? h(Switch, { label: toolLabel(tool, t), checked, disabled, onChange: toggle })
                : h('input', {
                  type: 'checkbox', 'aria-label': toolLabel(tool, t), checked, disabled,
                  onChange: event => toggle(event.target.checked),
                }));
          })) : chat.toolsFailed ? null : h('p', { className: 'qkc-settings-notice' },
            t(chat.tools ? 'toolEmpty' : 'toolLoading')),
          h('footer', { className: 'qkc-settings-actions' },
            result ? h('span', {
              role: result === 'settingsSaveFailed' ? 'alert' : 'status',
            }, t(result)) : null,
            h(ChatButton, {
              className: 'qkc-settings-save', variant: 'primary', onClick: () => { void save(); },
              disabled: !writable || saving || pending.length === 0,
            }, t(saving ? 'settingsSaving' : 'settingsSave'))));
      }

      function ToolPicker({ t }) {
        const [pickerOpen, setOpen] = React.useState(false);
        const [filter, setFilter] = React.useState('');
        const root = React.useRef(null);
        const search = React.useRef(null);
        const popover = React.useRef(null);
        const dialogId = React.useId();
        const toolsOn = chat.toolsEnabled;
        const canOpen = toolsOn && !chat.streaming;
        const open = canOpen && pickerOpen;
        React.useLayoutEffect(() => {
          if (!open) return;
          const anchor = root.current;
          const composer = anchor.closest('.qkc-composer');
          const menu = popover.current;
          const fit = () => {
            const bounds = composer.getBoundingClientRect();
            const edge = anchor.getBoundingClientRect().right;
            const available = Math.min(bounds.width, Math.max(350, edge - bounds.left));
            menu.style.right = Math.min(0, edge - bounds.left - available) + 'px';
            menu.style.maxWidth = `${available}px`;
          };
          fit();
          const observer = new ResizeObserver(fit);
          observer.observe(composer);
          observer.observe(anchor.parentElement);
          for (const control of anchor.parentElement.children) observer.observe(control);
          return () => observer.disconnect();
        }, [open]);
        React.useEffect(() => {
          if (!open) return;
          search.current?.focus({ preventScroll: true });
          const dismiss = (event) => {
            if (!root.current?.contains(event.target)) setOpen(false);
          };
          document.addEventListener('pointerdown', dismiss);
          return () => document.removeEventListener('pointerdown', dismiss);
        }, [open]);
        React.useEffect(() => {
          if (!canOpen) setOpen(false);
        }, [canOpen]);

        const enabled = chat.enabledTools.size;
        const query = filter.trim().toLowerCase();
        const matches = chat.tools?.filter(tool => matchesTool(tool, query, t)) ?? [];
        const list = matches.length > 0 ? matches.map(tool => {
          const checked = chat.enabledTools.has(tool.name);
          return h('label', { key: tool.name, className: 'qkc-tool-option' },
            h('input', {
              type: 'checkbox', checked,
              disabled: !checked && (Boolean(tool.unavailable) || chat.enabledTools.size >= MAX_SELECTED_TOOLS),
              onChange: (event) => {
                pickTool(tool.name, event.target.checked);
                chat.notify();
              },
            }),
            h('span', { className: 'qkc-tool-option-text' },
              h('span', { className: 'qkc-tool-name' }, toolLabel(tool, t)),
              tool.description ? h('span', { className: 'qkc-tool-description', title: tool.description }, tool.description) : null,
              tool.unavailable ? h('span', { className: 'qkc-tool-state' }, t(tool.unavailable)) : null));
        }) : h('p', { className: 'qkc-tool-placeholder' },
          t(chat.toolsFailed ? 'toolLoadFailed' : (chat.tools ? 'toolEmpty' : 'toolLoading')));
        const hint = enabled >= MAX_SELECTED_TOOLS ? 'toolLimit' : (storage ? 'toolPersistHint' : null);
        const toolsLabel = t('tools');
        const offLabel = t('toolsDisabled');
        const label = !toolsOn ? offLabel : (enabled > 0 ? `${toolsLabel} · ${enabled}` : toolsLabel);

        return h('div', {
          ref: root, className: 'qkc-tools',
          onKeyDown: (event) => {
            if (event.key !== 'Escape' || !open) return;
            event.stopPropagation();
            setOpen(false);
            root.current?.querySelector('.qkc-tools-trigger')?.focus();
          },
        },
        h('div', { className: 'qkc-tools-group', 'data-tools-off': !toolsOn || undefined },
          h('label', {
            className: 'qkc-tools-toggle',
            title: toolsOn ? t('toolToggleOff') : t('toolToggleOn'),
          }, h('input', {
            type: 'checkbox', checked: toolsOn, disabled: chat.streaming,
            'aria-label': t('toolsEnabled'),
            onChange: event => setToolsEnabled(event.target.checked),
          })),
          h('button', {
            type: 'button', className: 'qkc-tools-trigger', disabled: !canOpen,
            'aria-expanded': open, 'aria-controls': open ? dialogId : undefined,
            'aria-haspopup': 'dialog',
            title: toolsOn ? t('toolsHint') : t('toolsOffHint'),
            onClick: () => {
              if (!open) { setFilter(''); void loadTools(); }
              setOpen(!open);
            },
          },
            h('span', { className: 'qkc-tools-caption' },
              h('span', null, label),
              // Size the same grid cell for both states and the widest tool count.
              h('span', { 'aria-hidden': true }, offLabel),
              h('span', { 'aria-hidden': true }, `${toolsLabel} · ${MAX_SELECTED_TOOLS}`)),
            h('span', { className: 'qkc-tools-chevron', 'aria-hidden': true }))),
        open ? h('div', {
          ref: popover, className: 'qkc-tools-popover',
          id: dialogId, role: 'dialog', 'aria-label': t('tools'),
        },
          h('input', {
            ref: search, type: 'search', className: 'qkc-tool-filter', value: filter,
            placeholder: t('toolSearch'), 'aria-label': t('toolSearch'),
            onChange: event => setFilter(event.target.value),
          }),
          h('div', { className: 'qkc-tools-list' }, list),
          hint ? h('p', { className: 'qkc-tools-hint' }, t(hint)) : null) : null);
      }

      /** Reasoning-effort picker; hidden until the route's efforts are known. */
      function ThinkingPicker({ t }) {
        const route = currentRoute();
        if (!route) return null;
        if (chat.efforts === null || chat.effortsRequestedKey !== route.join('|||')) {
          return h('span', { className: 'qkc-model qkc-model-loading' }, `${t('effort')}…`);
        }
        // "Default" names the level it actually resolves to, so an unset picker
        // never leaves the effective thinking mode a mystery.
        const resolved = chat.defaultEffort === null
          ? null
          : chat.efforts.find((entry) => entry && entry.id === chat.defaultEffort);
        const defaultLabel = resolved
          ? `${t('defaultEffort')} · ${resolved.name || resolved.id}`
          : t('defaultEffort');
        const options = [h('option', { key: '', value: '' }, defaultLabel)];
        for (const entry of chat.efforts) {
          if (!entry || typeof entry.id !== 'string' || entry.id === '') continue;
          options.push(h('option', { key: entry.id, value: entry.id }, entry.name || entry.id));
        }
        if (options.length === 1) return null; // this model exposes no thinking modes
        return h('select', {
          className: 'qkc-select qkc-effort',
          value: chat.effort ?? '',
          disabled: chat.streaming,
          title: t('effortHint'),
          'aria-label': t('effort'),
          onChange: (event) => {
            chat.effort = event.target.value === '' ? null : event.target.value;
            chat.notify();
          },
        }, options);
      }

      /** Feed DSH's model menu a local directory, without invoking its session-bound selector. */
      // Quick chat has no session or agent team. Apply the host selector to absent state.
      function useEmptyProjection(_name, select) {
        return select(undefined);
      }

      // Keep the composer usable if a future host changes its session-only picker.
      class ModelMenuBoundary extends React.Component {
        state = { failed: false };
        static getDerivedStateFromError() { return { failed: true }; }
        render() { return this.state.failed ? this.props.fallback : this.props.children; }
      }

      function QuickChatModelMenu({ component: NativeModelPicker, modelText, resolveText, useMobile, useDocumentPortal }) {
        const route = currentRoute();
        const [currentProvider, currentModel] = route ?? [];
        const { catalog, catalogFailed } = chat;
        const currentEfforts = route?.join('|||') === chat.effortsRequestedKey;
        const effort = currentEfforts ? chat.effort : null;
        const efforts = currentEfforts ? chat.efforts : null;
        const groups = React.useMemo(() => {
          const providers = (catalog?.providers ?? []).map(provider => ({
            id: provider.id,
            name: provider.name || provider.id,
            models: provider.models.map(model => ({ id: model.id, name: model.name || model.id })),
          }));
          if (currentProvider && currentModel) {
            let group = providers.find(provider => provider.id === currentProvider);
            if (!group) {
              group = { id: currentProvider, name: currentProvider, models: [] };
              providers.unshift(group);
            }
            let model = group.models.find(entry => entry.id === currentModel);
            if (!model) {
              model = { id: currentModel, name: currentModel };
              group.models.unshift(model);
            }
            // An unset effort stays on the app/provider default as its settings change.
            if (efforts?.length) model.reasoning = { efforts };
          }
          return providers;
        }, [catalog, currentProvider, currentModel, efforts]);
        const directory = React.useMemo(() => {
          const snapshot = {
            groups,
            current: currentProvider && currentModel
              ? { provider: currentProvider, model: currentModel, reasoningEffort: effort ?? undefined }
              : null,
            pending: null,
            failures: [],
            status: catalog || catalogFailed ? 'ready' : 'loading',
            error: null,
          };
          return { getSnapshot: () => snapshot, subscribe: () => () => {} };
        }, [groups, currentProvider, currentModel, effort, catalog, catalogFailed]);
        const select = React.useCallback(async ({ provider, model, reasoningEffort }) => {
          const defaultModel = chat.catalog?.default;
          const followDefault = defaultModel?.provider === provider && defaultModel?.model === model;
          chat.provider = followDefault ? null : provider;
          chat.model = followDefault ? null : model;
          chat.effort = reasoningEffort ?? null;
          chat.notify();
          return { ok: true, value: undefined };
        }, []);
        return h(NativeModelPicker, {
          useProjection: useEmptyProjection,
          useMobile,
          useDocumentPortal,
          available: true,
          locked: chat.streaming,
          directory,
          t: modelText,
          resolveText,
          load: refreshFromHost,
          select,
          renderSlot: (_name, _props, options) => options?.fallback ?? null,
        });
      }

      function Session({ t, getModelMenu, modelText, resolveText, useMobile, useDocumentPortal }) {
        const [, force] = React.useReducer((x) => x + 1, 0);
        const listRef = React.useRef(null);
        const inputRef = React.useRef(null);
        const [following, follow] = React.useState(chat.following);
        const setFollowing = value => { chat.following = value; follow(value); };
        React.useLayoutEffect(() => { listRef.current.scrollTop = chat.top; }, []);
        const draft = chat.draft;
        const setDraft = value => { chat.draft = value; chat.notify(); };
        const focusInput = React.useCallback(() => inputRef.current?.focus({ preventScroll: true }), []);

        React.useEffect(() => chat.subscribe(force), []);
        React.useEffect(() => {
          const frame = requestAnimationFrame(focusInput);
          return () => cancelAnimationFrame(frame);
        }, [focusInput]);
        React.useEffect(() => {
          if (!chat.catalogRequested) { chat.catalogRequested = true; void loadCatalog(); }
          connectEvents();
        }, []);
        // Reload the thinking-mode list whenever the selected route changes
        // (an explicit pick, or the default selection once the catalog lands).
        const routeKey = currentRoute()?.join('|||') ?? '';
        React.useEffect(() => {
          loadEfforts();
          void loadTools();
        }, [routeKey]);
        React.useLayoutEffect(() => {
          const el = listRef.current;
          if (!el) return;
          const sync = () => {
            if (!el.clientHeight) return;
            if (following) el.scrollTop = el.scrollHeight;
            else if (el.scrollHeight <= el.clientHeight) setFollowing(true);
          };
          sync();
          // Streaming, expanding details and a growing composer all change the viewport.
          const observer = new ResizeObserver(sync);
          observer.observe(el);
          observer.observe(el.firstElementChild);
          return () => observer.disconnect();
        }, [following]);

        const onScroll = () => {
          const el = listRef.current;
          if (!el?.clientHeight) return;
          chat.top = el.scrollTop;
          setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
        };

        const submit = () => {
          const text = draft;
          if (!text.trim() || chat.streaming) return;
          setDraft('');
          setFollowing(true);
          focusInput();
          void sendMessage(text);
        };

        const onKeyDown = (event) => {
          if (event.key !== 'Enter' || event.shiftKey) return;
          if (event.nativeEvent && event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        };

        const rows = chat.messages.map((message, index) =>
          h(MessageRow, { key: index, message, t }));
        const nativeModelMenu = getModelMenu();
        const fallback = [h(ModelPicker, { key: 'model', t }), h(ThinkingPicker, { key: 'effort', t })];
        const picker = nativeModelMenu
          ? h(ModelMenuBoundary, { fallback }, h(QuickChatModelMenu, {
              component: nativeModelMenu, modelText, resolveText,
              useMobile: useMobile ?? (() => false),
              useDocumentPortal: useDocumentPortal ?? (() => React.Fragment),
            }))
          : fallback;

        return h(React.Fragment, null,
          h('div', { className: 'qkc-list', ref: listRef, onScroll },
            h('div', { className: 'qkc-transcript qkc-content-width' },
              rows.length === 0
                ? h('div', { className: 'qkc-empty' },
                  h('div', { className: 'qkc-empty-mark' }, h(PanelIcon, { size: 24 })),
                  h('h3', { className: 'qkc-empty-title' }, t('emptyTitle')),
                  h('p', { className: 'qkc-empty-copy' }, t('empty')))
                : rows)),
          h('footer', { className: 'qkc-footer' },
            !following && rows.length > 0 && h('div', { className: 'qkc-jump-slot qkc-content-width' },
              h('button', {
                type: 'button', className: 'qkc-jump', title: t('toBottom'), 'aria-label': t('toBottom'),
                onClick: () => setFollowing(true),
              }, ui?.IconChevronDownOutlineRegular
                ? h(ui.IconChevronDownOutlineRegular, { size: 16 }) : '↓')),
            h('div', { className: 'qkc-composer qkc-content-width' },
              h('div', { className: 'qkc-input-wrap', 'data-draft': draft },
                h('textarea', {
                  className: 'qkc-input',
                  ref: inputRef,
                  value: draft,
                  placeholder: t('placeholder'),
                  'aria-label': t('placeholder'),
                  onChange: (event) => setDraft(event.target.value),
                  onKeyDown,
                  rows: 1,
                })),
              h('div', { className: 'qkc-composer-actions' },
                h('span', { className: 'qkc-hint' }, t('hint')),
                h('div', { className: 'qkc-send-controls' },
                  h(ToolPicker, { t }),
                  h('div', { className: 'qkc-pickers' }, picker),
                  chat.streaming
                    ? h(ChatButton, {
                      className: 'qkc-stop', onClick: () => { stopStreaming(); focusInput(); },
                    }, t('stop'))
                    : h(ChatButton, {
                      className: 'qkc-send', variant: 'primary', onClick: submit, disabled: draft.trim() === '',
                    }, t('send')))))));
      }

      const session = { id: nextId++, chat, Session, Settings: ToolSettings, loadTools, refreshFromHost, stopStreaming };
      return session;
    }

    const panels = new Set();
    let nextId = 1;
    const tabs = [createSession()];
    let active = tabs[0];

    function updatePanel() {
      for (const render of panels) render();
    }

    function selectTab(tab) {
      active = tab;
      tab.unread = false;
      updatePanel();
    }

    function addTab() {
      const tab = createSession(active.chat);
      tabs.push(tab);
      selectTab(tab);
    }

    function closeTab(tab, t) {
      if (tab.chat.streaming && !globalThis.confirm(t('confirmClose'))) return;
      const index = tabs.indexOf(tab);
      if (index < 0) return;
      tab.stopStreaming();
      tabs.splice(index, 1);
      if (!tabs.length) tabs.push(createSession(tab.chat));
      selectTab(tab === active ? tabs[Math.min(index, tabs.length - 1)] : active);
    }

    function Tab({ tab, t }) {
      const [editing, edit] = React.useState(false);
      const title = tab.name || tab.chat.messages[0]?.text.slice(0, 100) || t('clear');
      const selected = tab === active;
      return h('div', { className: 'qkc-tab', 'data-active': selected },
        editing ? h('input', {
          className: 'qkc-name', defaultValue: title, autoFocus: true, maxLength: 100,
          'aria-label': t('rename'), onFocus: e => e.target.select(),
          onBlur: e => { tab.name = e.target.value.trim(); edit(false); updatePanel(); },
          onKeyDown: e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') e.target.blur();
            if (e.key === 'Escape') { e.target.value = tab.name || ''; e.target.blur(); }
          },
        }) : h('button', {
          className: 'qkc-name', title, 'aria-pressed': selected,
          onClick: () => selectTab(tab), onDoubleClick: () => edit(true),
        }, title),
        (tab.chat.streaming || tab.unread) && h('span', {
          className: tab.chat.streaming ? 'qkc-busy' : 'qkc-unread',
          title: t(tab.chat.streaming ? 'generating' : 'finished'),
        }),
        h('button', { className: 'qkc-close', title: t('closeTab'),
          'aria-label': t('closeTab') + ' ' + title, onClick: () => closeTab(tab, t) }, '×'));
    }

    function DshQuickChatPanel(props) {
      const { t } = props;
      const [, render] = React.useReducer(x => x + 1, 0);
      const strip = React.useRef(null);
      React.useLayoutEffect(() => {
        panels.add(render);
        return () => { panels.delete(render); };
      }, []);
      React.useLayoutEffect(() => {
        strip.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }, [active, tabs.length]);
      return h('section', { className: props.compact ? 'qkc-panel qkc-side' : 'qkc-panel', 'aria-label': t('title') },
        h('header', { className: 'qkc-header' },
          h('div', { className: 'qkc-header-inner qkc-content-width' },
            !props.compact && h('h2', { className: 'qkc-title' }, t('title')),
            h('div', { className: 'qkc-tabs', ref: strip },
              tabs.map(tab => h(Tab, { key: tab.id, tab, t }))),
            h('button', { className: 'qkc-add', title: t('clearHint'), 'aria-label': t('clear'), onClick: addTab },
              PlusIcon ? h(PlusIcon, { size: 16 }) : '+'))),
        h(active.Session, { ...props, key: active.id }));
    }

    function ToolSettings(props) {
      return h(active.Settings, props);
    }

    const PanelIcon = function PanelIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', {
        d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
      }));
    };

    const CSS = `
.qkc-panel {
  --qkc-inset: clamp(14px, 3vw, 28px);
  --qkc-accent-surface: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--dsw-alias-bg-layer-1, transparent));
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.qkc-panel.qkc-side { --qkc-inset: 12px; width: 100%; overflow: hidden; }
.qkc-side .qkc-header { padding-block: 7px; }
.qkc-side .qkc-tabs { border: none; padding-left: 0; }
.qkc-side .qkc-list { padding-block: 12px; }
.qkc-side .qkc-footer { padding-bottom: 10px; }
.qkc-side .qkc-hint { display: none; }
.qkc-side .qkc-send-controls { gap: 5px; }
.qkc-content-width { box-sizing: border-box; width: 100%; max-width: 840px; margin-inline: auto; }
.qkc-header {
  padding: 12px var(--qkc-inset);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.qkc-header-inner, .qkc-pickers { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.qkc-header-inner { flex-wrap: nowrap; }
.qkc-title { margin: 0; flex: none; font-size: 15px; font-weight: 600; line-height: 22px; }
.qkc-pickers { max-width: 100%; }
.qkc-tabs { display:flex; gap:4px; min-width:0; padding-left:8px; border-left:1px solid var(--dsw-alias-border-l1); overflow-x:auto; scrollbar-width:none; }
.qkc-tab { display:flex; align-items:center; flex:0 1 150px; min-width:96px; max-width:168px; border-radius:8px; padding:0 4px; }
.qkc-tab[data-active=true], .qkc-tab:hover, .qkc-add:hover, .qkc-close:hover { background:var(--qkc-accent-surface); }
.qkc-tab button, .qkc-add { background:transparent; color:inherit; border:0; cursor:pointer; padding:0; }
.qkc-tab .qkc-name { flex:1; width:100%; min-width:0; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; text-align:left; padding:5px; font-size:13px; }
.qkc-add, .qkc-close { display:grid; place-items:center; flex:none; width:28px; height:28px; border-radius:7px; }
.qkc-tab .qkc-close { width:20px; height:20px; }
@media (hover:hover) { .qkc-tab[data-active=false]:not(:hover):not(:focus-within) .qkc-close { opacity:0; } }
.qkc-unread, .qkc-busy { flex:none; margin-inline:3px; border-radius:50%; background:var(--dsw-alias-brand-primary,currentColor); width:7px; height:7px; }
.qkc-busy { background:none; border:2px solid currentColor; border-right-color:transparent; animation:qkc-spin .8s linear infinite; }
@keyframes qkc-spin { to { transform:rotate(360deg); } }
.qkc-btn {
  font: inherit;
  font-size: 13px;
  min-height: 28px;
  padding: 4px 12px;
  color: inherit;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  cursor: pointer;
}
.qkc-btn[data-variant="primary"] {
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-state-business-primary);
  border-color: transparent;
}
.qkc-btn[data-variant="outline"] { display: inline-flex; align-items: center; gap: 5px; background: transparent; }
.qkc-btn:disabled { opacity: 0.45; cursor: default; }
.qkc-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 22px var(--qkc-inset); }
.qkc-transcript { min-height: 100%; display: flex; flex-direction: column; gap: 22px; }
.qkc-row { display: flex; }
.qkc-user { justify-content: flex-end; }
.qkc-assistant { justify-content: flex-start; }
.qkc-bubble { min-width: 0; max-width: 100%; font-size: 14px; line-height: 1.65; }
.qkc-user .qkc-bubble {
  max-width: 80%;
  padding: 10px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px 14px 5px 14px;
  background: var(--qkc-accent-surface);
}
.qkc-user .qkc-text { white-space: pre-wrap; }
.qkc-byline { margin-bottom: 4px; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.qkc-text { overflow-wrap: anywhere; }
.qkc-pending { color: var(--dsw-alias-label-secondary); }
.qkc-error { margin-top: 6px; font-size: 12px; color: var(--dsw-alias-state-error-primary); white-space: pre-wrap; }
.qkc-empty { margin: auto; max-width: 380px; text-align: center; }
.qkc-empty-mark {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin: 0 auto 14px;
  border-radius: 14px;
  background: var(--qkc-accent-surface);
  color: var(--dsw-alias-label-secondary);
}
.qkc-empty-title { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.4; }
.qkc-empty-copy { margin: 8px 0 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.qkc-footer { padding: 0 var(--qkc-inset) 18px; }
.qkc-jump-slot { position: relative; height: 0; }
.qkc-jump {
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l3);
  position: absolute; right: 0; bottom: 16px; z-index: 1;
  display: flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-button-floating-fill, var(--dsw-alias-bg-layer-1));
  box-shadow: var(--dsw-elevation-panel, 0 2px 8px #0002);
}
@media (hover: hover) {
  .qkc-jump:hover { background: var(--dsw-alias-button-floating-hover, var(--qkc-accent-surface)); }
}
.qkc-composer {
  position: relative;
  padding: 10px 12px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 3px 14px color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
}
.qkc-composer:focus-within {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 72%, var(--dsw-alias-border-l2));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
}
.qkc-input-wrap { display: grid; grid-template-columns: minmax(0, 1fr); }
.qkc-input, .qkc-input-wrap::after {
  grid-area: 1 / 1;
  box-sizing: border-box;
  width: 100%;
  min-height: 36px;
  max-height: min(var(--dsh-composer-text-max-height, 336px), 50vh);
  padding: 2px;
  border: 0;
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* A trailing space keeps the final empty line measurable. */
.qkc-input-wrap::after { content: attr(data-draft) " "; visibility: hidden; overflow: hidden; }
.qkc-input {
  align-self: stretch;
  outline: none;
  resize: none;
  overflow-y: auto;
  background: transparent;
  color: inherit;
}
.qkc-input::placeholder { color: var(--dsw-alias-label-secondary); }
.qkc-composer-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-top: 6px; }
.qkc-send-controls { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px 10px; max-width: 100%; margin-inline-start: auto; }
.qkc-send, .qkc-stop { flex-shrink: 0; white-space: nowrap; }
.qkc-tools { display: flex; position: relative; }
.qkc-tools-popover {
  position: absolute;
  inset-inline-end: 0;
  bottom: calc(100% + 8px);
  z-index: 6;
  display: grid;
  gap: 6px;
  width: 350px;
  max-height: min(70vh, 560px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 6px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
}
.qkc-tools-group {
  display: inline-flex;
  align-items: stretch;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-1);
}
.qkc-tools-toggle {
  display: grid;
  place-items: center;
  inline-size: 31px;
  border-inline-end: 1px solid var(--dsw-alias-border-l2);
  border-start-start-radius: inherit;
  border-end-start-radius: inherit;
}
.qkc-tools-toggle input {
  inline-size: 14px;
  block-size: 14px;
  margin: 0;
  accent-color: var(--dsw-alias-state-business-primary);
  cursor: inherit;
}
.qkc-tools-trigger {
  display: grid;
  grid-template-columns: 1fr 8px;
  align-items: center;
  gap: 6px;
  min-block-size: 26px;
  padding: 0 9px;
  border: 0;
  border-start-end-radius: inherit;
  border-end-end-radius: inherit;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  text-align: start;
}
.qkc-tools-trigger:disabled { color: var(--dsw-alias-label-secondary); cursor: default; }
.qkc-tools-toggle:has(input:enabled), .qkc-tools-trigger:enabled { cursor: pointer; }
.qkc-tools-toggle:has(input:enabled):hover, .qkc-tools-trigger:enabled:hover { background: var(--qkc-accent-surface); }
.qkc-tools-toggle input:focus-visible, .qkc-tools-trigger:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.qkc-tools-caption { display: grid; white-space: nowrap; font-variant-numeric: tabular-nums; }
.qkc-tools-caption > span { grid-area: 1 / 1; }
.qkc-tools-caption > [aria-hidden] { visibility: hidden; }
.qkc-tools-chevron {
  justify-self: center;
  inline-size: 5px;
  block-size: 5px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: translateY(-1px) rotate(45deg);
}
.qkc-tools-trigger[aria-expanded="true"] .qkc-tools-chevron { transform: translateY(1px) rotate(225deg); }
.qkc-tools-group[data-tools-off] .qkc-tools-chevron { visibility: hidden; }
.qkc-tool-filter {
  width: 100%;
  min-height: 32px;
  box-sizing: border-box;
  padding: 4px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
}
.qkc-tools-list { max-height: min(245px, 38vh); overflow-y: auto; overscroll-behavior: contain; }
.qkc-tools-hint { margin: 4px 2px 0; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.qkc-tool-option { display: flex; align-items: start; gap: 8px; padding: 7px 6px; border-radius: 6px; }
.qkc-tool-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); }
.qkc-tool-option input { margin: 2px 0 0; accent-color: var(--dsw-alias-state-business-primary); }
.qkc-tool-option-text { display: grid; min-width: 0; gap: 2px; }
.qkc-tool-name { font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.qkc-tool-description, .qkc-tool-state, .qkc-tool-placeholder { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.qkc-tool-description { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qkc-tool-placeholder { margin: 8px 6px; }
.qkc-tool-card { padding: 5px 8px; margin-bottom: 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px; }
.qkc-tool-card:not(details) { display: flex; align-items: baseline; gap: 8px; }
.qkc-tool-card summary { cursor: pointer; }
.qkc-tool-card summary .qkc-tool-state { margin-inline-start: 8px; }
.qkc-tool-card[data-state="toolFailed"] .qkc-tool-state { color: var(--dsw-alias-state-error-primary); }
.qkc-tool-preview { max-height: 126px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
.qkc-tool-sources { margin-block: 6px 2px; padding-inline-start: 20px; font-size: 12px; overflow-wrap: anywhere; }
.qkc-tool-sources a { color: var(--dsw-alias-state-business-primary); }
.qkc-settings { max-width: 640px; margin-inline: auto; padding: 0 0 16px; }
.qkc-settings-header { margin-bottom: 16px; }
.qkc-settings-header h2 { margin: 0 0 8px; font-size: 17px; font-weight: 600; }
.qkc-settings-header p, .qkc-settings-notice, .qkc-settings-error, .qkc-settings-info p {
  margin: 4px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.qkc-settings-filter { width: min(100%, 320px); margin-bottom: 10px; }
.qkc-settings-error { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.qkc-settings-list { padding: 0; margin: 0; list-style: none; }
.qkc-settings-tool {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 10px 0;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.qkc-settings-info { min-width: 0; overflow-wrap: anywhere; }
.qkc-settings-info .qkc-tool-name { font-size: 13px; }
.qkc-settings-info .qkc-settings-tool-hint { font-size: 12px; }
.qkc-settings-actions { display: flex; align-items: center; justify-content: end; gap: 12px; padding-top: 14px; font-size: 13px; }
.qkc-settings-actions [role="alert"] { color: var(--dsw-alias-state-error-primary); }
.qkc-stop { color: var(--dsw-alias-state-error-primary); }
.qkc-hint { flex: 1 1 140px; min-width: 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.qkc-select {
  min-height: 28px;
  max-width: min(100%, 260px);
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-overflow: ellipsis;
}
.qkc-select:disabled { opacity: 0.5; }
.qkc-select:focus-visible, .qkc-btn:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.qkc-select.qkc-effort { max-width: min(100%, 180px); }
.qkc-model { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.qkc-model-loading { opacity: 0.6; }
.qkc-reasoning { margin-bottom: 6px; }
.qkc-reasoning-toggle { display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); background: none; border: none; padding: 2px 4px; cursor: pointer; }
.qkc-reasoning-toggle:hover { color: var(--dsw-alias-label-primary); }
.qkc-chevron { display: inline-block; transition: transform 120ms ease; font-size: 10px; }
.qkc-chevron.qkc-open { transform: rotate(90deg); }
.qkc-reasoning-body { margin-top: 4px; padding: 6px 10px; border-left: 2px solid var(--dsw-alias-border-l2); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 200px; overflow-y: auto; }
.qkc-answer-footer { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.qkc-answer-footer:empty { display: none; }
.qkc-answer-copy {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: calc(28px + var(--dsh-content-font-delta, 0px)); aspect-ratio: 1;
  padding: 6px; border: 0; border-radius: var(--dsw-radius-sm, 6px); cursor: pointer;
  color: var(--dsw-alias-label-tertiary, currentColor); background: transparent;
}
.qkc-answer-copy svg { width: calc(15px + var(--dsh-content-font-delta, 0px)); height: auto; }
.qkc-answer-copy:hover { background: color-mix(in srgb, currentColor 10%, transparent); color: var(--dsw-alias-label-primary); }
.qkc-stats { font-size: 11px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); display: flex; flex-wrap: wrap; column-gap: 9px; row-gap: 2px; }
.qkc-stat { white-space: nowrap; }
.qkc-stat-sep { opacity: 0.55; }
.qkc-md > :first-child { margin-top: 0; }
.qkc-md > :last-child { margin-bottom: 0; }
.qkc-md-p { margin: 6px 0; white-space: pre-wrap; }
.qkc-md-h { margin: 10px 0 6px; font-weight: 600; line-height: 1.3; }
.qkc-md-h1 { font-size: 16px; }
.qkc-md-h2 { font-size: 15px; }
.qkc-md-h3 { font-size: 14px; }
.qkc-md-h4, .qkc-md-h5, .qkc-md-h6 { font-size: 13px; }
.qkc-md-list { margin: 6px 0; padding-left: 20px; }
.qkc-md-list li { margin: 2px 0; white-space: pre-wrap; }
.qkc-md-quote { margin: 6px 0; padding: 2px 10px; border-left: 3px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.qkc-md-hr { border: none; border-top: 1px solid var(--dsw-alias-border-l1); margin: 10px 0; }
.qkc-md-math { overflow-x: auto; }
.qkc-md-math > .katex-display { width: max-content; min-width: 100%; }
.qkc-md-math-inline { display: inline-block; max-inline-size: 100%; overflow-x: auto; vertical-align: middle; }
.qkc-md-math-inline > .katex-display { margin: 0; }
.qkc-md-code-block { margin: 6px 0; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.qkc-md-code-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 12px; color: var(--dsw-alias-label-secondary); }
.qkc-md-code-copy { flex-shrink: 0; }
.qkc-md-pre { margin: 0; padding: 8px 10px; overflow-x: auto; }
.qkc-md-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; white-space: pre; }
.qkc-md-inline-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; padding: 0 4px; }
.qkc-md-table { border-collapse: collapse; margin: 6px 0; font-size: 12px; display: block; overflow-x: auto; max-width: 100%; }
.qkc-md-table th, .qkc-md-table td { border: 1px solid var(--dsw-alias-border-l1); padding: 4px 8px; text-align: left; }
.qkc-md-table th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.qkc-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.qkc-md a:hover { text-decoration: underline; }
`;

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', dictEn), 'dsh-quick-chat: dict en');
        ctx.effect(() => ctx.locale.register(NS, 'zh', dictZh), 'dsh-quick-chat: dict zh');
        const t = ctx.locale.bind(NS);
        const getModelMenu = () => ctx.slots.entries?.(MODEL_SLOT)
          .find(entry => entry.locale === 'model' || entry.options?.locale === 'model')?.component;
        ctx.effect(() => ctx.slots.subscribe?.(MODEL_SLOT, updatePanel), 'dsh-quick-chat: model menu');
        // A locale switch re-renders any open panel through the store's notify.
        ctx.effect(() => ctx.locale.subscribe(() => { updatePanel(); tabs.forEach(tab => tab.chat.notify()); }), 'dsh-quick-chat: locale sync');

        // Catch up whenever the page becomes visible again: an SSE push missed
        // while the tab slept, or a connection the browser suspended, must not
        // leave a stale picker behind.
        ctx.effect(() => {
          const onVisibility = () => {
            if (document.visibilityState === 'visible') tabs.forEach(tab => { if (tab.chat.catalogRequested) void tab.refreshFromHost(); });
          };
          document.addEventListener('visibilitychange', onVisibility);
          return () => document.removeEventListener('visibilitychange', onVisibility);
        }, 'dsh-quick-chat: refresh on visibility');

        ctx.effect(() => () => { closeEvents(); tabs.forEach(tab => tab.stopStreaming()); }, 'dsh-quick-chat: events cleanup');

        ctx.effect(() => {
          const element = document.createElement('style');
          element.setAttribute('data-dsh-quick-chat', '');
          element.textContent = CSS;
          document.head.appendChild(element);
          return () => { element.remove(); };
        }, 'dsh-quick-chat: styles');

        const panelProps = () => ({
          t, getModelMenu, modelText: ctx.locale.bind('model'),
          resolveText: text => ctx.locale.resolveText?.(text) ?? text,
        });
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS, inject: panelProps,
        }, DshQuickChatPanel)), 'dsh-quick-chat: main panel');

        // The host owns each sidebar placement. Both entrances use the same page-level tabs.
        ctx.inject(['sidebarRightTabs'], scope => {
          scope.effect(() => scope.sidebarRightTabs.register({
            id: PANEL_ID, kind: PANEL_ID, title: () => t('title'),
            guide: [{ id: 'open', order: 40, title: () => t('title'),
              description: () => t('empty'), icon: PanelIcon }],
          }), 'dsh-quick-chat: sidebar type');
          const body = 'sidebar.right.pane.tab';
          scope.effect(() => scope.slots.inject(body, () => scope.slots.register({
            name: body, key: PANEL_ID, locale: NS,
            inject: () => ({ ...panelProps(), compact: true }),
          }, DshQuickChatPanel)), 'dsh-quick-chat: sidebar body');
          const title = body + '.title';
          scope.effect(() => scope.slots.inject(title, () => scope.slots.register({
            name: title, key: PANEL_ID,
          }, ({ useTabInfo }) => h(React.Fragment, null,
            h(PanelIcon, { size: 16 }), useTabInfo().tab.title))), 'dsh-quick-chat: sidebar title');
        });

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 1,
          label: () => t('panel'),
          locale: NS,
        }, PanelIcon)), 'dsh-quick-chat: sidebar launcher');

        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: PANEL_ID,
          order: 35,
          label: () => t('title'),
          locale: NS,
          inject: () => ({
            t,
            form: ctx.configForms.get(PANEL_ID),
            reloadSettings: () => ctx.configForms.describe().load(),
          }),
        }, ToolSettings)), 'dsh-quick-chat: tool settings');
      },
    };
  },
});
