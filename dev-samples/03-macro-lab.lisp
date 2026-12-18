;;;; 03-macro-lab.lisp
;;;;
;;;; 宏的几个典型写法 —— 改写自《实用 Common Lisp 编程》第 8 章。
;;;; 纯 Common Lisp，只用标准库。
;;;;
;;;; load 之后在 REPL 里试：
;;;;   (macro-lab:demo)
;;;;   (macro-lab:do-primes (p 10 50) (print p))
;;;;   (let ((a 1) (b 2)) (macro-lab:safe-swap a b) (list a b))

(defpackage :macro-lab
  (:use :cl)
  (:export #:with-gensyms
           #:my-when
           #:safe-swap
           #:primep
           #:next-prime
           #:call-with-primes
           #:do-primes
           #:demo))

(in-package :macro-lab)

(defmacro with-gensyms ((&rest names) &body body)
  "经典辅助宏：把每个名字绑成一个 gensym，防止宏展开时捕获用户变量。"
  `(let ,(loop for name in names collect `(,name (gensym)))
     ,@body))

;;; ---------- 例 1：最简单的宏 ----------

(defmacro my-when (test &body body)
  "和标准 WHEN 等价，用来对比宏展开结果。
   在 REPL 里执行 (macroexpand-1 '(macro-lab:my-when t (print 1))) 看看长什么样。"
  `(if ,test
       (progn ,@body)
       nil))

;;; ---------- 例 2：必须用 gensym 的宏 ----------

(defmacro safe-swap (a b)
  "交换两个位置的值。

   写成 (let ((tmp ,a)) (setf ,a ,b ,b tmp)) 是不安全的：
   如果调用方恰好有个变量叫 tmp，就被这个宏吃掉了。
   用 gensym 保证临时变量名一定唯一。"
  (with-gensyms (tmp)
    `(let ((,tmp ,a))
       (setf ,a ,b
             ,b ,tmp))))

;;; ---------- 例 3：把循环包成宏 ----------

(defun primep (n)
  "判断 n 是否为素数。"
  (and (integerp n)
       (> n 1)
       (loop for d from 2 to (isqrt n)
             never (zerop (mod n d)))))

(defun next-prime (n)
  "返回大于 n 的最小素数。"
  (do ((i (1+ n) (1+ i)))
      ((primep i) i)))

(defun call-with-primes (start end fn)
  "把 [start, end] 区间内的素数逐个传给 fn。这是宏背后的普通函数。"
  (do ((i (next-prime (1- start)) (next-prime i)))
      ((> i end) nil)
    (funcall fn i)))

(defmacro do-primes ((var start end) &body body)
  "遍历区间内的素数，语法和 DOLIST 类似。

   把循环体做成宏的好处：调用方写 (do-primes (p 10 50) ...) 时
   完全不用关心底层是怎么找素数的。"
  `(call-with-primes ,start ,end
                     (lambda (,var)
                       ,@body)))

;;; ---------- 演示 ----------

(defun demo ()
  (format t "~&== 例 1：宏展开 ==~%")
  (format t "~s~%" (macroexpand-1 '(my-when (> 1 0) (format t "真~%") 42)))

  (format t "~&== 例 2：安全交换 ==~%")
  (let ((a 1)
        (b 2)
        (tmp :我原本是个变量))
    (safe-swap a b)
    (format t "交换后 a=~a b=~a，tmp 依然是 ~a~%" a b tmp))

  (format t "~&== 例 3：10 到 50 之间的素数 ==~%")
  (let ((primes '()))
    (do-primes (p 10 50)
      (push p primes))
    (format t "~{~a~^ ~}~%" (nreverse primes)))

  (format t "~&== 例 3：给每个素数标注序号 ==~%")
  (let ((i 0))
    (do-primes (p 10 50)
      (incf i)
      (format t "~2d. ~a~%" i p)))
  (values))

(in-package :cl-user)