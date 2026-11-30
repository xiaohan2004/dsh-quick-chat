/**
 * @local/dsh-quick-chat — browser half.
 *
 * Registers a global main panel (`main` keyed slot, id `dsh-quick-chat`) with a
 * matching sidebar launcher (`sidebar.panellist`). The conversation lives in
 * a module-scoped in-memory store only: it survives switching panels, dies
 * with the page, and is never persisted anywhere. Each turn POSTs the current
 * history to the Host half's SSE route and streams the answer, including a
 * lightweight Markdown rendering, a collapsible reasoning section, a model
 * picker, and per-turn token statistics.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-quick-chat',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'dshQuickChat';
    const PANEL_ID = 'dsh-quick-chat';
    const CHAT_URL = '/dsh-quick-chat-api/chat';
    const CATALOG_URL = '/dsh-quick-chat-api/catalog';
    const MAX_REQUEST_MESSAGES = 60;

    const dictEn = {
      panel: 'Quick chat',
      title: 'Quick chat',
      placeholder: 'Ask anything… (Enter to send, Shift+Enter for a new line)',
      send: 'Send',
      stop: 'Stop',
      clear: 'New chat',
      empty: 'A temporary chat with no session, no files, and no history on disk. Close or refresh this page and everything is gone.',
      hint: 'In-memory only: nothing is saved. Switching panels keeps the conversation; closing or refreshing the page clears it.',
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
    };
    const dictZh = {
      panel: '临时对话',
      title: '临时对话',
      placeholder: '随便问点什么…（Enter 发送，Shift+Enter 换行）',
      send: '发送',
      stop: '停止',
      clear: '新对话',
      empty: '一个不留痕的临时聊天窗口：不建会话、不写文件、不存历史。关闭或刷新页面，内容即消失。',
      hint: '对话只保存在本页内存中，不会写入任何记录；切换面板会保留，关闭或刷新页面即清空。',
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
    };

    /** Module-scoped ephemeral store: survives panel unmount, dies with the page. */
    const chat = {
      messages: [],
      streaming: false,
      controller: null,
      listeners: new Set(),
      catalog: null,
      catalogRequested: false,
      catalogFailed: false,
      /** Explicit model pick; null/null follows the app default. */
      provider: null,
      model: null,
      subscribe(listener) {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
      },
      notify() {
        for (const listener of this.listeners) listener();
      },
      clear() {
        if (this.controller) { this.controller.abort(); this.controller = null; }
        this.messages = [];
        this.streaming = false;
        this.notify();
      },
    };

    function historyForRequest() {
      return chat.messages
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text && !m.error)
        .slice(-MAX_REQUEST_MESSAGES)
        .map((m) => ({ role: m.role, text: m.text }));
    }

    async function loadCatalog() {
      try {
        const res = await fetch(CATALOG_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        chat.catalog = await res.json();
        chat.catalogFailed = false;
      } catch {
        chat.catalogFailed = true;
      }
      chat.notify();
    }

    function stopStreaming() {
      if (chat.controller) chat.controller.abort();
    }

    async function sendMessage(text) {
      const content = text.trim();
      if (!content || chat.streaming) return;
      chat.messages.push({ role: 'user', text: content });
      const turn = { role: 'assistant', text: '', reasoning: '', error: null, running: true, reasoningManual: undefined };
      chat.messages.push(turn);
      chat.streaming = true;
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
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let split;
          while ((split = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            for (const line of frame.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              let event;
              try { event = JSON.parse(line.slice(6)); } catch { continue; }
              if (event.type === 'meta') {
                patch((m) => { m.meta = { provider: event.provider, model: event.model, contextWindow: event.contextWindow }; });
              } else if (event.type === 'delta') {
                patch((m) => { m.text += event.text; });
              } else if (event.type === 'reasoning') {
                patch((m) => { m.reasoning += event.text; });
              } else if (event.type === 'usage') {
                patch((m) => { m.usage = event.usage; });
              } else if (event.type === 'error') {
                patch((m) => { m.error = event.message; });
              } else if (event.type === 'done') {
                patch((m) => { m.elapsedMs = event.elapsedMs; });
              }
            }
          }
        }
      } catch (error) {
        if (!(error && (error.name === 'AbortError' || String(error).includes('abort')))) {
          patch((m) => { m.error = error instanceof Error ? error.message : String(error); });
        }
      } finally {
        patch((m) => { m.running = false; });
        chat.streaming = false;
        if (chat.controller === controller) chat.controller = null;
        chat.notify();
      }
    }

    // ---------- lightweight Markdown renderer (safe: no HTML anywhere) ----------

    const INLINE_RE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\n]+\*)|(~~[^~\n]+~~)|(\[[^\]\n]*\]\([^)\s]+\))|(https?:\/\/[^\s<>()"']+)/g;

    function renderInline(text) {
      const children = [];
      let last = 0;
      // matchAll runs on a per-call copy of the regex: nested renderInline
      // calls (bold/italic contents) can never disturb this scan, which a
      // shared exec() loop would — and did, looping forever.
      for (const match of text.matchAll(INLINE_RE)) {
        const token = match[0];
        if (match.index > last) children.push(text.slice(last, match.index));
        if (match[1]) {
          children.push(h('code', { key: children.length, className: 'qkc-md-inline-code' }, token.slice(1, -1)));
        } else if (match[2] || match[3]) {
          children.push(h('strong', { key: children.length }, renderInline(token.slice(2, -2))));
        } else if (match[4]) {
          children.push(h('em', { key: children.length }, renderInline(token.slice(1, -1))));
        } else if (match[5]) {
          children.push(h('del', { key: children.length }, renderInline(token.slice(2, -2))));
        } else if (match[6]) {
          const split = token.indexOf('](');
          const label = token.slice(1, split);
          const href = token.slice(split + 2, -1);
          children.push(h('a', { key: children.length, href, target: '_blank', rel: 'noreferrer' }, label || href));
        } else {
          children.push(h('a', { key: children.length, href: token, target: '_blank', rel: 'noreferrer' }, token));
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
        if (/^\s*```/.test(line)) {
          const lang = line.trim().replace(/^```/, '').trim();
          const code = [];
          i++;
          while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
          i++; // skip the closing fence (or run past the end)
          blocks.push({ type: 'code', lang, code: code.join('\n') });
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
        } else {
          const paragraph = [line];
          i++;
          while (i < lines.length && lines[i].trim() !== ''
            && !/^\s*(```|#{1,6}\s|>|(-{3,}|\*{3,}|_{3,})\s*$|\|.*\|\s*$|([-*+]|\d+[.)])\s+)/.test(lines[i])) {
            paragraph.push(lines[i]);
            i++;
          }
          blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
        }
      }
      return blocks;
    }

    function renderMarkdown(text) {
      return h('div', { className: 'qkc-md' }, mdBlocks(text).map((block, index) => {
        switch (block.type) {
          case 'code':
            return h('pre', { key: index, className: 'qkc-md-pre' },
              h('code', { className: 'qkc-md-code' }, block.code));
          case 'heading': {
            const tag = `h${Math.min(block.level + 1, 5)}`; // h2..h5 inside a message
            return h(tag, { key: index, className: `qkc-md-h qkc-md-h${block.level}` }, renderInline(block.text));
          }
          case 'hr':
            return h('hr', { key: index, className: 'qkc-md-hr' });
          case 'quote':
            return h('blockquote', { key: index, className: 'qkc-md-quote' }, renderMarkdown(block.text));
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

    function renderMarkdownSafe(text) {
      try {
        return renderMarkdown(text);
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
        // "Context" is the true request prompt size: all input tokens,
        // cached ones included. It grows monotonically as the conversation
        // gains turns (output/reasoning tokens never re-enter history, so
        // counting them here made the number swing back down).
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
        if (usage.outputTokens > 0 && message.elapsedMs > 0) {
          parts.push(`${(usage.outputTokens / message.elapsedMs * 1000).toFixed(1)} tok/s`);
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
        children.push(h(ReasoningSection, { key: 'reasoning', message, t }));
        children.push(h('div', { key: 'text', className: 'qkc-text' },
          message.text ? renderMarkdownSafe(message.text)
            : (message.running && !message.reasoning ? h('span', { className: 'qkc-pending' }, t('thinking')) : null)));
        if (message.error) {
          children.push(h('div', { key: 'error', className: 'qkc-error' }, `${t('errorPrefix')}: ${message.error}`));
        }
        children.push(h(StatsRow, { key: 'stats', message, t }));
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

    function DshQuickChatPanel({ t }) {
      const [, force] = React.useReducer((x) => x + 1, 0);
      const listRef = React.useRef(null);
      const pinnedRef = React.useRef(true);
      const [draft, setDraft] = React.useState('');

      React.useEffect(() => chat.subscribe(force), []);
      React.useEffect(() => {
        if (!chat.catalogRequested) { chat.catalogRequested = true; void loadCatalog(); }
      }, []);
      React.useEffect(() => {
        if (pinnedRef.current && listRef.current) {
          listRef.current.scrollTop = listRef.current.scrollHeight;
        }
      });

      const onScroll = () => {
        const el = listRef.current;
        if (!el) return;
        pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
      };

      const submit = () => {
        const text = draft;
        if (!text.trim() || chat.streaming) return;
        setDraft('');
        pinnedRef.current = true;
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

      return h('div', { className: 'qkc-panel' },
        h('div', { className: 'qkc-header' },
          h('span', { className: 'qkc-title' }, t('title')),
          h(ModelPicker, { t }),
          h('span', { className: 'qkc-spacer' }),
          h('button', {
            type: 'button', className: 'qkc-btn', onClick: () => chat.clear(),
            disabled: chat.messages.length === 0,
          }, t('clear'))),
        h('div', { className: 'qkc-list', ref: listRef, onScroll },
          rows.length === 0
            ? h('div', { className: 'qkc-empty' }, t('empty'))
            : rows),
        h('div', { className: 'qkc-composer' },
          h('textarea', {
            className: 'qkc-input',
            value: draft,
            placeholder: t('placeholder'),
            onChange: (event) => setDraft(event.target.value),
            onKeyDown,
            disabled: chat.streaming,
            rows: 2,
          }),
          chat.streaming
            ? h('button', { type: 'button', className: 'qkc-btn qkc-stop', onClick: stopStreaming }, t('stop'))
            : h('button', {
              type: 'button', className: 'qkc-btn qkc-send', onClick: submit,
              disabled: draft.trim() === '',
            }, t('send'))),
        h('div', { className: 'qkc-hint' }, t('hint')));
    }

    const PanelIcon = function PanelIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size,
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true,
      }, h('path', {
        d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
      }));
    };

    const CSS = `
.qkc-panel { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.qkc-header { display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.qkc-title { font-weight: 600; font-size: 13px; }
.qkc-spacer { flex: 1; }
.qkc-btn { font: inherit; font-size: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; padding: 3px 10px; cursor: pointer; }
.qkc-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); }
.qkc-btn:disabled { opacity: 0.45; cursor: default; }
.qkc-list { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.qkc-row { display: flex; }
.qkc-user { justify-content: flex-end; }
.qkc-assistant { justify-content: flex-start; }
.qkc-bubble { max-width: min(82%, 780px); border-radius: 10px; padding: 8px 12px; font-size: 13px; line-height: 1.55; }
.qkc-user .qkc-bubble { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.qkc-assistant .qkc-bubble { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.qkc-text { overflow-wrap: anywhere; }
.qkc-pending { color: var(--dsw-alias-label-secondary); font-style: italic; }
.qkc-error { margin-top: 6px; font-size: 12px; color: var(--dsw-alias-state-error-primary); white-space: pre-wrap; }
.qkc-empty { margin: auto; max-width: 420px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.qkc-composer { display: flex; align-items: flex-end; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.qkc-input { flex: 1; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px 10px; resize: none; max-height: 140px; }
.qkc-input:focus { outline: none; border-color: var(--dsw-alias-border-l2); }
.qkc-input:disabled { opacity: 0.6; }
.qkc-send, .qkc-stop { white-space: nowrap; padding: 8px 14px; }
.qkc-stop { color: var(--dsw-alias-state-error-primary); }
.qkc-hint { padding: 0 16px 8px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.qkc-select { font: inherit; font-size: 11px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 2px 8px; max-width: 260px; }
.qkc-select:disabled { opacity: 0.5; }
.qkc-select:focus { outline: none; border-color: var(--dsw-alias-border-l2); }
.qkc-model { font-size: 11px; color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 1px 8px; }
.qkc-model-loading { opacity: 0.6; }
.qkc-reasoning { margin-bottom: 6px; }
.qkc-reasoning-toggle { display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); background: none; border: none; padding: 2px 4px; cursor: pointer; }
.qkc-reasoning-toggle:hover { color: var(--dsw-alias-label-primary); }
.qkc-chevron { display: inline-block; transition: transform 120ms ease; font-size: 10px; }
.qkc-chevron.qkc-open { transform: rotate(90deg); }
.qkc-reasoning-body { margin-top: 4px; padding: 6px 10px; border-left: 2px solid var(--dsw-alias-border-l2); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 200px; overflow-y: auto; }
.qkc-stats { margin-top: 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); display: flex; flex-wrap: wrap; column-gap: 14px; row-gap: 2px; }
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
.qkc-md-pre { margin: 6px 0; padding: 8px 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow-x: auto; }
.qkc-md-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; white-space: pre; }
.qkc-md-inline-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; padding: 0 4px; }
.qkc-md-table { border-collapse: collapse; margin: 6px 0; font-size: 12px; display: block; overflow-x: auto; max-width: 100%; }
.qkc-md-table th, .qkc-md-table td { border: 1px solid var(--dsw-alias-border-l1); padding: 4px 8px; text-align: left; }
.qkc-md-table th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.qkc-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.qkc-md a:hover { text-decoration: underline; }
`;

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', dictEn), 'dsh-quick-chat: dict en');
        ctx.effect(() => ctx.locale.register(NS, 'zh', dictZh), 'dsh-quick-chat: dict zh');
        const t = ctx.locale.bind(NS);
        // A locale switch re-renders any open panel through the store's notify.
        ctx.effect(() => ctx.locale.subscribe(() => { chat.notify(); }), 'dsh-quick-chat: locale sync');

        ctx.effect(() => {
          const element = document.createElement('style');
          element.setAttribute('data-dsh-quick-chat', '');
          element.textContent = CSS;
          document.head.appendChild(element);
          return () => { element.remove(); };
        }, 'dsh-quick-chat: styles');

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ t }),
        }, DshQuickChatPanel)), 'dsh-quick-chat: main panel');

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 1,
          label: () => t('panel'),
          locale: NS,
        }, PanelIcon)), 'dsh-quick-chat: sidebar launcher');
      },
    };
  },
});
