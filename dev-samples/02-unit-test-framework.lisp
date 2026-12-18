;;;; 02-unit-test-framework.lisp
;;;;
;;;; 一个 60 行的迷你单元测试框架 —— 出自《实用 Common Lisp 编程》第 9 章。
;;;; 纯 Common Lisp，只用标准库。
;;;;
;;;; 这个文件本身就是一个可运行的例子：load 之后在 REPL 里执行
;;;;   (mini-test:demo)
;;;; 会看到 pass / FAIL 的逐条输出，以及一条故意写错的用例制造失败。

(defpackage :mini-test
  (:use :cl)
  (:export #:deftest
           #:check
           #:combine-results
           #:with-gensyms
           #:report-result
           #:*test-name*
           #:test-+
           #:test-*
           #:test-arithmetic
           #:test-broken
           #:demo))

(in-package :mini-test)

;;; 动态变量：记录"当前正在跑哪个测试"。deftest 会把它往下传，
;;; 所以嵌套调用时能看到 test-arithmetic / test-+ 这样的完整路径。
(defvar *test-name* nil)

(defmacro with-gensyms ((&rest names) &body body)
  "把 names 里的每个符号绑成一个 gensym，避免宏展开时变量名冲突。"
  `(let ,(loop for name in names collect `(,name (gensym)))
     ,@body))

(defmacro deftest (name parameters &body body)
  "定义一个测试函数。体内应该用 CHECK 写断言。"
  `(defun ,name ,parameters
     (let ((*test-name* (append *test-name* (list ',name))))
       ,@body)))

(defun report-result (result form)
  "打印一条断言结果，返回 result 让上层继续汇总。"
  (format t "~:[FAIL~;pass~] ... ~{~a~^ / ~}: ~a~%"
          result *test-name* form)
  result)

(defmacro combine-results (&body forms)
  "全部执行，只有全部为真才返回 T（不做短路，保证每条都跑）。"
  (with-gensyms (result)
    `(let ((,result t))
       ,@(loop for form in forms
               collect `(unless ,form (setf ,result nil)))
       ,result)))

(defmacro check (&body forms)
  "逐条求值并报告，汇总成一个布尔值。"
  `(combine-results
    ,@(loop for form in forms
            collect `(report-result ,form ',form))))

;;; ---------- 测试用例 ----------

(deftest test-+ ()
  (check
   (= (+ 1 2) 3)
   (= (+ 1 2 3) 6)
   (= (+ -1 -3) -4)))

(deftest test-* ()
  (check
   (= (* 2 2) 4)
   (= (* 3 5) 15)))

(deftest test-arithmetic ()
  (combine-results
   (test-+)
   (test-*)))

;;; 故意写错一条，用来观察失败长什么样
(deftest test-broken ()
  (check
   (= (+ 1 1) 3)
   (= (* 2 3) 6)))

(defun demo ()
  "跑一遍全部用例。返回 T 表示全通过。"
  (format t "~&== 运行 test-arithmetic ==~%")
  (let ((ok (test-arithmetic)))
    (format t "~&结果：~:[有失败~;全部通过~]~%" ok))

  (format t "~&== 运行故意写错的 test-broken ==~%")
  (let ((ok (test-broken)))
    (format t "~&结果：~:[有失败~;全部通过~]~%" ok))
  (values))

(in-package :cl-user)