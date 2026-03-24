import os
import json
import urllib.request
import ssl
from urllib.error import HTTPError, URLError
from http.server import HTTPServer, SimpleHTTPRequestHandler

# Fix for macOS Python SSL Certificate errors
try:
    _create_unverified_https_context = ssl._create_unverified_context
except AttributeError:
    pass
else:
    ssl._create_default_https_context = _create_unverified_https_context

PORT = 3000

# Try loading from .env if it exists
try:
    with open('.env', 'r') as f:
        for line in f:
            if '=' in line:
                k, v = line.strip().split('=', 1)
                os.environ[k] = v.strip(' "\'')
except FileNotFoundError:
    pass

model_config = {"tier1": [], "tier2": [], "tier3": []}
try:
    with open('model-config.json', 'r') as f:
        model_config = json.load(f)
except FileNotFoundError:
    print('⚠️ model-config.json not found.')

ENV_API_KEY = os.environ.get('GEMINI_API_KEY', '')
print(f"🔐 GEMINI_API_KEY loaded from environment? {'yes' if ENV_API_KEY else 'no'}")

class ChatbotHandler(SimpleHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, x-api-key')
        self.end_headers()

    def do_GET(self):
        if self.path == '/':
            self.path = '/index.html'

        # Special casing for /api/apikey as it might need to return 500 and we can't send_response(200) first
        if self.path == '/api/apikey':
            api_key = os.environ.get('GEMINI_API_KEY', '')
            if not api_key:
                self.send_response(500)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"error": "API key not configured"}).encode('utf-8'))
            else:
                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"apiKey": api_key}).encode('utf-8'))
            return

        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        
        if self.path == '/index.html':
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            try:
                with open('srm_edugide.html', 'rb') as f:
                    self.wfile.write(f.read())
            except FileNotFoundError:
                self.wfile.write(b"File not found")
            return
            
        if self.path.startswith('/api/config'):
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(model_config).encode('utf-8'))
            return

        super().do_GET()

    def do_POST(self):
        if self.path == '/api/chat':
            content_length = int(self.headers.get('Content-Length', 0))
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
            except json.JSONDecodeError:
                self.send_response(400)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'text/plain')
                self.end_headers()
                self.wfile.write(b"Invalid JSON data")
                return

            api_key = data.get('apiKey')
            payload = data.get('payload')
            model = data.get('model', 'gemini-2.0-flash')
            fallback_models = data.get('fallbackModels', [])

            if not api_key:
                self.send_response(400)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"error": {"message": "API key missing in request body"}}).encode('utf-8'))
                return

            models_to_try = [model] + fallback_models

            # Helper to try models sequentially
            def try_models(index=0):
                if index >= len(models_to_try):
                    self.send_response(503)
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({
                        "error": {
                            "message": "API quota exceeded or all models failed. Please check your quota."
                        }
                    }).encode('utf-8'))
                    return

                current_model = models_to_try[index]
                print(f"🔄 Trying model: {current_model}")

                gemini_body = json.dumps(payload).encode('utf-8')
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{current_model}:generateContent?key={api_key}"

                req = urllib.request.Request(url, data=gemini_body, method='POST')
                req.add_header('Content-Type', 'application/json')

                try:
                    with urllib.request.urlopen(req, timeout=10) as response:
                        response_body = response.read()
                        resp_data = json.loads(response_body.decode('utf-8'))
                        
                        if 'candidates' in resp_data and len(resp_data['candidates']) > 0:
                            print(f"✅ Model {current_model} returned success")
                            self.send_response(200)
                            self.send_header('Access-Control-Allow-Origin', '*')
                            self.send_header('Content-Type', 'application/json')
                            self.end_headers()
                            self.wfile.write(response_body)
                            return
                        else:
                            print(f"⚠️ Model {current_model} - Unknown format, trying fallback...")
                            try_models(index + 1)
                except HTTPError as e:
                    try:
                        err_data = json.loads(e.read().decode('utf-8'))
                        err_msg = err_data.get('error', {}).get('message', '')
                    except Exception:
                        err_msg = f"HTTP {e.code}"
                        
                    import time
                    if e.code == 429 or 'quota' in err_msg.lower():
                        print(f"⚠️  Model {current_model} - Quota exceeded, waiting 1s, trying fallback...")
                        time.sleep(1)
                        try_models(index + 1)
                    elif e.code == 404:
                        print(f"⚠️  Model {current_model} - Not Found, trying fallback...")
                        try_models(index + 1)
                    else:
                        print(f"⚠️  Model {current_model} - Error: {err_msg}, trying fallback...")
                        try_models(index + 1)
                except (URLError, Exception) as e:
                    print(f"⚠️  Model {current_model} - Request Error: {str(e)}, trying fallback...")
                    try_models(index + 1)

            try_models(0)
            return

        self.send_response(404)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'text/plain')
        self.end_headers()
        self.wfile.write(b"Not found")

if __name__ == '__main__':
    server_address = ('', PORT)
    httpd = HTTPServer(server_address, ChatbotHandler)
    print('\n🎓 EduGuide — SRM University Chatbot (Python Backend)')
    print('========================================================')
    print(f'✅ Server running at: http://localhost:{PORT}')
    print('📌 Open the above URL in your browser')
    print('🔑 Enter your GEMINI_API_KEY in the .env file')
    print('\nPress Ctrl+C to stop the server\n')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    httpd.server_close()
