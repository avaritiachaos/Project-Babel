# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Initial project setup
- Core package with models, ports, orchestrator, context, registry
- Storage-sqlite package with SQLite implementations
- Tool-layer package with tool interfaces and implementations
- Server package with Hono + tRPC
- UI package with React + Vite + TailwindCSS
- Writing pack with roles, workflows, and manifest
- Documentation (architecture whitepaper, v0.2 revision patches, milestones)

### Changed
- None

### Deprecated
- None

### Removed
- None

### Fixed
- None

### Security
- None

## [0.1.0] - 2026-04-30

### Added
- Initial architecture design
- Part I: Iron Laws, Directory Tree, Core Domain Models, Pack Plugin Contract, Context Assembly Engine
- Part II: Orchestration State Machine, Storage & Persistence, Writing Pack Reference, MVP Milestones, Verification Tests, Tech Stack