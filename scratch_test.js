import 'dotenv/config';
import { generateAI } from './backend/src/services/gemini.service.js';

async function test() {
  try {
    console.log("Testing generateAI with new model strategies...");
    const result = await generateAI("Reply with 'Hello World'. No markdown, just text.", 1);
    console.log("SUCCESS:");
    console.log(result);
  } catch (err) {
    console.error("FAILED:");
    console.error(err);
  }
}

test();
