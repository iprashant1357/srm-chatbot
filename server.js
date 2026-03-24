require('dotenv').config();
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
let modelConfig = { tier1: [], tier2: [], tier3: [] };

// Load model configuration if it exists
try {
  if (fs.existsSync(path.join(__dirname, 'model-config.json'))) {
    modelConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'model-config.json'), 'utf8'));
  }
} catch (e) {
  console.warn('⚠️  model-config.json not found. Run: node test-models.js');
}

const ENV_API_KEY = process.env.GEMINI_API_KEY;
console.log(`🔐 GEMINI_API_KEY loaded from .env? ${ENV_API_KEY ? 'yes' : 'no'}`);
console.log(`📦 Loaded model-config: tier1=${modelConfig.tier1.length}, tier2=${modelConfig.tier2.length}, tier3=${modelConfig.tier3.length}`);


const serverHandler = (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Serve the HTML file
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    const filePath = path.join(__dirname, 'srm_edugide.html');
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('File not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(data);
    });
    return;
  }

  // Serve model configuration
  if (req.method === 'GET' && req.url.startsWith('/api/config')) {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
    });
    res.end(JSON.stringify(modelConfig));
    return;
  }

  // Serve API key from .env
  if (req.method === 'GET' && req.url === '/api/apikey') {
    const apiKey = process.env.GEMINI_API_KEY;
    console.log(`🔐 /api/apikey called (env key ${apiKey ? 'present' : 'missing'})`);
    if (!apiKey) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'API key not configured' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ apiKey }));
    return;
  }

  // Proxy API calls to Google Gemini with fallback support
  if (req.method === 'POST' && req.url === '/api/chat') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { apiKey, payload, model = 'gemini-2.0-flash', fallbackModels = [] } = JSON.parse(body);

        console.log('\n🔁 /api/chat request received');
        console.log(`   requested model: ${model}`);
        console.log(`   fallback models: ${fallbackModels.join(', ') || '(none)'}`);
        console.log(`   effective models to try: ${[model, ...fallbackModels].join(', ')}`);
        console.log(`   env key present? ${apiKey ? 'yes' : 'no'}`);

        if (!apiKey) {
          console.log('❌ No API key passed to /api/chat. Aborting request.');
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'API key missing in request body' } }));
          return;
        }

        // Function to try a model and its fallbacks
        async function tryModels(modelsToTry, index = 0) {
          if (index >= modelsToTry.length) {
            console.log('❌ All models exhausted. Returning error to client.');
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ 
              error: { 
                message: 'API quota exceeded or all models failed. Please check your quota.'
              } 
            }));
            return;
          }

          const currentModel = modelsToTry[index];
          console.log(`🔄 Trying model: ${currentModel}`);

          const geminiBody = JSON.stringify(payload);

          const options = {
            hostname: 'generativelanguage.googleapis.com',
            path: `/v1beta/models/${currentModel}:generateContent?key=${apiKey}`,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(geminiBody)
            },
            timeout: 10000
          };

          const proxyReq = https.request(options, (proxyRes) => {
            let responseBody = '';
            proxyRes.on('data', chunk => responseBody += chunk);
            proxyRes.on('end', () => {
              try {
                const data = JSON.parse(responseBody);
                if (proxyRes.statusCode === 200 && data.candidates && data.candidates[0]) {
                  // Success - relay Gemini response precisely
                  console.log(`✅ Model ${currentModel} returned success`);
                  res.writeHead(200, { 'Content-Type': 'application/json' });
                  res.end(responseBody);
                } else if (proxyRes.statusCode === 429 || (data.error && data.error.message && data.error.message.includes('quota'))) {
                  // Quota exceeded or rate limited
                  console.log(`⚠️  Model ${currentModel} - Quota exceeded, trying fallback...`);
                  tryModels(modelsToTry, index + 1);
                } else if (proxyRes.statusCode === 404) {
                  // Model not found
                  console.log(`⚠️  Model ${currentModel} - Not Found, trying fallback...`);
                  tryModels(modelsToTry, index + 1);
                } else {
                  console.log(`⚠️  Model ${currentModel} - Error: ${data.error?.message || 'Unknown'}, trying fallback...`);
                  tryModels(modelsToTry, index + 1);
                }
              } catch (e) {
                console.log(`⚠️  Model ${currentModel} - Parse error: ${e.message}, trying fallback...`);
                tryModels(modelsToTry, index + 1);
              }
            });
          });

          proxyReq.on('error', (e) => {
            console.log(`⚠️  Model ${currentModel} - Request Error: ${e.message}, trying fallback...`);
            tryModels(modelsToTry, index + 1);
          });

          proxyReq.on('timeout', () => {
            console.log(`⚠️  Model ${currentModel} - Timeout, trying fallback...`);
            proxyReq.abort();
            tryModels(modelsToTry, index + 1);
          });

          proxyReq.write(geminiBody);
          proxyReq.end();
        }

        // Build models array with fallbacks
        const modelsToTry = [model, ...fallbackModels];
        tryModels(modelsToTry);
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid request' } }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
};

if (require.main === module) {
  const server = http.createServer(serverHandler);
  server.listen(PORT, () => {
    console.log('\n🎓 EduGuide — SRM University Chatbot');
    console.log('=====================================');
    console.log(`✅ Server running at: http://localhost:${PORT}`);
    console.log('📌 Open the above URL in your browser');
    console.log('🔑 Enter your GEMINI_API_KEY in the .env file');
    console.log('\nPress Ctrl+C to stop the server\n');
  });
} else {
  module.exports = serverHandler;
}
