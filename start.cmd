@echo off
rem Starts Focus Quest from a git checkout on Windows.
rem Usage: start.cmd [start^|stop^|status^|install^|uninstall] [--no-browser]
setlocal
cd /d "%~dp0"
where py >nul 2>nul && (py -3 -m server %* & goto done)
where python >nul 2>nul && (python -m server %* & goto done)
echo Focus Quest needs Python 3.10 or newer: https://www.python.org/downloads/ 1>&2
exit /b 1
:done
exit /b %errorlevel%
