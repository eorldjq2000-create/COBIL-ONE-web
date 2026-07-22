import { GoogleGenAI } from '@google/genai';
import * as fs from 'fs';
import * as path from 'path';

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error("❌ GEMINI_API_KEY is missing in environment variables.");
  console.error("Please run: $env:GEMINI_API_KEY='your_key'; npx ts-node scripts/i18n_translator.ts");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });

const koPath = path.join(process.cwd(), 'ko_extracted.json');
if (!fs.existsSync(koPath)) {
  console.error("❌ ko_extracted.json not found. Run i18n_extractor.ts first.");
  process.exit(1);
}

const koDict: Record<string, string> = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const keys = Object.keys(koDict);

console.log(`Loaded ${keys.length} keys to translate.`);

async function translateChunk(chunk: Record<string, string>, targetLang: string): Promise<Record<string, string>> {
  const prompt = `Translate the following JSON object's values into ${targetLang}. 
Keep the JSON structure exactly the same (keys remain in Korean, values should be translated).
Respond ONLY with a valid JSON block, no markdown, no explanations.
JSON:
${JSON.stringify(chunk, null, 2)}`;

  let retries = 3;
  while (retries > 0) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
        }
      });
      const text = response.text;
      if (!text) throw new Error("Empty response");
      return JSON.parse(text);
    } catch (err) {
      console.error(`Translation failed, retrying... (${retries} left)`, err);
      retries--;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  throw new Error("Failed to translate chunk after 3 retries.");
}

async function runTranslation() {
  const langs = [
    { code: 'EN', name: 'English', file: 'en.json' },
    { code: 'JP', name: 'Japanese', file: 'ja.json' },
    { code: 'ZH', name: 'Chinese (Simplified)', file: 'zh.json' }
  ];

  // 100개씩 청크 분할 (안정성을 위해)
  const chunkSize = 100;
  const chunks: Record<string, string>[] = [];
  
  let currentChunk: Record<string, string> = {};
  let count = 0;
  for (const key of keys) {
    currentChunk[key] = koDict[key];
    count++;
    if (count % chunkSize === 0 || count === keys.length) {
      chunks.push(currentChunk);
      currentChunk = {};
    }
  }

  for (const lang of langs) {
    console.log(`\n🌐 Translating to ${lang.name}...`);
    let translatedDict: Record<string, string> = {};
    
    // 이전에 번역된 결과가 있으면 로드하여 이어서 진행
    const outPath = path.join(process.cwd(), lang.file);
    if (fs.existsSync(outPath)) {
      translatedDict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      console.log(`Loaded existing ${lang.file} with ${Object.keys(translatedDict).length} keys. Skipping already translated chunks.`);
    }

    let chunkIdx = 0;
    for (const chunk of chunks) {
      chunkIdx++;
      // Check if chunk is already fully translated
      const chunkKeys = Object.keys(chunk);
      const isAlreadyTranslated = chunkKeys.every(k => translatedDict[k]);
      if (isAlreadyTranslated) {
        process.stdout.write(`[Chunk ${chunkIdx}/${chunks.length}] Skipped (Already done) \r`);
        continue;
      }

      console.log(`[Chunk ${chunkIdx}/${chunks.length}] Translating...`);
      try {
        const result = await translateChunk(chunk, lang.name);
        translatedDict = { ...translatedDict, ...result };
        // 즉시 저장 (Crash 방지)
        fs.writeFileSync(outPath, JSON.stringify(translatedDict, null, 2), 'utf8');
      } catch (err: any) {
        console.error(`\n❌ Error at chunk ${chunkIdx}: ${err.message}`);
        console.log(`Stopping ${lang.name} translation. Please re-run to resume.`);
        process.exit(1);
      }
    }
    console.log(`\n✅ ${lang.name} translation completed and saved to ${lang.file}.`);
  }
}

runTranslation().catch(console.error);
