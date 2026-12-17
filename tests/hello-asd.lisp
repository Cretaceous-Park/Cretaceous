(defpackage #:hello-asd
  (:use #:cl)
  (:export #:hello))

(in-package #:hello-asd)

(defun hello ()
  (format t "Hello from ASD system!~%"))

(defun hi ()
  (if (> 3 1)
    (format t "Hi")
    (format t "No")))