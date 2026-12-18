# dev-samples —— 开发自测用的 Lisp 样例

这里的每个文件都是**独立的、能直接跑通的 Common Lisp 程序**，只用标准库，
不依赖 quicklisp 或任何第三方包。它们有两个用途：

1. 在 Cretaceous 里当作日常手工验收的素材（load → REPL 里调 `demo`）；
2. 给格式化、缩进、补全、错误定位这些功能提供真实代码形状。

## 怎么用

每个单文件样例都是同一个套路：在 IDE 里打开文件 → 运行（load）→
在 REPL 里执行它导出的 `demo` 函数。每个文件都把包名和导出符号写在
文件开头的注释里，照着敲就行。

| 文件 | 包名 | 入口 | 内容 | 顺便测什么 |
|---|---|---|---|---|
| `01-cd-database.lisp` | `cd-db` | `(cd-db:demo)` | CD 数据库：增删改查、plist 存储、`where`/`select` 宏 | 缩进、`format` 对齐、宏定义高亮 |
| `02-unit-test-framework.lisp` | `mini-test` | `(mini-test:demo)` | 60 行单元测试框架：`deftest`/`check`、动态变量、gensym | 嵌套宏、词法作用域、`~:[~;~]` 格式 |
| `03-macro-lab.lisp` | `macro-lab` | `(macro-lab:demo)` | 宏的三个层次：宏展开、`gensym` 防变量捕获、循环包宏 | `do`/`loop` 缩进、宏体内缩进 |
| `04-csv-report.lisp` | `csv-report` | `(csv-report:demo)` | 无依赖 CSV 解析 + 分组汇总 + 中文表格对齐 | 长 `let*`/`loop`、`multiple-value-bind` |
| `asdf-demo/` | `asdf-demo` | `(asdf-demo:run-demo)` | 最小 ASDF 系统（package / util / main 三个文件） | ASDF 系统列表、加载系统、加载 .asd |

## 单文件样例的额外说明

- 每个文件结尾都有 `(in-package :cl-user)`，所以 load 完不会把你的 REPL
  当前包留在样例的包里，接着敲别的代码不会被包前缀干扰。
- 想跑单个文件而不开 IDE，命令行也行：

  ```
  sbcl --non-interactive --load 01-cd-database.lisp --eval "(cd-db:demo)"
  ```

## asdf-demo 怎么测

ASDF 需要知道去哪里找 `.asd`，两种办法：

1. 在 IDE 里用 ASDF 相关菜单直接加载 `asdf-demo/asdf-demo.asd`；
2. 或者在 REPL 里手动加路径：

   ```lisp
   (require :asdf)
   (push #p"D:/Projects/Python/Cretaceous/dev-samples/asdf-demo/" asdf:*central-registry*)
   (asdf:load-system :asdf-demo)
   (asdf-demo:run-demo)
   ```

   注意 `#p"..."` 里的路径要和实际位置一致，末尾斜杠别丢。

## 新增样例时请遵守

- 只用 ANSI Common Lisp 标准函数，不写 `sb-`、`ccl-` 之类实现私有符号；
- 每个文件自带 `demo` 函数，load 之后一条命令就能看到效果；
- 文件顶部写清楚包名、入口、用途，方便以后回归时一眼认出来。