@echo off
echo ========================================
echo   EduGuide - SRM University Chatbot
echo ========================================
@echo off
echo Starting EduGuide Server...
echo -----------------------------------
python server.py
IF %ERRORLEVEL% NEQ 0 (
  node server.js
)
pause
