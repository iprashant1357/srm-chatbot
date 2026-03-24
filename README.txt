╔══════════════════════════════════════════════════════════╗
║        EduGuide — SRM University AI Chatbot              ║
║              Setup & Running Guide                       ║
╚══════════════════════════════════════════════════════════╝

REQUIREMENTS (Any ONE of the following):
  - Python 3 installed (macOS usually preinstalled) OR
  - Node.js installed (download from https://nodejs.org)
  
  - Google Gemini API key (free at https://aistudio.google.com/app/apikey)

──────────────────────────────────────────────
  HOW TO RUN LOCALLY:
──────────────────────────────────────────────

▶ MAC / LINUX:
  Open Terminal in this folder
  Run: bash start.sh
  Then open browser at: http://localhost:3000

▶ WINDOWS:
  Double-click "start.bat"
  Then open browser at: http://localhost:3000

▶ MANUAL COMMAND (any OS):
  Open terminal/command prompt in this folder
  Run: python3 server.py (or "node server.js")
  Then open browser at: http://localhost:3000

──────────────────────────────────────────────
  HOW TO DEPLOY PROPERLY:
──────────────────────────────────────────────

▶ VERCEL (1-Click Deploy):
  If you have the Vercel CLI, just type `vercel` in this folder.
  This project supports Vercel Serverless deployments out of the box.

▶ DOCKER:
  If you use Docker/Render/Fly.io, a `Dockerfile` is included.
  Just build and run the image!

──────────────────────────────────────────────
  GET YOUR FREE API KEY & SET IT UP:
──────────────────────────────────────────────
  1. Go to https://aistudio.google.com/app/apikey
  2. Create an API Key.
  3. Create a `.env` file in this folder and add:
        GEMINI_API_KEY=your_key_here
  4. (Optional) You can hardcode your key in `srm_edugide.html` or `server.py`
     but the `.env` approach is safer.


