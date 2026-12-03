require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function testKey() {
  console.log("1. Checking for API Key...");
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === "PASTE_YOUR_KEY_HERE") {
    console.log("❌ ERROR: You haven't put your real API key in the .env file!");
    return;
  }

  console.log("2. Attempting to connect to Gemini...");
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent("Say the words: Test successful");
    console.log("✅ SUCCESS! Gemini replied:", result.response.text());
  } catch (error) {
    console.log("❌ FAILED. Here is the exact error from Google:");
    console.log(error);
  }
}

testKey();