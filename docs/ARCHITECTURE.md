# Cortex Architecture

This document provides a high-level overview of the Cortex application architecture. Cortex is designed as a local-first, privacy-preserving AI memory layer.

## System Overview

Cortex is composed of three primary surfaces that all interact with a central, local SQLite database:

1. **Electron Desktop App:** The primary UI for viewing the graph, editing memories, reading digests, and managing settings.
2. **Chrome Extension:** The capture mechanism that extracts conversations from Claude, ChatGPT, and Gemini and sends them to the local app.
3. **CLI & MCP Server:** Headless interfaces for terminal users (`cortex`) and AI agents (Model Context Protocol).

```text
┌─────────────────────────────────────────────────────────────────┐
│  Chrome Extension (Manifest V3)                                 │
│  - Captures AI conversations (Claude, ChatGPT, Gemini)          │
│  - Sends data via HTTP to the Fastify local server              │
└───────────────────────┬─────────────────────────────────────────┘
                        │ HTTP POST (127.0.0.1:<port>)
                        ▼
┌─────────────────────────────────────────────────────────────────┐
│  Electron Main Process (Node.js)                                │
│  - Local HTTP API (Fastify) for extension communication         │
│  - Background task scheduling (Digest, Summaries)               │
│  - Ollama client (Embeddings & Generations)                     │
│  - Vault File Watcher (Chokidar)                                │
└───────┬───────────────────────────────┬─────────────────────────┘
        │ IPC (contextBridge)           │ better-sqlite3
        ▼                               ▼
┌───────────────┐               ┌─────────────────────────────────┐
│ React UI      │               │ Local SQLite Database           │
│ (Renderer)    │               │ - Full-Text Search (FTS5)       │
│ - D3 Graph    │               │ - Vector Search (sqlite-vec)    │
│ - Editor      │               │ - Core memory & relationships   │
└───────────────┘               └────────────────┬────────────────┘
                                                 │ Direct Access
┌────────────────────────────────────────────────┴────────────────┐
│  CLI (`cortex`) & MCP Server (`mcp/server.mjs`)                 │
└─────────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Database & Storage
- **better-sqlite3**: The central source of truth. Runs synchronously in the Node main process or CLI.
- **sqlite-vec**: A SQLite extension used for fast, local vector similarity search.
- **Data Model**: Memories are stored with `source` attribution (e.g., 'manual', 'claude', 'derived'). Memories have standard metadata, tags, and semantic vectors.
- **FTS5**: Provides lightning-fast keyword search as a fallback when Ollama is unavailable.

### 2. Electron Application
- **Main Process (`src/main`)**: Handles all heavy lifting—DB queries, Ollama HTTP calls, running the Fastify API server, and listening to the filesystem (vault).
- **Preload (`src/preload`)**: A strict `contextBridge` exposing a minimal, typed IPC surface (`window.electron.*`) to the renderer.
- **Renderer (`src/renderer`)**: A React 18 SPA built with Vite. It has no direct access to the Node environment or database.
  - **Graph Simulation**: D3 force simulation is offloaded to a Web Worker (`workers/force-simulation.worker.ts`) to prevent blocking the UI thread. The layout is rendered on an HTML5 `<canvas>` using quadtree culling for performance (handles 100k+ nodes).

### 3. Chrome Extension
- Built as a Manifest V3 extension.
- Runs a service worker that probes localhost ports to find the Cortex Fastify server.
- Uses a temporary Bearer token for pairing.
- Injects context menus into the browser and listens to AI chat URLs to capture rich text and canonical URLs, deduping captures.

### 4. AI & Embeddings (Ollama)
- Fully local. Cortex requires Ollama for semantic search and summarization.
- **Embeddings**: Uses `all-minilm` (384-dimensional). When a memory is saved, it is asynchronously embedded and stored in the `sqlite-vec` virtual table.
- **Extraction & Summarization**: Uses `llama3.2:3b`. Generates one-line summaries for the UI and extracts "atomic learnings" (decisions, conclusions) from long chat captures.

## Data Flow (Memory Capture)

1. User clicks "Save to Cortex" in the browser extension.
2. Extension sends a `POST /api/memories` request with a Bearer token to the Fastify server running in the Electron main process.
3. Fastify route writes the text to the SQLite `memories` table synchronously.
4. Fastify responds `201 Created` back to the extension.
5. In the background, `embedAndStore()` fires:
   - Fetches an embedding from the local Ollama instance (`all-minilm`).
   - Writes the vector to `sqlite-vec`.
6. Main process broadcasts a `memories:changed` IPC event.
7. React UI (if open) updates its Zustand store and re-renders the sidebar and graph.

## Error Handling & Degradation

- **Graceful Degradation**: If Ollama is not installed or running, Cortex will skip generating embeddings and summaries. Search will automatically and silently fall back to FTS5 keyword matching.
- **sqlite-vec Failure**: If the native `sqlite-vec` module fails to load on a specific OS, vector paths are bypassed entirely.
