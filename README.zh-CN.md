<div align="center">
  <img src="static/img/icon.png" width="120" alt="Cretaceous logo">
  <h1>Cretaceous</h1>
  <p><b>面向 Common Lisp 的 IDE——围绕活的 Lisp 镜像构建：已接入 SBCL、REPL 驱动、不需要 Emacs。</b></p>
  <p>
    <b>状态：</b>早期 alpha &nbsp;·&nbsp;
    <b>平台：</b>Windows 10/11（便携版）· macOS 与 Linux（从源码运行，尚未测试）&nbsp;·&nbsp;
    <b>许可：</b>GPL-3.0-or-later
  </p>
</div>

> **English README: [README.md](README.md)**

---

> ### ⚠️ 早期 alpha，请预期有 bug
>
> 项目正在密集开发中，功能还在变，两次提交之间就可能坏掉。便携版已经放到
> [releases 页面](https://github.com/Cretaceous-Park/Cretaceous/releases)，请按早期 alpha
> 对待。不要用它做承担不起损失的事情——真出问题时，一个 Issue 是你最有用的反馈。

## 这是什么

Cretaceous 是一个围绕「活着的 Lisp 镜像」构建的小型桌面 IDE。打开一个项目、启动一个
解释器会话，之后你写的代码都发送到这个正在运行的镜像里执行，输出原样回来——这才是
Lisp 本来的写法。

整个界面就是一个窗口：左边文件树，中间上下分栏放编辑器与 REPL，右边环境浏览器。
不需要 Emacs，不需要装 Slime，不需要包管理器，也不需要先写配置文件才能敲下第一个表达式。

实现上是 Python（pywebview）托管一套手写前端（CodeMirror 5），通过 socket 与 SBCL 通信。
没有构建步骤，没有打包器。

除了便携版怎么组装，代码本身没有 Windows 专属的东西：Python 和 pywebview 能跑的地方，源码
就应该能跑。目前只在 Windows 上实际测过——macOS 与 Linux 上的反馈很有价值，跑通或跑不通都有用。

<p align="center">
  <img src="docs/screenshots/ide-main.png" width="100%"
       alt="Cretaceous：左边文件树、中间编辑器、下方 REPL 正在输出查询结果、右侧环境浏览器">
</p>

## 为什么还要再做一个 Lisp IDE

**因为根本就没有 Lisp 的 IDE。**

这话听着像夸张，下面是实际状况——一个把这些都试过一遍的人的记录：

| 选项 | 差在哪 |
| --- | --- |
| **Slime** | 真的很好，前提是你已经住在 Emacs 里、并且愿意学它。照官网教程走一遍，你得到的东西只有一样：一个能打开的 REPL。想配出好用的开发环境，就得去了解 `company`、了解 Emacs 的键位和加载路径、了解东西都放在哪。这些工作量不算小，而且全都花在你写出第一行 Lisp 之前。 |
| **Lem** | 用 Common Lisp 写的 Common Lisp 编辑器，走 Emacs 那一路——比起自己手配 Emacs 确实「更开箱即用」。但键位仍然是 Emacs 那一套：SDL2 版打开后窗口上没有任何按钮或菜单栏，你要么本来就会那些快捷键，要么先花一小时去查。 |
| **Lisp in a Box** | 十多年前就没再动过了。 |
| **Portacle** | 预配置好的 Emacs + Slime 打包版，思路很好——但作者已经明确说不做新版了，它停在 SBCL 2.2，不再前进。 |
| **VS Code: Alive** | 两个 VS Code 插件里较早的那个，也正是后来者准备取代的对象。 |
| **VS Code: Olive** | 本该是 Alive 的替代品。实际用下来，第二次加载文件执行时容易把 VS Code 卡住，我用了一段时间，反复遇到。 |
| **Mine**（Coalton 那边做的） | 是这里面唯一真正可靠的选择，也是个好编辑器——但它**只是一个**支持 REPL 交互的编辑器：没有补全提示，自动缩进没彻底做完，高亮也比较有限。 |

所以每个选项都有洞。问题不是哪个完美——没有完美的——而是哪个洞你能忍。

下载量从另一个角度说明了同一件事。写这段话时，VS Code 市场上安装量最高的 Common Lisp
插件是一个静态分析插件：高亮加一点闭包分析，完全没有 REPL 集成。它大约有 8.3 万次安装。
真正想做 Lisp 开发环境的 Alive 在 2.3 万上下，它本该接班的 Olive 不到 1000。

**能力最强的不是被用得最多的，能装上就用的那个才是。**

Cretaceous 不是来打败 Emacs 的。如果你是熟练的 Lisp 黑客，用什么都可以，你本来就知道怎么把
编辑器掰成自己想要的形状，这里没有什么是你不会的。这个项目针对的是另一种情况：有人想**今天**
就动手写 Lisp，在一个窗口里，而不用先变成一个 Emacs 用户。它有缺点，而且现在还是早期 alpha，
但它的缺点至少不是那种会挡住新手入门的东西。

## 为什么叫「白垩纪」

Lisp 很像恐龙，但不是通常说的那个意思。

不是说 Lisp 已经灭绝了。而是说它**古老、古怪，而且依然极其强大**：那些形式与风格和现代代码
完全不搭界，它的想法渗进了此后几乎每一门语言，而它的工作方式——一个你边跑边改的镜像——
今天几乎没有别的东西还保留着。

用 Lisp 编程，像是在参观恐龙。不是隔着玻璃看化石，而是走回白垩纪，那东西活着、巨大、而且
不按你预期的方式行动。要看见它，你得回到那个年代。名字是这么来的。

## 功能

**和真实镜像对话的 REPL**

可以同时开多个会话，每个绑定自己的解释器。通信走 TCP 通道进入运行中的镜像而不是标准 IO，
所以「你执行的环境」和「你看到的环境」始终是同一个。支持多行输入、中断、清屏、重启。

**环境浏览器**

遍历连接中的镜像的包与符号，取回文档字符串，并允许按包勾选哪些参与补全。补全之后完全跑在
本地缓存上，不需要每敲一个字符就往解释器发一次请求。

**图形化调试器**

SBCL 抛出条件时，调试器变成一个弹窗：条件、调用栈、可用的 restart 都列出来，点按钮选择
一个 restart 继续执行。不需要在一个看不见的 REPL 里手敲调试命令。

**ASDF 集成**

列出当前镜像里可发现的系统，点一下就加载。

**与 SLIME 一致的缩进**

格式化引擎移植自 SLIME 的缩进实现，所以代码会按 SLIME 用户的直觉缩进。一个快捷键，整篇重排。

**让它真正好用的一些细节**

快速打开（工作区内模糊搜索文件）、跳转到行、语法高亮、括号匹配、彩虹深度着色、
工作区相对路径处理、最近打开、会话恢复、设置持久化，界面支持中文与英文。

## 快速开始

**环境要求**

- Windows 10/11 上是实测过的；macOS 和 Linux 尚未测试，但代码里没有拦着它们的东西
- [SBCL](https://www.sbcl.org/)，需要能通过 `PATH` 找到 `sbcl`——见下
- WebView2 运行时——仅 Windows 需要，现在的 Windows 一般自带
- Python 3.10+（仅从源码运行时需要）

**怎么跑起来**

*便携版——不需要 Python*

从 [releases 页面](https://github.com/Cretaceous-Park/Cretaceous/releases) 下载
`win64.zip`，解压到任意位置，双击 `Cretaceous.exe` 即可。它不安装任何东西：不需要
管理员权限、不写注册表、不起后台服务。不想要了，删掉文件夹就干净了。

*从源码运行*

Windows：

```bat
git clone git@github.com:Cretaceous-Park/Cretaceous.git
cd Cretaceous
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

macOS / Linux：

```bash
git clone git@github.com:Cretaceous-Park/Cretaceous.git
cd Cretaceous
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

Linux 上 pywebview 需要系统里装好 GTK + WebKit2GTK（或 Qt），`requirements.txt` 只负责
Python 这一侧；macOS 上走的是系统 WebKit。

**安装 SBCL**

Cretaceous 不内置解释器。它驱动的是 `PATH` 上找到的那个 SBCL——这是有意的：同一个构建
将来还要驱动 ECL 或别的方言，如果把某一种解释器塞进分发包里，等于提前把这个问题永久地、
错误地定死了。

Windows 上用 [sbcl.org](https://www.sbcl.org/platform-table.html) 的官方安装包，装完会
自动配好 `PATH`，不需要再手动设置；macOS 和 Linux 上 `brew install sbcl` 或
`apt install sbcl` 就够，关键是这个可执行文件要能被 `PATH` 找到。新开一个终端验证：

```bat
sbcl --version
```

能打印出版本号，Cretaceous 就能找到它；找不到时它会在启动时直接告诉你，而不是给你一个
空的 REPL 让你猜。

**Quicklisp**

Cretaceous 不管理 Quicklisp，也不需要管理。按 [quicklisp.org](https://www.quicklisp.org/beta/)
官网的说明正常安装、照做 `(ql:add-to-init-file)` 就行。Cretaceous 启动 SBCL 时不带
`--no-userinit`，所以你的 `.sbclrc` 会照常加载，第一次会话里 `ql:quickload` 就能直接用。
装在非默认位置也没关系——它不去猜路径，用的就是运行中的镜像已经加载好的那一份。

**第一次使用**

用「打开文件夹」选项目，用「+ REPL」启动解释器，`Enter` 执行、`Shift+Enter` 换行不发送。

**调试前端**

```bat
set CRETACEOUS_DEBUG=1
python main.py
```

这会打开 WebView2 开发者工具。默认是关闭的。

## 文档

- [使用手册](docs/MANUAL.md)——从第一次启动到扩展新语言，含后端协议说明
- [第三方组件说明](THIRD-PARTY-NOTICES.md)——打包了哪些代码、各自什么许可

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+N` | 新建文件 |
| `Ctrl+T` | 新建编辑标签 |
| `Ctrl+O` | 打开文件 |
| `Ctrl+Shift+O` | 打开文件夹 |
| `Ctrl+P` | 快速打开文件 |
| `Ctrl+G` | 跳转到行 |
| `Ctrl+F` | 查找 |
| `Ctrl+H` | 替换 |
| `F3` / `Shift+F3` | 下一个 / 上一个匹配 |
| `Ctrl+S` | 保存 |
| `Ctrl+Shift+S` | 另存为 |
| `Ctrl+W` | 关闭标签 |
| `Ctrl+B` | 左侧栏显示/隐藏 |
| `Ctrl+E` | 右侧栏（环境）显示/隐藏 |
| `Ctrl+R` | 刷新 |
| `Ctrl+Alt+L` | 格式化代码 |
| `F5` | 运行当前文件 |
| `Shift+F5` | 运行选中片段 |
| `Ctrl+Shift+R` | 新建 REPL |
| `Alt+Z` | 自动换行开关 |
| `F1` | 快捷键一览 |
| `Ctrl+,` | 设置 |

## 实现结构

三层，刻意保持可分离：

```
rules/*.yaml        语言规则——解释器名称、扩展名、编辑器配置
      │
      ▼
Python 宿主层        main.py + core/——探测解释器、拉起进程、持有 socket、
                    向前端暴露 pywebview API
      │
      ▼
backends/*.lisp     单个文件，注入目标镜像执行；所有语言共用同一套行协议
```

协议是「长度前缀 + Base64」，一行一条消息，所以包含换行、注释或多个表达式的长表单
不会被截断。新增一种语言意味着加一个规则文件和一个后端脚本，宿主与 UI 都不用改。

前端是普通的 `<script>` 标签 + `window.Cretaceous.*` 命名空间，没有模块化也没有打包：
pywebview 通过本地 HTTP 服务提供 `static/`，浏览器看到的目录结构就是仓库里的结构。

## 状态与路线

现在能用的：上面「功能」里写的全部，Windows + SBCL。

接下来大致按顺序：

- 打包成可分发版本（PyInstaller + 内置后端）
- 在 SBCL 之外支持 ECL
- 更多 Lisp 方言，最终扩展到其它语言——规则/后端的拆分就是为此准备的，
  但目前只有 Common Lisp 被真正跑过
- 稳定性：把「在我这儿能跑」和「在你那儿能跑」之间的差距补上

不给时间表。这是业余项目，一个 issue 就可能让顺序重排。

## 关于 AI 协助开发

这个项目有大量 AI 参与，与其让人猜，不如直接说清楚。

使用的助手是字节跳动的 **豆包（Doubao）**。它参与了架构讨论、前端与 SBCL 后端的大部分
编写与重构、缩进引擎的移植，以及用来验证这些代码的测试工具。设计决策、评审、手工测试与
验收是我做的——每个改动都要在 IDE 里跑过才会落地——但相当一部分代码是模型起草的。

这件事值得你知道：AI 参与写的代码，应该和其它代码接受同样的怀疑，这也正是它现在仍处于
alpha 的原因。

## 第三方组件

- **CodeMirror 5**——MIT，未修改，位于 `static/lib/codemirror/`。
- **SLIME**——缩进规格表（`static/js/editor/languages/commonlisp/specs.js`）与格式化引擎
  （`.../indent.js`）源自 SLIME 2.32 的 `contrib/slime-cl-indent.el`。SLIME 是
  GPL-2.0-or-later。具体影响见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 许可

**GNU General Public License v3.0 或更高版本**，全文见 [LICENSE](LICENSE)。

```
Cretaceous IDE
Copyright (C) 2026 Cretaceous-Park

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version.
```

选 GPL，一半是立场：这是在为一门语言做编辑器，而它整个生态（Emacs、Slime、相当一部分工具链）
几十年来都活在 GPL 之下，硬要在边缘套一个宽松许可反而别扭。一半是现实：缩进引擎是从 Slime
移植的，这件事本来就不是我能自由决定的。详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 参与

欢迎通过 Issue 提交 bug 与需求。项目处于 alpha，请附上你的系统版本、Python 版本、
SBCL 版本，以及出问题时你在做什么。

---

<sub>logo 是一只正在吃蕨类的三角龙，差不多就是「把 Lisp 镜像哄开心」这件事的手感。</sub>
