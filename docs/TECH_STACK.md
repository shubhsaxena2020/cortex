# Cortex Technical Requirements & Tech Stack

This document outlines the Technical Requirements Document (TRD) and the concrete Tech Stack used in the Cortex project.

## 1. Technical Requirements

### Core Goals
- **Local-First & Privacy Preserving**: User data must never leave the machine. All text processing, embedding, and storage happens entirely on `localhost`.
- **Performance**: Capable of indexing 10,000+ memories and 10,000+ files while maintaining sub-100ms search latency. The graph view must render 100k+ nodes at 60+ FPS.
- **Graceful Degradation**: Core features (saving notes, searching) must work even if AI models (Ollama) are not running or fail to load.
- **Universal Accessibility**: Memory graph must be accessible via UI (Electron), Terminal (CLI), and AI Agents (MCP Server).

### Constraints
- **Desktop Application**: Packaged as a standalone installer for Windows, macOS, and Linux (via electron-builder) with zero terminal usage required for the end-user.
- **Node ABI Compatibility**: Native dependencies (`better-sqlite3`, `sqlite-vec`) must be correctly compiled for Electron's Node ABI, distinct from the system Node ABI.
- **Off-Main-Thread Processing**: Heavy operations (graph physics simulation, parsing large files) must occur in Web Workers or background processes to prevent UI jank.

## 2. Tech Stack

### Desktop Application Layer
- **Framework**: Electron (v31) — Handles window management, native menus, and filesystem access.
- **Build Tooling**: `electron-vite` (v2) — Dev server, hot module replacement, and bundling. `vite` (v5) under the hood.
- **Packaging**: `electron-builder` (v24) — Builds installers (NSIS for Windows, DMG for macOS, AppImage for Linux).

### User Interface (Renderer)
- **Library**: React (v18)
- **State Management**: Zustand (v4) — Lightweight, handles real-time updates from IPC broadcasts.
- **Styling**: Tailwind CSS (v3) with PostCSS and Autoprefixer.
- **Icons**: Lucide React.
- **Markdown & Code**: `react-markdown` (v9) and `highlight.js` (v11) for rendering memory bodies.

### Data & Graph Visualization
- **Graph Engine**: `d3-force` (v7) — Used in a dedicated Web Worker to simulate graph physics.
- **Graph Rendering**: HTML5 Canvas (2D) with custom Quadtree implementation for culling off-screen nodes and handling Level of Detail (LOD).
- **Topology Parsing**: `graphology` and `sigma` are present in dependencies, though custom D3/Canvas is used for primary visualization.

### Storage & Search
- **Database**: `better-sqlite3` (v12) — High-performance synchronous SQLite driver for Node.js.
- **Semantic Search**: `sqlite-vec` (v0.1) — A SQLite extension providing virtual tables for fast vector similarity search.
- **Text Search**: SQLite FTS5 (Full-Text Search) — Provides exact matching and keyword fallbacks.

### AI & Embeddings
- **Local AI Provider**: Ollama
  - *Embeddings*: `all-minilm` (384 dimensions) — Used for generating vectors for semantic search.
  - *Generations*: `llama3.2:3b` — Used for memory summarization and extracting atomic learnings from chat transcripts.

### Integration Interfaces
- **Extension API**: Fastify (v5) — Exposes a local HTTP server (127.0.0.1) on an ephemeral port. Provides a secure (Bearer token) REST API for the Chrome Extension to save memories.
- **File System Watcher**: `chokidar` (v3) — Watches a user-selected vault directory for markdown files.
- **Document Parsing**: `mammoth` (v1) — Extracts text from `.docx` files in the vault.
- **AI Agent Interface**: Model Context Protocol (MCP) — Provides tools for Claude Desktop/Code over `stdio`.

### Testing
- **Framework**: Vitest (v4)
- **Environment**: `jsdom` for UI component testing. Tests cover FTS5 phrase quoting, database transformers, HTTP API (Fastify), and MCP protocol dispatch.
