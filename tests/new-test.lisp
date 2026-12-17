;; 1. defun 函数定义
(defun hello (name)
  (format t "Hello, ~A!~%" name)
  (print name))

;; 2. if 条件分支
(if (> 3 2)
    (format t "True")
    (format t "False"))

;; 3. cond 多分支
(cond
  ((evenp x)
   (print "even"))
  ((oddp x) (print "odd"))
  (t (print "other")))

;; 4. let 变量绑定
(let ((x 10)
      (y 20))
  (+ x y)
  (print x))

;; 5. format 参数对齐（和格式字符串对齐）
(format t "~A + ~A = ~A~%"
        1
        2
        (+ 1 2))

;; 6. loop 循环
(loop for i from 1 to 10
      do (print i)
      collect (* i i))

;; 7. 普通函数调用
(print
 "Hello, World!")

;; 8. 嵌套结构
(defun test-nested (x)
  (if (> x 0)
      (let ((y (* x 2)))
        (format t "x=~A, y=~A~%" x y))
      (format t "x is negative~%")))
