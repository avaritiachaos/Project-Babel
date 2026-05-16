# Project Babel

Role-Oriented Agent Workspace Kernel

## Overview

Project Babel is a role-oriented agent workspace kernel that enables multi-step, multi-role workflows with LLM orchestration. It provides a framework for creating domain-specific writing packs, managing context assembly, and orchestrating complex writing workflows.

## Architecture

The project follows a clean architecture pattern with strict dependency directions:

```
┌─────────────────────────────────────────────────┐
│              Domain Pack Layer                   │
│  (Writing Pack · Translation Pack · Code Pack …) │
├─────────────────────────────────────────────────┤
│              Tool Layer                          │
│  (LLM Adapter · File Parser · MCP Bridge · …)   │
├─────────────────────────────────────────────────┤
│         Agent Workspace Core                     │
│  (Orchestrator · Context Engine · Storage · …)   │
└─────────────────────────────────────────────────┘
```

## Packages

### Core Packages

- **@project-babel/core** - Pure core with models, FSM, context policy, registry contract
- **@project-babel/storage-sqlite** - SQLite storage implementations
- **@project-babel/tool-layer** - Tool interfaces and implementations
- **@project-babel/server** - Hono + tRPC server
- **@project-babel/ui** - React + Vite + TailwindCSS UI

### Domain Packs

- **@project-babel/pack-writing** - Writing pack for literary continuation workflows

## Getting Started

### Prerequisites

- Node.js 22 LTS
- pnpm (recommended) or npm

### Installation

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test
```

### Development

```bash
# Start development servers
pnpm dev

# Run specific package dev server
pnpm --filter @project-babel/ui dev
pnpm --filter @project-babel/server dev
```

## Project Structure

```
Project-Babel/
├── docs/                          # Documentation
│   ├── architecture-part1.md      # Architecture whitepaper part 1
│   ├── architecture-part2.md      # Architecture whitepaper part 2
│   ├── v0.2-revision-patch.md     # v0.2 revision patches
│   └── milestones.md              # MVP milestones
├── packages/                      # Core packages
│   ├── core/                      # Pure core (models, FSM, context)
│   ├── storage-sqlite/            # SQLite storage implementations
│   ├── tool-layer/                # Tool interfaces and implementations
│   ├── server/                    # Hono + tRPC server
│   └── ui/                        # React + Vite + TailwindCSS UI
├── packs/                         # Domain packs
│   └── writing/                   # Writing pack
├── package.json                   # Root package.json
├── pnpm-workspace.yaml            # pnpm workspace configuration
├── turbo.json                     # Turborepo configuration
└── tsconfig.base.json             # Base TypeScript configuration
```

## Key Features

1. **Role-Oriented Architecture** - Define roles with specific capabilities and context strategies
2. **Workflow Orchestration** - Multi-step workflows with human gates, rework loops, and branching
3. **Context Assembly** - Intelligent context management with budget fitting and priority tiers
4. **Immutable Audit Trail** - Complete RunLog for every action in a workflow
5. **Pack System** - Domain-specific packs that provide roles, artifact types, and workflows
6. **FTS5 Full-Text Search** - Efficient full-text search across source chunks
7. **Version Control** - Artifact versioning with rollback capabilities
8. **Branch Management** - Parallel exploration of alternatives

## Milestones

### M1a - Pure Kernel (Week 1)
- Core models and types
- FSM engine (run-machine, step-machine)
- Context assembler
- Registry validator
- Storage-sqlite implementations
- Mock LLM adapter
- CLI test runner

### M1b - Minimal Web UI (Week 2)
- Server with tRPC
- React UI scaffold
- Project management
- Run launcher
- Step timeline view
- Confirm/Reject gate UI
- RunLog inspector

### M2 - Context Engine & Tools (Week 3-4)
- Context assembler with all 3 strategies
- Budget fitter
- Handoff generator
- File parser tools
- LLM adapter (OpenAI + Anthropic)
- Rewind + branch logic
- UI: Run detail view

### M3 - Writing Pack & Full Flow (Week 5-6)
- Writing Pack manifest
- Role prompts
- Source management UI
- Artifact viewer
- Confirmation UX
- Full continuation flow

### M4 - Hardening & Polish (Week 7-8)
- Error recovery
- Context cleanup
- Verification tests
- Performance optimization
- Documentation
- MCP bridge

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.