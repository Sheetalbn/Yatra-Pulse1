# Skills and tools: what was acquired and how it is used

Set up on 24 Dec 2026 in the build environment (Linux workspace). Every third-party skill was cloned from its official
GitHub repository, its files listed and its scripts read before installing (no network calls, `curl | sh`, deletes or
privilege changes found). Skills were copied into `~/.claude/skills/<name>` and their `SKILL.md` read before use.

## Skills

| Required skill | Source (commit) | Installed as | Status | Used in |
|---|---|---|---|---|
| Anthropic Frontend Design | github.com/anthropics/skills `skills/frontend-design` (719bc4d) | `frontend-design-anthropic` | Installed, read | Design system, screen redesigns |
| UI/UX Pro Max | github.com/nextlevelbuilder/ui-ux-pro-max-skill `.claude/skills/ui-ux-pro-max` (813772f) | `ui-ux-pro-max` | Installed, read; its search script (local CSV data, Python stdlib only) runs offline | Palette, type scale, UX rules |
| Vercel React Best Practices | github.com/vercel-labs/agent-skills `skills/react-best-practices` (18e8440) | `react-best-practices` | Installed, read | Swipe engine, rendering, bundle work |
| Web Design Guidelines | github.com/vercel-labs/agent-skills `skills/web-design-guidelines` (18e8440) | `web-design-guidelines` | Installed, read. Its step to download the latest guideline file (`curl` from raw.githubusercontent.com) is a documented, pinned fetch | Interface and accessibility review |
| Superpowers | github.com/obra/superpowers (522986d): `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `writing-plans` | same names | Installed, read. `find-polluter.sh` (local test bisection) reviewed | Planning, TDD, debugging, verification gates |
| Supabase Postgres Best Practices | github.com/supabase/agent-skills `skills/supabase-postgres-best-practices` (c9be0e9) | `supabase-postgres-best-practices` | Installed, read (RLS, FK indexes, constraints, pagination rules) | Schema, migrations, RLS and their tests |
| Webapp Testing | github.com/anthropics/skills `skills/webapp-testing` (719bc4d) | `webapp-testing` | Installed, read | Browser QA with Playwright |
| Find Skills | github.com/vercel-labs/skills `skills/find-skills` (cf40f6e) | `find-skills` | Installed, read | Looking for further skills |

Note: these skills live in the build environment, not in the repository. Re-install them on another machine with
`npx skills add <owner>/<repo>` (skills.sh) or by copying the folders listed above.

## Tools

| Tool | Status | Notes |
|---|---|---|
| Motion for React (`motion`) | Installed, v15 | Replaces `framer-motion`: all imports now come from `motion/react`, so the app ships one animation library |
| React Bits | 8 components fetched from the official shadcn registry (`https://reactbits.dev/r/<Name>-JS-TW.json`) into `src/components/bits/` | Licence MIT + Commons Clause (use in the app is fine; do not resell the components on their own). See `docs/DESIGN_SYSTEM.md` for where each is used |
| GSAP | Installed (needed only by React Bits AnimatedContent) | Loaded only with the screens that use it |
| Supabase JS (`@supabase/supabase-js` v2) | Installed | Client uses the anon key only |
| Supabase CLI (`supabase`, npm, v2.122) | Installed | `supabase start` needs Docker; Docker's daemon is not running in this environment, so migrations and RLS are tested on a local PostgreSQL 16 with Supabase's `auth.uid()` reproduced (see `supabase/tests/`) |
| PostgreSQL 16 | Present | Migration and RLS tests |
| Playwright (Python) + Google Chrome | Present | All browser tests and screenshots |
| Vitest | Installed (dev) | Unit tests for the data layer and swipe state machine |
| rollup-plugin-visualizer | Installed (dev) | Bundle analysis |

## Blockers (reported, not worked around)

- **Context7 MCP, Playwright MCP, Supabase MCP**: MCP servers cannot be registered from inside this running session.
  Playwright is used through its Python library and Chrome instead; Supabase through its CLI and SQL; library
  documentation was read from the official sites (motion.dev, supabase.com/docs, playwright.dev).
- **Local Supabase stack** (`supabase start`): needs a running Docker daemon. Not available here.
- **A real Supabase project**: none yet (you chose "build locally first"). Sign-up, login and Realtime need a project
  URL and anon key before they can be tested end to end; everything else is tested locally.
