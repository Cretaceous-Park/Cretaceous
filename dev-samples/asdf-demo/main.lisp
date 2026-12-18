;;;; 主入口。加载完这个系统后，在 REPL 里执行：
;;;;   (asdf-demo:run-demo)

(in-package #:asdf-demo)

(defun greet (name)
  "返回一句问候（注意这里是返回字符串，不打印）。"
  (format nil "Hello, ~a!" name))

(defun run-demo ()
  "打印系统的自检输出，证明三个文件都按顺序加载成功了。"
  (format t "~&~a~%" (repeat-string "=" 46))
  (format t "~a~%" (greet "Cretaceous"))
  (format t "~a~%" (repeat-string "=" 46))
  (format t "fib 0..10 = ~{~a~^, ~}~%"
          (loop for i from 0 to 10
                collect (fib i)))
  (format t "~a~%" (repeat-string "=" 46))
  (values))