; SBCL 后端服务

; 依赖
(require 'asdf)
(require 'sb-bsd-sockets)
(require 'sb-posix)
(require 'sb-introspect)

; 包
(defpackage #:cretaceous-sbcl
  (:use #:cl #:sb-bsd-sockets #:sb-thread #:sb-gray)
  (:export
   #:start-server))

(in-package #:cretaceous-sbcl)

; 宏
(defmacro with-io-lock ((lock) &body body)
  "io-lock 的可重入包装。

   SIGNAL 时 handler-bind 的处理器是在栈展开之前执行的，此时锁仍在当前线程手里。
   如果处理器里要发调试事件（同样需要 io-lock），用普通的 with-mutex 就会自锁死。
   这里记录本线程已持有的锁：重复进入时直接执行 body，不再加锁。"
  (let ((lock-var (gensym "LOCK")))
    `(let ((,lock-var ,lock))
       (if (member ,lock-var *held-locks* :test #'eq)
           (progn ,@body)
           (with-mutex (,lock-var)
             (let ((*held-locks* (cons ,lock-var *held-locks*)))
               ,@body))))))

; 全局变量
(defvar *current-form-index* nil
  "当前正在求值的顶层表单序号（从 0 开始），供错误定位使用")

(defvar *current-form-line* nil
  "当前顶层表单在本次提交代码中的行号（从 1 开始）")

(defvar *current-form-col* nil
  "当前顶层表单在本次提交代码中的列号（从 1 开始）")

(defvar *current-form-line-end* nil
  "当前顶层表单的结束行（在本次提交代码中的行号，从 1 开始）")

(defvar *held-locks* nil
  "当前线程已持有的锁列表。

   特殊变量，let 绑定是线程局部的：每个线程看到的是自己那份，
   所以既能判断「本线程是否已持锁」，又不需要依赖任何线程 API。")

; 类
(defclass realtime-output-stream (fundamental-character-output-stream)
  ((buffer :initform (make-string-output-stream) :reader stream-buffer)
   (lock :initarg :lock :reader stream-lock)
   (client-stream :initarg :client-stream :reader client-stream))
  (:documentation "实时行缓冲输出流"))

(defclass writable-input-stream (fundamental-character-input-stream)
  ((buffer :initform "" :accessor input-buffer)
   (pos :initform 0 :accessor input-pos)
   (lock :initarg :lock :reader stream-lock)
   (wait-queue :initform (make-waitqueue) :reader input-wait-queue)
   (eof-flag :initform nil :accessor input-eof-p))
  (:documentation "可外部写入的输入流"))

; 方法
(defmethod stream-write-char ((stream realtime-output-stream) char)
  "写入单个字符，遇到换行立即刷新发送"
  (write-char char (stream-buffer stream))
  (when (char= char #\Newline)
    (stream-force-output stream)))

(declaim (ftype function base64-encode))
(defmethod stream-force-output ((stream realtime-output-stream))
  "强制刷新缓区冲，将内容编码后发送到客户端"
  (let ((buffer (stream-buffer stream))
        (lock (stream-lock stream))
        (client (client-stream stream)))
    (let ((content (get-output-stream-string buffer)))
      (when (plusp (length content))
        (with-io-lock (lock)
          (format client "~a~%" (base64-encode content))
          (force-output client))))))

(defmethod stream-line-column ((stream realtime-output-stream))
  "返回当前列号，兼容format等格式化操作"
  (let ((buffer-content (get-output-stream-string (stream-buffer stream))))
    (write-string buffer-content (stream-buffer stream))
    (let ((last-newline-pos (position #\Newline buffer-content :from-end t)))
      (if last-newline-pos
          (- (length buffer-content) last-newline-pos 1)
          (length buffer-content)))))

(defmethod stream-read-char ((stream writable-input-stream))
  "读取单个字符，无数据时阻塞等待"
  (with-mutex ((stream-lock stream))
    (loop
      (when (< (input-pos stream) (length (input-buffer stream)))
        (let ((char (char (input-buffer stream) (input-pos stream))))
          (incf (input-pos stream))
          (return char)))
      (when (input-eof-p stream)
        (return :eof))
      (condition-wait (input-wait-queue stream) (stream-lock stream)))))

(defmethod stream-unread-char ((stream writable-input-stream) char)
  "回退一个字符到输入流，供read预读后退使用"
  (with-mutex ((stream-lock stream))
    (when (> (input-pos stream) 0)
      (decf (input-pos stream)))
    nil))

; 函数
(defun base64-encode-char (value)
  "6位数值转Base64字符"
  (code-char
   (cond
     ((< value 26) (+ value (char-code #\A)))
     ((< value 52) (+ (- value 26) (char-code #\a)))
     ((< value 62) (+ (- value 52) (char-code #\0)))
     ((= value 62) (char-code #\+))
     ((= value 63) (char-code #\/)))))

(defun base64-encode (input-string)
  "把字符串按 UTF-8 编码成字节，再做 Base64。

   必须按字节编码：中文一个字符占 3 个字节，以前直接把 char-code 当字节用，
   遇到非 ASCII 会算出超出 6 位的值，base64-encode-char 返回 NIL 直接报错。"
  (let* ((bytes (sb-ext:string-to-octets input-string :external-format :utf-8))
         (len (length bytes))
         (result (make-string-output-stream)))
    (loop for i from 0 below len by 3
          for b1 = (aref bytes i)
          for b2 = (if (< (+ i 1) len) (aref bytes (+ i 1)) nil)
          for b3 = (if (< (+ i 2) len) (aref bytes (+ i 2)) nil)
          do
             (write-char (base64-encode-char (ash b1 -2)) result)
             (if b2
                 (write-char (base64-encode-char (logior (ash (logand b1 #x03) 4) (ash b2 -4))) result)
                 (progn
                   (write-char (base64-encode-char (ash (logand b1 #x03) 4)) result)
                   (write-string "==" result)
                   (return)))
             (if b3
                 (progn
                   (write-char (base64-encode-char (logior (ash (logand b2 #x0F) 2) (ash b3 -6))) result)
                   (write-char (base64-encode-char (logand b3 #x3F)) result))
                 (progn
                   (write-char (base64-encode-char (ash (logand b2 #x0f) 2)) result)
                   (write-char #\= result))))
    (get-output-stream-string result)))

(defun base64-decode-char (char)
  "单个Base64字符转6位数值"
  (cond
    ((char<= #\A char #\Z) (- (char-code char) (char-code #\A)))
    ((char<= #\a char #\z) (+ 26 (- (char-code char) (char-code #\a))))
    ((char<= #\0 char #\9) (+ 52 (- (char-code char) (char-code #\0))))
    ((char= char #\+) 62)
    ((char= char #\/) 63)
    ((char= char #\=) nil)
    (t 0)))

(defun base64-decode (encoded-string)
  "Base64 字符串解码成字符串。

   Base64 里的内容一律是 UTF-8 字节流（前端 Python 侧按 UTF-8 编码后送过来），
   所以先解成字节向量，再按 UTF-8 还原成字符串；否则中文会变成一串乱码字符。"
  (let* ((cleaned (remove #\Newline (remove #\Return encoded-string)))
         (len (length cleaned))
         (bytes (make-array (* 3 (floor len 4)) :element-type '(unsigned-byte 8)
                            :fill-pointer 0)))
    (loop for i from 0 below len by 4
          for c1 = (base64-decode-char (char cleaned i))
          for c2 = (base64-decode-char (char cleaned (+ i 1)))
          for c3 = (base64-decode-char (char cleaned (+ i 2)))
          for c4 = (base64-decode-char (char cleaned (+ i 3)))
          do
             (vector-push (logand (logior (ash c1 2) (ash c2 -4)) #xFF) bytes)
             (when c3
               (vector-push (logand (logior (ash (logand c2 #x0F) 4) (ash c3 -2)) #xFF) bytes))
             (when c4
               (vector-push (logand (logior (ash (logand c3 #x03) 6) c4) #xFF) bytes)))
    (sb-ext:octets-to-string (coerce bytes '(vector (unsigned-byte 8)))
                             :external-format :utf-8)))

(defun json-escape (str)
  "简易JSON生成，仅支持字符串、数组、对象，满足内省需求"
  (with-output-to-string (s)
    (loop for ch across str
          do (case ch
               (#\" (write-string "\\\"" s))
               (#\\ (write-string "\\\\" s))
               (#\newline (write-string "\\n" s))
               (#\tab (write-string "\\t" s))
               (t (write-char ch s))))))

(defun json-string (str)
  (concatenate 'string "\"" (json-escape str) "\""))

(defun json-array (items)
  (if (null items)
      "[]"
      (concatenate 'string "["
                   (reduce (lambda (a b) (concatenate 'string a "," b)) items)
                   "]")))

(defun json-object (&rest pairs)
  (let ((parts '()))
    (loop for (k v) on pairs by #'cddr
          do (push (concatenate 'string (json-string k) ":" v) parts))
    (setf parts (nreverse parts))
    (if (null parts)
        "{}"
        (concatenate 'string "{"
                     (reduce (lambda (a b) (concatenate 'string a "," b)) parts)
                     "}"))))

(defun read-n-chars (stream n)
  "从流中精确读取n个字符，长度不足则阻塞等待"
  (let ((result (make-string n))
        (pos 0))
    (loop while (< pos n) do
      (let ((char (read-char stream nil nil)))
        (if char
            (progn
              (setf (aref result pos) char)
              (incf pos))
            (return-from read-n-chars nil))))
    result))

(defun stream-append-input (stream text)
  "向输入流追加文本数据，唤醒等待的读取线程"
  (with-mutex ((stream-lock stream))
    (setf (input-buffer stream)
          (concatenate 'string (subseq (input-buffer stream) (input-pos stream)) text))
    (setf (input-pos stream) 0)
    (condition-notify (input-wait-queue stream))))

(defun symbol-type (sym)
  "符号类型判断"
  (let ((types '()))
    (when (fboundp sym)
      (if (macro-function sym)
          (push "macro" types)
          (push "function" types)))
    (when (boundp sym)
      (push "variable" types))
    (when (find-class sym nil)
      (push "class" types))
    (or types '("other"))))

(defun symbol-arglist (sym)
  "获取函数/宏的参数列表"
  (handler-case
      (cond
        ((macro-function sym)
         (sb-introspect:function-lambda-list (macro-function sym)))
        ((fboundp sym)
         (sb-introspect:function-lambda-list sym))
        (t nil))
    (error () nil)))

(defun split-string-by (char str)
  "按指定字符分割字符串"
  (let ((parts '())
        (start 0)
        (len (length str)))
    (loop for i from 0 below len
          when (char= (char str i) char)
            do (push (subseq str start i) parts)
               (setf start (1+ i))
          finally (push (subseq str start) parts))
    (nreverse parts)))

(defun format-condition (condition)
  "格式化错误条件为可读字符串"
  (handler-case
      (princ-to-string condition)
    (error () "Unknown error condition")))

(defun skip-space-and-comments (text start)
  "从 START 开始跳过空白与 ; 行注释，返回第一个有效字符的位置"
  (let ((i start)
        (len (length text)))
    (loop
      (when (>= i len)
        (return i))
      (let ((ch (char text i)))
        (cond
          ((member ch '(#\Space #\Tab #\Newline #\Return #\Page))
           (incf i))
          ((char= ch #\;)
           (setf i (or (position #\Newline text :start i) len)))
          (t
           (return i)))))))

;;; 反复修改同一个函数时，SBCL 每次都会打 "redefining FOO in DEFUN" 的
;;; STYLE-WARNING。在 REPL 里这行噪音会淹没真正的输出，所以只静音这一类；
;;; 其它 STYLE-WARNING（未使用变量、未声明变量等）仍然照常显示。
(defun call-muffling-redefinition (thunk)
  (handler-bind ((style-warning
                   (lambda (condition)
                     (when (search "redefining"
                                   (princ-to-string condition)
                                   :test #'char-equal)
                       (muffle-warning condition)))))
    (funcall thunk)))

(defun line-column-of (text pos)
  "计算 TEXT 中 POS 处的行列号，返回 (values 行 列)，均从 1 开始"
  (let ((end (min (max (or pos 0) 0) (length text)))
        (line 1)
        (col 1))
    (loop for i from 0 below end
          do (if (char= (char text i) #\Newline)
                 (progn (incf line) (setf col 1))
                 (incf col)))
    (values line col)))

(defun json-number (value)
  "数值转 JSON 数字；NIL 输出 null"
  (if value
      (format nil "~d" value)
      "null"))

(defun list-restarts ()
  "收集所有可用重启选项"
  (handler-case
      (mapcar (lambda (r)
                (list :name (string (restart-name r))
                      :report (handler-case (princ-to-string r)
                                (error () (string (restart-name r))))))
              (compute-restarts))
    (error () '())))

(defun get-backtrace ()
  "获取调用栈字符串，子线程环境下降级处理"
  (handler-case
      (with-output-to-string (s)
        (sb-debug:print-backtrace :stream s :count 20 :print-thread nil))
    (error () "Backtrace unavailable in current context")))

(defun get-error-source-location (condition)
  "提取错误源码位置，返回 文件:行号 格式；提取失败返回空字符串"
  (declare (ignore condition))
  (handler-case
      (let ((full-stack (sb-debug:backtrace-as-list))
            (best-loc nil))
        ;; 遍历调用栈，找第一个用户 .lisp 文件帧
        (loop for frame in (subseq full-stack 0 (min 20 (length full-stack)))
              when (and (consp frame)
                        (stringp (first frame))
                        (search ".lisp" (string-downcase (first frame)))
                        (not (search "cretaceous" (string-downcase (first frame)))))
                do (let ((file (first frame))
                         (line (third frame)))
                     (when (and line (integerp line) (> line 0))
                       (setf best-loc (format nil "~a:~d" file line))
                       (return best-loc))))
        best-loc)
    (error () "")))

(defun symbol-external-p (sym pkg)
  "判断符号在指定包中是否为导出符号"
  (and pkg
       (eq (nth-value 1 (find-symbol (symbol-name sym) pkg))
           :external)))

(defun handle-env-command (cmd-text output-stream client-stream io-lock)
  "处理环境查询指令"
  (declare (ignore output-stream))
  (let ((args (split-string-by #\| cmd-text)))
    (destructuring-bind (cmd &rest rest) args
      (flet ((send-result (json-str)
                ;;; 结果加前缀，Python 侧通过前缀识别为环境查询响应
               (with-io-lock (io-lock)
                 (format client-stream "~a~%"
                         (base64-encode (concatenate 'string "ENV_RESULT|" json-str)))
                 (force-output client-stream))))
        (cond
          ((string= cmd "LIST_PACKAGES")
           ;;; 返回所有包名列表
           (let ((pkgs (sort (mapcar #'package-name (list-all-packages)) #'string-lessp)))
             (send-result (json-array (mapcar #'json-string pkgs)))))

          ((string= cmd "LIST_SYMBOLS")
           ;;; 返回指定包的自有符号（导出+内部），排除继承符号
           ;;; 每个符号包含名称、类型、是否导出标记
           (let* ((pkg-name (first rest))
                  (pkg (find-package pkg-name))
                  (symbols '()))
             (when pkg
               (do-symbols (sym pkg)
                 ;;; 只保留当前包自身定义的符号，排除继承符号
                 (when (eq (symbol-package sym) pkg)
                   (push (list :name (symbol-name sym)
                               :type (first (symbol-type sym))
                               :exported (symbol-external-p sym pkg))
                         symbols))))

             (setf symbols
                   (sort symbols #'string-lessp
                         :key (lambda (x) (string-upcase (getf x :name)))))
             ;;; 转成JSON对象数组
             (send-result
              (json-array
               (mapcar (lambda (s)
                         (json-object
                          "name" (json-string (getf s :name))
                          "type" (json-string (getf s :type))
                          "exported" (json-string (if (getf s :exported) "true" "false"))))
                       symbols)))))

          ((string= cmd "SYMBOL_INFO")
           ;;; 返回符号完整信息：类型、参数列表、文档
           (let* ((pkg-name (first rest))
                  (sym-name (second rest))
                  (pkg (find-package pkg-name))
                  (result "{}"))
             (when pkg
               (let ((sym (find-symbol sym-name pkg)))
                 (when sym
                   (let* ((types (symbol-type sym))
                          (args (symbol-arglist sym))
                          (doc (or (documentation sym 'function) ""))
                          (var-doc (or (documentation sym 'variable) ""))
                          (args-str (if args (prin1-to-string args) "")))
                     (setf result
                           (json-object
                            "name" (json-string (symbol-name sym))
                            "package" (json-string pkg-name)
                            "types" (json-array (mapcar #'json-string types))
                            "arglist" (json-string args-str)
                            "documentation" (json-string doc)
                            "variable_doc" (json-string var-doc)))))))
             (send-result result)))

          (t
           (send-result "{}")))))))

(defun handle-asdf-command (cmd-text output-stream client-stream io-lock)
  "处理ASDF相关指令"
  (declare (ignore output-stream))
  (let ((args (split-string-by #\| cmd-text)))
    (destructuring-bind (cmd &rest rest) args
      (flet ((send-result (json-str)
               (with-io-lock (io-lock)
                 (format client-stream "~a~%"
                         (base64-encode (concatenate 'string "ASDF_RESULT|" json-str)))
                 (force-output client-stream))))
        (cond
          ((string= cmd "LIST_SYSTEMS")
           ;;; 返回可发现的系统及加载状态
           (handler-case
               (progn
                 (asdf:ensure-source-registry)
                 (let ((loaded (asdf:already-loaded-systems))
                       (pairs '()))
                   (maphash (lambda (name sys)
                              (declare (ignore sys))
                              (let ((n (string-downcase (string name))))
                                (push (cons n (and (member n loaded :test #'string-equal) t))
                                      pairs)))
                            asdf/system-registry::*registered-systems*)
                   (setf pairs (sort pairs #'string-lessp :key #'car))
                   (send-result
                    (json-array
                     (mapcar (lambda (p)
                               (json-object
                                "name" (json-string (car p))
                                "loaded" (if (cdr p) "true" "false")))
                             pairs)))))
             (error ()
               (send-result "[]"))))

          ((string= cmd "LOAD_SYSTEM")
           ;;; 加载指定ASDF系统
           (let ((system-name (first rest)))
             (handler-case
                 (progn
                   (asdf:load-system system-name :force t)
                   (send-result (json-object
                                 "success" (json-string "true")
                                 "message" (json-string (format nil "System ~a loaded successfully" system-name)))))
               (error (e)
                 (send-result (json-object
                               "success" (json-string "false")
                               "message" (json-string (format nil "~a" e))))))))

          ((string= cmd "LOAD_ASD_FILE")
           ;;; 加载指定.asd文件
           (let ((file-path (first rest)))
             (handler-case
                 (progn
                   ; 统一路径分隔符为正斜杠，规避Windows反斜杠转义问题
                   (let* ((normalized (substitute #\/ #\\ file-path))
                          (asd-path (parse-namestring normalized)))
                     (asdf:load-asd asd-path)
                     (send-result (json-object
                                   "success" (json-string "true")
                                   "message" (json-string "ASD file loaded successfully")))))
               (error (e)
                 (send-result (json-object
                               "success" (json-string "false")
                               "message" (json-string (format nil "~a" e))))))))

          (t
           (send-result "{}")))))))

(defun handle-client (client-stream)
  "处理客户端连接，支持 EXEC/INTERRUPT/INPUT/SET_WORKSPACE/ENV/DEBUG 指令"
  (let* ((execution-thread nil)
         (io-lock (make-mutex))
         ;;; 调试同步状态
         (debug-lock (make-mutex))
         (debug-waitqueue (make-waitqueue))
         (current-debug nil)
         ;;; 创建实时输出流与可写输入流
         (output-stream (make-instance 'realtime-output-stream
                                       :lock io-lock
                                       :client-stream client-stream))
         (input-stream (make-instance 'writable-input-stream
                                      :lock io-lock)))
    ;;; 封装：安全发送调试事件（任何错误都不抛出）
    (flet ((send-main-text (text)
             (handler-case
                 (with-io-lock (io-lock)
                   (format client-stream "~a~%" (base64-encode text))
                   (force-output client-stream))
               (error ())))
           (send-debug-event (event-json)
             (handler-case
                 (with-io-lock (io-lock)
                   (format client-stream "~a~%"
                           (base64-encode (concatenate 'string "DEBUG_EVENT|" event-json)))
                   (force-output client-stream))
               (error ())))
           ;;; 安全生成调试事件JSON
           (make-debug-json (condition)
             (handler-case
                 (let* ((msg (format-condition condition))
                        (restarts (list-restarts))
                        (backtrace (get-backtrace))
                        (source-loc (get-error-source-location condition))
                        (error-id (format nil "err-~d" (get-internal-real-time)))
                        (restarts-json
                          (json-array
                           (mapcar (lambda (r)
                                     (json-object
                                      "name" (json-string (getf r :name))
                                      "report" (json-string (getf r :report))))
                                   restarts))))
                   (json-object
                    "error_id" (json-string error-id)
                    "message" (json-string msg)
                    "backtrace" (json-string backtrace)
                    "source_location" (json-string source-loc)
                    "form_index" (json-number *current-form-index*)
                    "form_line" (json-number *current-form-line*)
                    "form_col" (json-number *current-form-col*)
                    "form_line_end" (json-number *current-form-line-end*)
                    "restarts" restarts-json))
                ;;; 生成失败就返回最小可用事件
               (error ()
                 (json-object
                  "error_id" (json-string "fallback-error")
                  "message" (json-string (handler-case (format nil "~a" condition)
                                           (error () "Runtime error")))
                  "backtrace" (json-string "")
                  "source_location" (json-string "")
                  "form_index" (json-number *current-form-index*)
                  "form_line" (json-number *current-form-line*)
                  "form_col" (json-number *current-form-col*)
                  "form_line_end" (json-number *current-form-line-end*)
                  "restarts" (json-array '()))))))
      (loop
        (let ((header-line (read-line client-stream nil nil)))
          (when (or (null header-line) (string= header-line ""))
            (return))
          (let* ((first-sep (position #\| header-line))
                 (second-sep (position #\| header-line :start (1+ first-sep)))
                 (command (subseq header-line 0 first-sep))
                 (content-length (parse-integer (subseq header-line (1+ first-sep) second-sep)))
                 (content (read-n-chars client-stream content-length)))
              ;;; 吃掉末尾换行符
            (read-char client-stream nil nil)
            (cond

              ((string= command "EXEC")
                 ;;; 终止上一个未完成的执行线程
               (when (and execution-thread (thread-alive-p execution-thread))
                 (terminate-thread execution-thread))
               (setf execution-thread nil)
                 ;;; 启动新线程异步执行代码
               (setf execution-thread
                     (make-thread
                      (lambda ()
                        (let ((code (base64-decode content)))
                          (let* ((*standard-output* output-stream)
                                 (*error-output* output-stream)
                                 (*standard-input* input-stream)
                                 (code-stream (make-string-input-stream code))
                                    ;;; 错误定位：当前顶层表单的序号与在本次提交代码中的行列
                                 (*current-form-index* nil)
                                 (*current-form-line* nil)
                                 (*current-form-col* nil)
                                 (eof-mark (list :eof))
                                 (form-index 0)
                                 (final-result nil))
                               ;;; 外层统一加ABORT重启
                            (restart-case
                                   ;;; 用handler-bind直接捕获错误
                                (handler-bind
                                    ((error
                                       (lambda (condition)
                                         (let ((event-json (make-debug-json condition))
                                               (error-id (format nil "err-~d" (get-internal-real-time))))
                                           (send-debug-event event-json)
                                           (with-mutex (debug-lock)
                                             (setf current-debug (list :id error-id :condition condition :selected nil))
                                             (loop while (not (getf current-debug :selected))
                                                   do (condition-wait debug-waitqueue debug-lock))
                                             (let ((selected-name (getf current-debug :selected)))
                                               (setf current-debug nil)
                                               (let ((restart (find selected-name (compute-restarts)
                                                                    :key #'restart-name
                                                                    :test #'string-equal)))
                                                 (when restart
                                                   (invoke-restart restart)))))))))
                                                                          ;;; 逐读逐执行代码；读取前记录起始行列，读取后记录结束行
                                  (loop
                                    (let* ((pos-before (or (file-position code-stream) 0))
                                           (form-start (skip-space-and-comments code pos-before)))
                                      (multiple-value-bind (line col)
                                          (line-column-of code form-start)
                                        (setf *current-form-index* form-index
                                              *current-form-line* line
                                              *current-form-col* col
                                              ; 每轮先清空，避免读取期报错时沿用上一个表单的结束行
                                              *current-form-line-end* nil))
                                        ;;; read-preserving-whitespace 不会吃掉表单后的空白，
                                        ;;; 所以读完的 file-position 正好在最后一个字符后面一格
                                      (let ((form (read-preserving-whitespace code-stream nil eof-mark)))
                                        (when (eq form eof-mark)
                                          (return))
                                        (let ((pos-after (or (file-position code-stream) 0)))
                                          (multiple-value-bind (end-line end-col)
                                              (line-column-of code (max form-start (1- pos-after)))
                                            (declare (ignore end-col))
                                            (setf *current-form-line-end* end-line)))
                                        (setf final-result
                                              (call-muffling-redefinition
                                               (lambda ()
                                                 (eval form))))
                                        (incf form-index)))))
                              (abort ()
                                :report "Abort current execution"
                                (format output-stream ";; Execution aborted.~%")))

                            (force-output output-stream)
                            (format output-stream "=> ~a~%" final-result))))
                      :name "cretaceous-exec")))

              ((string= command "INTERRUPT")
                 ;;; 中断当前运行的代码
               (when (and execution-thread (thread-alive-p execution-thread))
                 (terminate-thread execution-thread)
                 (setf execution-thread nil)
                 (force-output output-stream)
                 (with-io-lock (io-lock)
                   (format client-stream "~a~%"
                           (base64-encode ";; Execution interrupted.~%"))
                   (force-output client-stream))))

              ((string= command "INPUT")
                 ;;; 追加输入数据到标准输入流
               (let ((input-text (base64-decode content)))
                 (stream-append-input input-stream input-text)))

              ((string= command "SET_WORKSPACE")
                 ;;; 设置工作目录：同时修改进程CWD和Lisp默认路径
               (handler-case
                   (let* ((dir (base64-decode content))
                          (dir-str (make-string (length dir))))
                     (replace dir-str dir)
                     (sb-posix:chdir dir-str)
                     (setf *default-pathname-defaults*
                           (pathname (concatenate 'string dir-str "/"))))
                 (error ())))

              ((string= command "ENV")
                 ;;; 环境内省指令
               (let ((cmd-text (base64-decode content)))
                 (handle-env-command cmd-text output-stream client-stream io-lock)))

              ((string= command "DEBUG")
                  ;;; 前端调试动作：指定错误ID与重启名称
               (let ((action-text (base64-decode content)))
                 (destructuring-bind (error-id restart-name) (split-string-by #\| action-text)
                   (declare (ignore error-id))
                   (with-mutex (debug-lock)
                     (when current-debug
                        ;;; 直接存字符串，后续按名称匹配，不依赖符号包
                       (setf (getf current-debug :selected) restart-name)
                       (condition-notify debug-waitqueue))))))

              ((string= command "ASDF")
                 ;;; ASDF 扩展指令
               (let ((cmd-text (base64-decode content)))
                 (handle-asdf-command cmd-text output-stream client-stream io-lock)))

              (t
               (with-io-lock (io-lock)
                 (format client-stream "~a~%"
                         (base64-encode "ERROR: Unknown command~%"))
                 (force-output client-stream))))))))))

(defun start-server ()
  "启动本地TCP服务，端口由系统自动分配，通过标准输出通知宿主"
  (let ((socket (make-instance 'inet-socket
                               :type :stream
                               :protocol :tcp)))
    ;;; 绑定本地随机端口
    (socket-bind socket #(127 0 0 1) 0)
    (socket-listen socket 1)
    ;;; 打印端口标识，Python端通过stdout捕获
    (format t "CRETACEOUS_PORT:~d~%" (nth-value 1 (socket-name socket)))
    (force-output)
    ;;; 阻塞等待客户端连接
    (let ((client-socket (socket-accept socket)))
      ;;; 从socket创建双向字符流，行缓冲模式
      (let ((client-stream (socket-make-stream client-socket
                                               :input t
                                               :output t
                                               :buffering :line
                                               :external-format :utf-8)))
        (handle-client client-stream)
        (close client-stream))
      (socket-close client-socket))
    (socket-close socket)))

; 运行
(start-server)