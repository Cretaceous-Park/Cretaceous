;;;; 包定义：整个系统的对外接口都从这里声明。

(defpackage #:asdf-demo
  (:use #:cl)
  (:export #:greet
           #:fib
           #:repeat-string
           #:run-demo))

(in-package #:asdf-demo)