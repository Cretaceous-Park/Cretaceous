;;; -*- mode: lisp -*-
;;;
;;; 一个最小的 ASDF 系统，用来测试 IDE 的 ASDF 相关功能
;;; （系统列表、加载系统、加载 .asd 文件）。
;;; 纯 Common Lisp，不依赖任何第三方库。

(asdf:defsystem #:asdf-demo
  :description "Cretaceous 样例：最小的多文件 ASDF 系统"
  :version "0.1.0"
  :author "Cretaceous"
  :license "MIT"
  :serial t
  :components ((:file "package")
               (:file "util")
               (:file "main")))