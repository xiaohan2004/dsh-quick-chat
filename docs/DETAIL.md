# dsh-quick-chat

A temporary chat panel that lives in the sidebar. One click opens a plain
chatbot window backed by the app's default model selection.

## What it does

- Chat with streaming answers; multi-turn context is kept for the whole time
  the page stays open, even while you switch to other panels.
- The input gets focus when you open the panel or send a message. You can
  draft your next message while the answer streams.
- **Model picker** in the panel header: pick any model the app's providers
  offer, or follow the app default. The choice lives in memory with the chat.
- **Thinking-mode picker** next to the model picker: choose a reasoning effort
  (for example off / low / high / max, depending on the model). "Default"
  follows the app's configured effort or the model's own default.
- **Live configuration sync**: changing the default model, the model list, or a
  reasoning effort in DSH updates an already-open panel immediately, with no
  page refresh.
- **Reasoning section**: thinking text auto-expands while the model thinks and
  auto-collapses once the answer starts; click the header to toggle it.
- **Markdown rendering** for answers: headings, bold, inline code, code
  blocks, lists, tables, quotes, and links.
- **Token stats** under each answer: context tokens (with the model's window
  when known), tok/s, cache-hit rate, and elapsed time.
- **New chat** resets the conversation instantly.
- **Stop** cancels an in-flight answer; the upstream model call is aborted too.

## What it deliberately does not do

- No Session is created and nothing appears in the sidebar session list.
- No conversation log, file, cache, or database entry is written anywhere.
  The history lives in the page's memory and dies when you close or refresh
  the page (or quit the app).
- No tools, no workspace access: the model receives only your chat text.

## How it works

The browser half keeps the conversation in memory and POSTs it to a small
SSE route that this bundle registers on the app's local web server; the Host
half forwards each request to the selected model through the `llm` service
and streams the answer, usage facts, and timing back. The Host half is
stateless.

## Notes and limits

- The thinking-mode list comes from each model's own effort metadata; models
  that expose no efforts show no picker.
- Very long conversations are trimmed to the most recent 60 messages per
  request; the visible transcript keeps everything until you close the page.
- The model catalog is cached in memory for 30 seconds.
- The chat route is served by the app's local server and only accepts
  requests from the app's own origin.
