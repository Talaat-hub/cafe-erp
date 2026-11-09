@echo off
rem Cafe ERP Store Node launcher, run by Task Scheduler as SYSTEM (CR-002).
rem The installed app ships no separate Node: its Electron binary runs as plain Node.
setlocal
set ELECTRON_RUN_AS_NODE=1
"%~dp0..\..\Cafe ERP.exe" "%~dp0store-node.cjs"
exit /b %ERRORLEVEL%
