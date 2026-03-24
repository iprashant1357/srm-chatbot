#!/bin/bash
echo "========================================"
echo "  EduGuide - SRM University Chatbot"
echo "========================================"
echo ""
echo "Starting EduGuide Server..."
echo "If you have Python, it will use Python. Otherwise, Node.js."
echo ""
# Open browser after 1.5 seconds
(sleep 1.5 && open "http://localhost:3000" 2>/dev/null || xdg-open "http://localhost:3000" 2>/dev/null) &

if command -v python3 &> /dev/null; then
    python3 server.py
else
    node server.js
fi
