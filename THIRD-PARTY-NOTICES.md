# Third-party notices

## CodeMirror 5

MIT License, Copyright (C) by Marijn Haverbeke and others.
Bundled unmodified in `static/lib/codemirror/`. Full text: `static/lib/codemirror/LICENSE`.

Files used:

```
static/lib/codemirror/codemirror.js
static/lib/codemirror/codemirror.css
static/lib/codemirror/mode/commonlisp/commonlisp.js
static/lib/codemirror/addon/edit/matchbrackets.js
static/lib/codemirror/addon/hint/show-hint.js
static/lib/codemirror/addon/hint/show-hint.css
static/lib/codemirror/addon/dialog/dialog.js
static/lib/codemirror/addon/dialog/dialog.css
static/lib/codemirror/addon/search/search.js
static/lib/codemirror/addon/search/searchcursor.js
```

## SLIME

Copyright the SLIME contributors. Licensed GPL-2.0-or-later.
Upstream: <https://github.com/slime/slime>

Two files in this project are derived from SLIME 2.32's `contrib/slime-cl-indent.el`:

| File | What it is |
| --- | --- |
| `static/js/editor/languages/commonlisp/specs.js` | The standard indentation spec table, transcribed from `common-lisp-init-standard-indentation` (lines 1726–1813). This file is data — a list of symbols and their indentation numbers — not expression. |
| `static/js/editor/languages/commonlisp/indent.js` | The indentation engine, ported function by function from elisp to JavaScript. |

### What this means

`indent.js` is a translation of GPL-licensed code, and a translation is a derivative work.

That is one of the two reasons the project as a whole is published under
**GPL-3.0-or-later**: the project's license is compatible with the license of the code it
borrows from, so there is no boundary left to argue about. (SLIME is GPL-2.0-or-later, and
that "or later" is precisely what makes adopting GPLv3 for the combined work legitimate.)

Practical consequences:

- **Using Cretaceous** — free, like any GPL program, for any purpose, including commercial use.
- **Redistributing it, or publishing a modified version** — keep the license, keep the
  source available, and mark what you changed. Standard GPL terms.
- **Reusing code from this project elsewhere** — the whole codebase is GPL-3.0-or-later, so
  the same terms travel with it.

The provenance of the two files above is recorded in their headers, which is also what GPL
asks for: keep the copyright notices intact.

### Not derived from SLIME

Everything else is original work: the socket protocol, the language backend in `backends/`,
the debugger integration, the environment browser, the workspace model, and the entire UI.
SLIME served as a reference for *what* a Lisp IDE should provide. No SLIME source is
distributed with this repository — it is listed in `.gitignore` and only used locally as a
reference during development.

## Fonts

No font files are bundled. The UI uses the system monospace stack
(`Consolas`, `Monaco`, `Courier New`, then the platform default), so text rendering is
whatever the operating system provides.

## Logo

The Cretaceous logo (`static/img/`) was generated for this project and is covered by the
same GPL-3.0-or-later license as the rest of the repository.
