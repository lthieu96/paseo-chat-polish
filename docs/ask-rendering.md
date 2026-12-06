---
type: Doc
title: Ask rendering
description: How omp ask questions render in the chat, and the Chat Polish boundary with Paseo's question card
status: stable
generated:
  by: omp/01a2080d-59c0-7253-a4fa-4f1ba4dc8084
  at: 2026-11-23T12:30:00+02:00
---

# Ask rendering

omp's `ask` tool takes one HTML form (`{ html }` args since omp 18.18.3). Two separate surfaces show it:

1. **Paseo's question card** (answerable) — omp asks over extension-UI events; Paseo maps them to
   `permission_requested` cards (`kind: "question"`, `QuestionForm`) above the composer. This is
   Paseo-core, outside any plugin. Paseo 0.17.3 has no `formDialog` support, so omp falls back to
   field-by-field `select`/`input`/`editor` prompts (oh-my-pi#19650); radio-only fields lose the
   "Other (type your own)" row and render as bare generic cards.
2. **The tool-call row in the timeline** (display-only) — Paseo's native row while the call runs,
   then plugin rows. Chat Polish's `tool_call` transformer passes a **running** `ask` through
   (`return undefined`) so the native row keeps its state; once resolved it renders like any tool.

## Chat Polish's boundary

Chat Polish never renders or answers ask forms. The passthrough exists because a plugin row would
replace the native row and lose the "waiting" state ("Waiting for output…" forever). Competing
timeline transformers (e.g. beautiful-chat's unconditional one) grab the row first regardless of
order — first non-undefined transformer wins per item.
