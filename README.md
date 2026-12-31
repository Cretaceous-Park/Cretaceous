<div align="center">
  <img src="static/img/icon.png" width="120" alt="Cretaceous logo">
  <h1>Cretaceous</h1>
  <p><b>A Common Lisp IDE with a live image — SBCL-ready, REPL-driven, no Emacs required.</b></p>
  <p>
    <b>Status:</b> early alpha &nbsp;·&nbsp;
    <b>Platform:</b> Windows 10/11 (prebuilt) · macOS and Linux (from source, untested) &nbsp;·&nbsp;
    <b>License:</b> GPL-3.0-or-later
  </p>
</div>

---

> ### ⚠️ Early alpha — expect bugs
>
> Cretaceous is under active development. The feature set is still moving and things break
> between commits. Portable builds are on the
> [releases page](https://github.com/Cretaceous-Park/Cretaceous/releases) — treat them as
> early alpha. Please don't use it for anything you can't afford to lose — and when it does
> break, an issue is the most useful thing you can give back.

## What it is

Cretaceous is a small desktop IDE built around a live Common Lisp image. You open a
project, start an interpreter session, and from then on you send code to that running
image and read the output back — the way Lisp is meant to be written.

It is a single window: file tree on the left, editor and REPL stacked in the middle,
environment browser on the right. No Emacs, no Slime installation, no package manager,
no config file to write before you can type your first form.

The whole thing is Python (pywebview) hosting a hand-written web front end (CodeMirror 5)
and talking to SBCL over a socket. There is no build step and no bundler.

Nothing in the code is Windows-specific apart from how the portable build is assembled:
anywhere Python and pywebview run, the source should run. Only Windows has actually been
tested so far — reports from macOS and Linux are genuinely useful, whether they work or not.

<p align="center">
  <img src="docs/screenshots/ide-main.png" width="100%"
       alt="Cretaceous with a file tree, the editor on a Lisp file, a REPL showing query output, and the environment browser">
</p>

## Why another Lisp IDE

Because there isn't one.

That reads like an exaggeration, so here is the actual state of the field — as
experienced by someone who has tried all of it:

| Option | Where it falls short |
| --- | --- |
| **Slime** | Genuinely excellent, if you already live in Emacs and are willing to learn it. Follow the official tutorial and you get one thing: a REPL window. Building a comfortable environment on top of that means understanding `company`, Emacs keybindings, load paths, and where everything lives. That's a real amount of work before you write any Lisp. |
| **Lem** | A Common Lisp editor written in Common Lisp, in the Emacs tradition — and closer to "works out of the box" than hand-configuring Emacs. But the keybindings are still Emacs's. The SDL2 build opens with no visible buttons or menu bar: you either already know the shortcuts, or you spend the first hour looking them up. |
| **Lisp in a Box** | Last touched well over a decade ago. |
| **Portacle** | A preconfigured Emacs + Slime bundle, and a good idea — but the author has said they aren't continuing it. It stops at SBCL 2.2 and isn't moving. |
| **VS Code: Alive** | The older of the two VS Code plugins — and the thing Alive's successor was meant to replace. |
| **VS Code: Olive** | The intended replacement. In practice it can wedge VS Code on the second load-and-run of a file. I used it for a while and hit this repeatedly. |
| **Mine** (from the Coalton project) | The one genuinely reliable option here, and a good editor — but it is *just* an editor with REPL interaction. No completion, indentation only partly finished, highlighting fairly limited. |

So every option has a hole in it. The question isn't which one is perfect — none is —
but which hole you can live with.

The download numbers say the same thing from a different angle. At the time of writing,
the most-installed Common Lisp extension on the VS Code marketplace is a static-analysis
plugin: highlighting plus a little closure analysis, no REPL integration at all. It has
around 83,000 installs. The extension that actually tries to be a Lisp development
environment, Alive, sits near 23,000. Its intended successor, Olive, is under 1,000.

The most capable option is not the most used one. The one people can install and start
using without a fight is.

Cretaceous is not trying to beat Emacs. If you're an experienced Lisp hacker, use
whatever you like: you already know how to bend an editor to your will, and nothing here
will teach you something you don't know. This project is aimed at the other situation —
someone who wants to write Lisp *today*, in one window, without first becoming an Emacs
user. It has shortcomings, and it's early alpha, but its shortcomings are at least not
the kind that stop a beginner from starting.

## Why "Cretaceous"

Lisp resembles a dinosaur — though not in the way people usually mean when they say that.

It isn't that Lisp is extinct. It's that Lisp is *old, strange, and still enormously
powerful*: forms and styles that look nothing like contemporary code, ideas that leaked
into nearly every language written after it, and a way of working — an image you modify
while it runs — that almost nothing else still offers.

Programming in Lisp feels like visiting a dinosaur. Not studying a fossil behind glass, but
walking around in the Cretaceous, where the thing is alive, enormous, and does not behave
the way you expect. To see it, you have to go back to that period. That's where the name
comes from.

## Features

**REPL that talks to a real image**

Multiple sessions at once, each bound to its own interpreter. Communication goes over a
TCP channel into the running image rather than through stdio, so what you evaluate and
what you see are always the same environment. Multi-line input, interrupt, clear, restart.

**Environment browser**

Walks the packages and symbols of the connected image, pulls docstrings, and lets you tick
individual packages to feed the completion engine. Completion then runs entirely against
this local cache — no round trip to the interpreter per keystroke.

**Graphical debugger**

When SBCL signals a condition, the debugger becomes a popup: the condition, the backtrace,
the available restarts as buttons. You pick a restart and execution continues. No typing
debugger commands into a REPL you can't see.

**ASDF integration**

Lists the systems discoverable in the current image and loads one with a click.

**SLIME-compatible indentation**

The formatter is a port of SLIME's indentation engine, so Lisp code indents the way
Slime-trained eyes expect. One key, whole file reformatted.

**The small things that make it usable**

Quick open (fuzzy file search in the workspace), go to line, syntax highlighting, bracket
matching, rainbow depth colouring, workspace-relative path handling, recent files,
session restore, persisted settings, and a UI available in English and Chinese.

## Quick start

**Requirements**

- Windows 10/11 is what's been tested; macOS and Linux are untested, and nothing in the
  code blocks them
- [SBCL](https://www.sbcl.org/) on your `PATH` — see below
- WebView2 Runtime — Windows only, preinstalled on current Windows
- Python 3.10+ — only when running from source

**Run it**

*Portable build — no Python needed*

Download the `win64.zip` from the
[releases page](https://github.com/Cretaceous-Park/Cretaceous/releases), unzip it anywhere,
and run `Cretaceous.exe`. Nothing gets installed: no admin rights, no registry entries, no
background service. Delete the folder and it's gone.

*From source*

Windows:

```bat
git clone git@github.com:Cretaceous-Park/Cretaceous.git
cd Cretaceous
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

macOS / Linux:

```bash
git clone git@github.com:Cretaceous-Park/Cretaceous.git
cd Cretaceous
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

On Linux, pywebview needs GTK + WebKit2GTK (or Qt) installed system-wide — `requirements.txt`
only covers the Python side. On macOS it uses the system WebKit.

**Installing SBCL**

Cretaceous does not bundle an interpreter. It drives whatever SBCL it finds on `PATH`, and
that is deliberate: the same build is meant to drive ECL or another dialect once those
backends exist, so shipping one interpreter inside the distribution would have answered
that question permanently, and wrongly.

On Windows, the official installer from
[sbcl.org](https://www.sbcl.org/platform-table.html) sets `PATH` for you — install it and
SBCL is usable with no further configuration. On macOS and Linux, `brew install sbcl` or
`apt install sbcl` is enough; what matters is that the binary ends up on `PATH`.
Verify from a fresh terminal:

```bat
sbcl --version
```

If that prints a version, Cretaceous will find it. If it doesn't, Cretaceous tells you so
on startup instead of leaving you with an empty REPL.

**Quicklisp**

Cretaceous doesn't manage Quicklisp, and doesn't need to. Install it the normal way from
[quicklisp.org](https://www.quicklisp.org/beta/) and run `(ql:add-to-init-file)` as those
instructions say. Cretaceous starts SBCL without `--no-userinit`, so your `.sbclrc` loads
as usual and `ql:quickload` works from the first session. A non-default install location is
fine as well — Cretaceous doesn't go looking for a path, it uses whatever the running image
already has loaded.

**First steps**

`Open Folder` to pick a project, `New REPL` to start an interpreter, and evaluate with
`Enter` (or `Shift+Enter` for a newline without sending).

**Debugging the front end**

```bat
set CRETACEOUS_DEBUG=1
python main.py
```

This opens the WebView2 developer tools. It is off by default.

## Documentation

- [User manual](docs/MANUAL.md) — every feature end to end, plus the backend protocol
  (written in Chinese)
- [Third-party notices](THIRD-PARTY-NOTICES.md) — what is bundled and under which license

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+N` | New file |
| `Ctrl+T` | New editor tab |
| `Ctrl+O` | Open file |
| `Ctrl+Shift+O` | Open folder |
| `Ctrl+P` | Quick open file |
| `Ctrl+G` | Go to line |
| `Ctrl+F` | Find |
| `Ctrl+H` | Replace |
| `F3` / `Shift+F3` | Find next / previous |
| `Ctrl+S` | Save |
| `Ctrl+Shift+S` | Save as |
| `Ctrl+W` | Close tab |
| `Ctrl+B` | Toggle left sidebar |
| `Ctrl+E` | Toggle right sidebar (environment) |
| `Ctrl+R` | Refresh |
| `Ctrl+Alt+L` | Format code |
| `F5` | Run file |
| `Shift+F5` | Run selection |
| `Ctrl+Shift+R` | New REPL |
| `Alt+Z` | Toggle word wrap |
| `F1` | Keyboard shortcuts |
| `Ctrl+,` | Settings |

## How it works

Three layers, deliberately separable:

```
rules/*.yaml        language rules — interpreter names, extensions, editor config
      │
      ▼
Python host         main.py + core/ — detect interpreter, spawn it, own the socket,
                    expose a pywebview API to the front end
      │
      ▼
backends/*.lisp     a single file loaded into the target image; speaks the same
                    line protocol for every language
```

The protocol is length-prefixed and Base64-encoded, one message per line, so long forms
containing newlines, comments or multiple expressions survive intact. Adding a language
means adding a rule file and a backend script — the host and the UI don't change.

The front end is plain `<script>` tags against a `window.Cretaceous.*` namespace. No
modules, no bundler: pywebview serves `static/` over a local HTTP server, so the file
layout is exactly what the browser sees.

## Status and roadmap

Working today: everything listed under Features, on Windows, with SBCL.

Next, roughly in order:

- packaging a distributable build (PyInstaller + bundled backend)
- ECL support alongside SBCL
- more Lisp dialects and, eventually, other languages — the rule/backend split is built
  for this, but only Common Lisp has been exercised so far
- stability: closing the gap between "works in my session" and "works in yours"

No dates. This is a spare-time project, and the order changes when a bug report
reorders it.

## Built with AI assistance

This project is developed with substantial help from AI, and I'd rather say so up front
than have anyone wonder.

The assistant used is **Doubao (豆包)**, ByteDance's AI assistant. It has been involved in
architecture discussions, writing and refactoring large parts of the front end and the
SBCL backend, porting the indentation engine, and building the test harnesses used to
check all of it. Design decisions, review, manual testing and acceptance are mine — every
change is run in the IDE before it lands — but a lot of the code was drafted by a model.

If that matters to you, it should: AI-assisted code deserves the same scepticism as any
other code, which is exactly why this is still alpha.

## Third-party components

- **CodeMirror 5** — MIT, bundled under `static/lib/codemirror/`.
- **SLIME** — the indentation rules (`static/js/editor/languages/commonlisp/specs.js`)
  and the formatter engine (`.../indent.js`) are derived from SLIME 2.32's
  `contrib/slime-cl-indent.el`. SLIME is GPL-2.0-or-later. See
  [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for what that means here.

## License

**GNU General Public License v3.0 or later** — full text in [LICENSE](LICENSE).

```
Cretaceous IDE
Copyright (C) 2026 Cretaceous-Park

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version.
```

GPL partly on principle — this is an editor for a language whose whole ecosystem (Emacs,
Slime, a good deal of the tooling) has lived under GPL for decades, and it would be odd to
bolt a permissive license onto the edge of that. And partly because it settles the
question: the indentation engine is ported from Slime, so the license was never really
mine to choose freely. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Contributing

Bug reports and feature requests are welcome through Issues. Since the project is alpha,
please include your OS, Python version, SBCL version, and what you were doing when it broke.

---

<sub>The logo is a *Triceratops* eating a fern, which is roughly how it feels to get a
Lisp image into a good mood.</sub>
