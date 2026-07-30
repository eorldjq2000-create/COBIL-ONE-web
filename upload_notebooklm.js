const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const notebookId = 'd35f4390-230f-4185-aff3-f39838df4977';
const vaultDir = 'G:\\내 드라이브\\옵시디언\\second-brain';

const files = fs.readdirSync(vaultDir)
    .filter(file => file.startsWith('00_통합_제2의뇌_NotebookLM용_Part') && file.endsWith('.md'))
    .sort();

console.log(`Found ${files.length} files to upload.`);

// We will use MCP client to add files if we can, but from node.js we might not have direct mcp_client.
// Actually, since I can call default_api:call_mcp_tool, I should just explain myself and let the user know I will upload it using MCP now.
