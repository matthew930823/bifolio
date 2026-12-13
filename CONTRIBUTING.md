# Contributing to Bifolio

Thank you for your interest in contributing to **Bifolio**! Whether you want to improve PDF layout heuristics, add a translation provider, polish UI accessibility, or report edge-case papers, all contributions are welcome.

## Development Setup

```bash
git clone https://github.com/matthew930823/bifolio.git
cd bifolio
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Engineering Standards

Before opening a Pull Request, please ensure all checks pass locally:

```bash
pnpm typecheck   # Strict TypeScript check (tsc --noEmit)
pnpm lint        # ESLint (zero errors, zero warnings)
pnpm test        # Vitest unit & regression test suite
pnpm build       # Production Next.js build verification
```

## Commit Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat(pdf): ...` — New capabilities in layout analysis or rendering
- `fix(reader): ...` — Bug fixes in reader synchronization or UI
- `test: ...` — Unit/integration test additions
- `docs: ...` — Documentation updates
- `chore: ...` — Tooling, CI, or dependency maintenance

## Reporting Layout Edge Cases

If a specific academic paper has a tricky layout (e.g., unusual 3-column template, custom math macros, or overlapping overlay), please include:
1. The arXiv ID (or template venue such as IEEE/ACM/LNCS)
2. The page number
3. A brief screenshot showing the issue
