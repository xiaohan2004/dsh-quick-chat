# dsh-quick-chat

A temporary chat panel that lives in the sidebar. One click opens a plain
chatbot window backed by the app's default model selection.

## What it does

- Chat with streaming answers; multi-turn context is kept for the whole time
  the page stays open, even while you switch to other panels.
- The input gets focus when you open the panel or send a message. You can
  draft your next message while the answer streams.
- **Model and reasoning**: use the DSH model menu below the input. Both
  follow the app defaults and can be adjusted for the current quick chat.
- **Tools**: use the picker next to the model menu to enable individual tools.
  Expand a tool card to see the result and search sources. The checkbox on the
  left of the Tools button turns all tool calls off without losing the checked
  tools; turn it back on to resume them, and reopening restores the same
  selection. Checked tools stay on for new chats and are remembered in this
  browser.
- **Live configuration sync**: changing the default model, the model list, or a
  reasoning effort in DSH updates an already-open panel immediately, with no
  page refresh.
- **Reasoning section**: thinking text auto-expands while the model thinks and
  auto-collapses once the answer starts; click the header to toggle it.
- **Markdown rendering** for answers: headings, bold, inline code, code
  blocks, lists, tables, quotes, and links.
- **Token stats** under each answer: context tokens (with the model's window
  when known), tok/s, cache-hit rate, and elapsed time.
- **New chat** clears the conversation and keeps its tools enabled.
- **Stop** cancels the model request and signals active tools to stop.

## Tool settings

The picker follows DSH's global tool registry, including registered plugin and
MCP tools. Tools start unchecked the first time; after that the picker keeps
your selection. The tools checkbox and the checked set are both remembered, so
a closed checkbox only pauses tool calls — it does not forget the selection. Web
search becomes selectable when the model has a configured
DSH search service. To allow other tools, open **Settings → Quick chat**,
select tools that can run without a session, workspace, or approval prompt, and
save. They then become selectable in the picker. A tool removed from that
allowlist, or one that needs a session, is turned off automatically.

## Conversation data

The plugin keeps chat history in the current page's memory without creating a
DSH session or writing transcripts to disk. The page clears when you reload
or close it. The only thing kept in browser storage is the checked tool names
and the tools on/off choice, so a new chat starts with the same tools and the
same on/off state. Enabled tools and external services
handle data according to their own behavior.

## How it works

The browser half keeps the conversation in memory and POSTs it to a small
SSE route that this bundle registers on the app's local web server; the Host
half forwards each request to the selected model through the `llm` service
and streams tool status, the answer, usage, and timing back. Raw tool calls
and results stay in the current turn. Later turns reuse the chat text.

## Notes and limits

- The thinking-mode list comes from each model's own effort metadata; models
  that expose no efforts show no picker.
- Very long conversations are trimmed to the most recent 60 messages per
  request; the visible transcript keeps everything until you close the page.
- The model catalog is cached in memory for 30 seconds.
- Quick chat displays text results and search sources. Raw tool results are
  passed back to the model during the current turn. Later turns use the chat text.
- The chat route is served by the app's local server and only accepts
  requests from the app's own origin.
- Tool choices are the only preference kept outside page memory: tool names and
  the Tools button's checkbox in browser storage, so a new chat or a reload
  starts with the same tools and the same on/off state.
