;;;; 01-cd-database.lisp
;;;;
;;;; 一个极小的 CD 数据库 —— 出自《实用 Common Lisp 编程》第 3 章。
;;;; 纯 Common Lisp，只用标准库，不含任何实现私有功能。
;;;;
;;;; 用法：在 IDE 里打开本文件 -> 运行（load）-> 在 REPL 中输入：
;;;;   (cd-db:demo)
;;;;
;;;; 想自己动手试：
;;;;   (cd-db:add-record (cd-db:make-cd "Roses" "Kathy Mattea" 7 t))
;;;;   (cd-db:dump-db)
;;;;   (cd-db:select :artist "Dixie Chicks")
;;;;   (cd-db:update (cd-db:where :title "Home") :rating 10)
;;;;   (cd-db:delete-rows (cd-db:where :ripped nil))

(defpackage :cd-db
  (:use :cl)
  (:export #:*db*
           #:make-cd
           #:add-record
           #:dump-db
           #:where
           #:select
           #:update
           #:delete-rows
           #:demo))

(in-package :cd-db)

;;; 整个"数据库"就是一个列表，每条记录是一个属性列表（plist）
(defvar *db* nil
  "所有 CD 记录。每条是 (:title .. :artist .. :rating .. :ripped ..) 形式的 plist。")

(defun make-cd (title artist rating ripped)
  "构造一条 CD 记录。ripped 表示是否已经翻录成数字文件。"
  (list :title title
        :artist artist
        :rating rating
        :ripped ripped))

(defun add-record (cd)
  "把一条记录压入数据库。"
  (push cd *db*))

(defun dump-db ()
  "把整个数据库打成一张对齐的表格。"
  (format t "~&~a~%" (make-string 58 :initial-element #\=))
  (format t "~22@a ~14@a ~8@a ~8@a~%" "TITLE" "ARTIST" "RATING" "RIPPED")
  (format t "~a~%" (make-string 58 :initial-element #\-))
  (dolist (cd *db*)
    (format t "~22@a ~14@a ~8@a ~8@a~%"
            (getf cd :title)
            (getf cd :artist)
            (getf cd :rating)
            (getf cd :ripped)))
  (format t "~a（共 ~a 条）~%" (make-string 58 :initial-element #\=) (length *db*))
  (values))

(defmacro where (&rest clauses)
  "生成一个谓词函数：所有子句都成立时返回 T。

   子句按 (字段 值 字段 值 ...) 给出，例如：
     (where :artist \"Dixie Chicks\")
     (where :artist \"Dixie Chicks\" :rating 8)
   不带子句时 (where) 恒为真，可以用来匹配全部记录。"
  `#'(lambda (cd)
       (and ,@(loop for (field value) on clauses by #'cddr
                    collect `(equal (getf cd ,field) ,value)))))

(defmacro select (&rest clauses)
  "返回满足所有子句的记录列表。"
  `(remove-if-not (where ,@clauses) *db*))

(defun update (selector-fn &key title artist rating (ripped nil ripped-p))
  "对满足 selector-fn 的记录批量修改字段。

   ripped 单独用 ripped-p 判断，这样 (update fn :ripped nil) 才能真正把它
   改成 NIL —— 否则没法区分「没传这个参数」和「传了 NIL」。"
  (setf *db*
        (mapcar (lambda (cd)
                  (when (funcall selector-fn cd)
                    (when title (setf (getf cd :title) title))
                    (when artist (setf (getf cd :artist) artist))
                    (when rating (setf (getf cd :rating) rating))
                    (when ripped-p (setf (getf cd :ripped) ripped)))
                  cd)
                *db*))
  (values))

(defun delete-rows (selector-fn)
  "删除满足 selector-fn 的所有记录。"
  (setf *db* (remove-if selector-fn *db*))
  (values))

(defun demo ()
  "一键演示：装配数据、筛选、修改、删除、统计。"
  (setf *db* nil)
  (add-record (make-cd "Roses" "Kathy Mattea" 7 t))
  (add-record (make-cd "Fly" "Dixie Chicks" 8 t))
  (add-record (make-cd "Home" "Dixie Chicks" 9 nil))
  (add-record (make-cd "Straight Outta Compton" "N.W.A" 5 nil))
  (add-record (make-cd "Jump Around" "House of Pain" 6 t))

  (dump-db)

  (format t "~&== 只看 Dixie Chicks ==~%")
  (dolist (cd (select :artist "Dixie Chicks"))
    (print cd))

  (format t "~&== 把 Home 的评分改成 10，并标记为已翻录 ==~%")
  (update (where :title "Home") :rating 10 :ripped t)
  (dump-db)

  (format t "~&== 删除所有还没翻录的记录 ==~%")
  (delete-rows (where :ripped nil))
  (dump-db)

  (if *db*
      (format t "~&== 统计：~a 张，平均评分 ~,2f ==~%"
              (length *db*)
              (/ (loop for cd in *db* sum (getf cd :rating))
                 (length *db*)))
      (format t "~&== 数据库空了，没有可统计的记录 ==~%"))
  (values))

(in-package :cl-user)