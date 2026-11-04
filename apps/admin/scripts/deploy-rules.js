const fs = require('fs');
const path = require('path');

const rulesPath = path.join(__dirname, '../../firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

const targetUrl = process.argv.includes('--local') 
  ? 'http://localhost:3000/api/admin/deploy-rules'
  : 'https://code-graph-enterprise-axpw.vercel.app/api/admin/deploy-rules';

console.log(`Deploying rules to ${targetUrl} ...`);

fetch(targetUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    secret: 'antigravity-secret-agent-key',
    rules: rules
  })
})
.then(async (res) => {
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (res.ok) {
      console.log('✅ Success:', data.message);
    } else {
      console.error('❌ Failed:', data.error);
    }
  } catch (e) {
    console.error(`❌ Non-JSON Response (Status ${res.status}):\n`, text.substring(0, 500));
  }
})
.catch(err => {
  console.error('❌ Network Error:', err);
});
