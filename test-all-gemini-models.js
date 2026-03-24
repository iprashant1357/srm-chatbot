require('dotenv').config();
const https = require('https');

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('❌ GEMINI_API_KEY not found in .env');
  process.exit(1);
}

// Comprehensive list of all known Gemini models
const MODELS_TO_TEST = [
  // Latest stable models
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-1.0-pro',
  'gemini-pro',
  
  // Latest variants
  'gemini-2.0-flash-latest',
  'gemini-2.0-pro-latest',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro-latest',
  'gemini-1.0-pro-latest',
  
  // Experimental and edge versions
  'gemini-2.0-flash-exp',
  'gemini-2.0-pro-exp-02-05',
  'gemini-1.5-pro-exp-0801',
  'gemini-1.5-pro-exp-0827',
  'gemini-1.5-flash-exp-0827',
  'gemini-1.5-flash-8b',
  'gemini-1.5-flash-8b-exp-0924',
  
  // Experimental series
  'gemini-exp-1114',
  'gemini-exp-1121',
  'gemini-exp-1206',
  'gemini-exp-1219',
  'gemini-exp-1220',
  'gemini-exp-1226',
  
  // Other variants
  'gemini-pro-vision',
  'gemini-experimental-1206',
  'gemini-experimental-1226',
];

const results = {
  working: [],
  quotaExceeded: [],
  notFound: [],
  errors: []
};

let tested = 0;
let total = MODELS_TO_TEST.length;

console.log(`\n🧪 Testing ${total} Gemini models...`);
console.log('='.repeat(60));

/**
 * Test a single model with a simple prompt
 */
function testModel(modelName) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({
      contents: [{
        role: 'user',
        parts: [{ text: 'Say "ok"' }]
      }],
      generationConfig: { maxOutputTokens: 10 }
    });

    const options = {
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${modelName}:generateContent?key=${API_KEY}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 8000
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        tested++;
        const percent = Math.round((tested / total) * 100);
        
        if (res.statusCode === 200) {
          console.log(`✅ [${percent}%] ${modelName} - WORKING`);
          results.working.push(modelName);
        } else if (res.statusCode === 429) {
          console.log(`⏸️  [${percent}%] ${modelName} - QUOTA EXCEEDED`);
          results.quotaExceeded.push(modelName);
        } else if (res.statusCode === 404) {
          console.log(`❌ [${percent}%] ${modelName} - NOT FOUND (404)`);
          results.notFound.push(modelName);
        } else {
          try {
            const error = JSON.parse(body);
            const msg = error?.error?.message || `HTTP ${res.statusCode}`;
            console.log(`⚠️  [${percent}%] ${modelName} - ${msg}`);
            results.errors.push({ model: modelName, status: res.statusCode, msg });
          } catch (e) {
            console.log(`⚠️  [${percent}%] ${modelName} - HTTP ${res.statusCode}`);
            results.errors.push({ model: modelName, status: res.statusCode });
          }
        }
        resolve();
      });
    });

    req.on('error', (e) => {
      tested++;
      const percent = Math.round((tested / total) * 100);
      console.log(`⚠️  [${percent}%] ${modelName} - Request error: ${e.message}`);
      results.errors.push({ model: modelName, error: e.message });
      resolve();
    });

    req.on('timeout', () => {
      tested++;
      const percent = Math.round((tested / total) * 100);
      console.log(`⏱️  [${percent}%] ${modelName} - TIMEOUT`);
      results.errors.push({ model: modelName, error: 'timeout' });
      req.abort();
      resolve();
    });

    req.write(payload);
    req.end();
  });
}

/**
 * Test models sequentially with delays to avoid rate limiting
 */
async function runTests() {
  for (let i = 0; i < MODELS_TO_TEST.length; i++) {
    await testModel(MODELS_TO_TEST[i]);
    // Small delay between requests to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 TEST SUMMARY');
  console.log('='.repeat(60));
  console.log(`✅ Working: ${results.working.length}`);
  if (results.working.length > 0) {
    console.log('   ' + results.working.join(', '));
  }
  console.log(`⏸️  Quota exceeded: ${results.quotaExceeded.length}`);
  if (results.quotaExceeded.length > 0) {
    console.log('   ' + results.quotaExceeded.join(', '));
  }
  console.log(`❌ Not found: ${results.notFound.length}`);
  console.log(`⚠️  Other errors: ${results.errors.length}`);
  
  // Print configuration for model-config.json
  console.log('\n' + '='.repeat(60));
  console.log('📝 RECOMMENDED model-config.json:');
  console.log('='.repeat(60));
  
  const config = {
    tier1: results.working.length > 0 ? [results.working[0]] : [],
    tier2: results.working.length > 1 ? results.working.slice(1) : results.working,
    tier3: results.quotaExceeded,
    fallbackStrategy: 'tier1 → tier2 → tier3',
    totalModelsTestedAndRanked: MODELS_TO_TEST.length,
    workingModels: results.working.length,
    testDate: new Date().toISOString()
  };
  
  console.log(JSON.stringify(config, null, 2));
  
  console.log('\n🎯 Next step: Copy the above JSON into model-config.json');
  process.exit(0);
}

runTests().catch(e => {
  console.error('Test runner error:', e);
  process.exit(1);
});
