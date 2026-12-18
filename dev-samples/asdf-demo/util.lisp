;;;; 工具函数层。放在单独文件里，是为了验证 ASDF 的多文件加载顺序
;;;; （:serial t 保证 package -> util -> main 依次编译加载）。

(in-package #:asdf-demo)

(defun fib (n)
  "朴素递归版斐波那契。只看加载顺序，不追求性能。"
  (if (< n 2)
      n
      (+ (fib (- n 1))
         (fib (- n 2)))))

(defun repeat-string (string count)
  "把字符串重复 count 次，拼成一个新字符串。"
  (with-output-to-string (out)
    (dotimes (i count)
      (declare (ignore i))
      (write-string string out))))