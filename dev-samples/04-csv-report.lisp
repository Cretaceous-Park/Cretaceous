;;;; 04-csv-report.lisp
;;;;
;;;; 一个不用任何第三方库的 CSV 小报表：解析、分组、汇总、排序、对齐输出。
;;;; 纯 Common Lisp。数据直接写在文件里，不依赖外部文件。
;;;;
;;;; load 之后在 REPL 里试：
;;;;   (csv-report:demo)

(defpackage :csv-report
  (:use :cl)
  (:export #:*csv*
           #:split-string
           #:parse-csv
           #:rows-by-region
           #:report
           #:demo))

(in-package :csv-report)

(defparameter *csv*
  "date,region,product,units,unit-price
2026-01-03,East,Widget,12,19.90
2026-01-05,East,Gadget,7,45.50
2026-01-07,West,Widget,20,19.90
2026-01-09,North,Gadget,3,45.50
2026-01-12,West,Widget,15,19.90
2026-01-15,North,Widget,9,19.90
2026-01-18,East,Gadget,11,45.50
2026-01-21,South,Widget,6,19.90
2026-01-24,South,Gadget,4,45.50
2026-01-27,West,Gadget,8,45.50"
  "内嵌的示例数据：日期, 区域, 产品, 数量, 单价。")

;;; ---------- 字符串工具 ----------

(defun split-string (string separator)
  "按单个字符分隔符切分字符串。标准库没有这个函数，所以自己写一个。
   这里不做引号转义处理，够用就行。"
  (let ((result '())
        (start 0))
    (loop for i from 0 below (length string)
          when (char= (char string i) separator)
            do (push (subseq string start i) result)
               (setf start (1+ i)))
    (push (subseq string start) result)
    (nreverse result)))

(defun trim (string)
  "去掉首尾空白字符。"
  (string-trim '(#\Space #\Tab #\Return #\Newline) string))

(defun numeric-string-p (string)
  "粗略判断一个字符串像不像数字：只由数字、正负号、小数点组成。"
  (and (plusp (length string))
       (every (lambda (ch)
                (or (digit-char-p ch)
                    (find ch "+-." :test #'char=)))
              string)))

(defun coerce-value (string)
  "能当数字用就转成数字，否则原样返回字符串。

   注意必须用 NUMBERP 判断：read-from-string 读 \"2026-01-03\" 会得到一个
   符号（数字后面接 '-' 就不算数字了），只比位置会把日期误当成符号。"
  (let ((text (trim string)))
    (if (numeric-string-p text)
        (multiple-value-bind (value position)
            (read-from-string text nil nil)
          (if (and (numberp value) (= position (length text)))
              value
              text))
        text)))

;;; ---------- CSV 解析 ----------

(defun parse-csv (text)
  "把 CSV 文本解析成 plist 列表。第一行当表头，字段名转成关键字。

   例如一行 2026-01-03,East,Widget,12,19.90 会变成
   (:DATE \"2026-01-03\" :REGION \"East\" :PRODUCT \"Widget\" :UNITS 12 :UNIT-PRICE 19.9)"
  (let* ((lines (split-string text #\Newline))
         (header (mapcar (lambda (cell)
                           (intern (string-upcase (trim cell)) :keyword))
                         (split-string (first lines) #\,))))
    (loop for line in (rest lines)
          for cells = (split-string line #\,)
          when (> (length (trim line)) 0)
            collect (loop for key in header
                          for cell in cells
                          append (list key (coerce-value cell))))))

;;; ---------- 汇总 ----------

(defun row-revenue (row)
  "单行金额 = 数量 × 单价。"
  (* (getf row :units) (getf row :unit-price)))

(defun rows-by-region (rows)
  "按区域汇总，返回 (区域 . 金额) 的列表，按金额从大到小排序。"
  (let ((table (make-hash-table :test #'equal)))
    (dolist (row rows)
      (incf (gethash (getf row :region) table 0) (row-revenue row)))
    (sort (loop for region being the hash-keys of table using (hash-value total)
                collect (cons region total))
          #'> :key #'cdr)))

(defun region-units (rows region)
  "某个区域的总件数。"
  (loop for row in rows
        when (string= (getf row :region) region)
          sum (getf row :units)))

;;; ---------- 输出 ----------

(defun report (rows)
  "打印一张对齐的报表。"
  (let ((by-region (rows-by-region rows)))
    (format t "~&~a~%" (make-string 46 :initial-element #\=))
    (format t "~10@a ~12@a ~10@a~%" "区域" "金额" "件数")
    (format t "~a~%" (make-string 46 :initial-element #\-))
    (dolist (pair by-region)
      (format t "~10@a ~12,2f ~10@a~%"
              (car pair)
              (cdr pair)
              (region-units rows (car pair))))
    (format t "~a~%" (make-string 46 :initial-element #\-))
    (format t "~10@a ~12,2f ~10@a~%"
            "合计"
            (loop for pair in by-region sum (cdr pair))
            (loop for row in rows sum (getf row :units)))
    (format t "~a~%" (make-string 46 :initial-element #\=)))
  (values))

(defun demo ()
  "解析内嵌数据并输出报表。"
  (let ((rows (parse-csv *csv*)))
    (format t "~&解析到 ~a 行明细~%" (length rows))
    (format t "~&第一行长这样：~%~s~%" (first rows))
    (report rows))
  (values))

(in-package :cl-user)