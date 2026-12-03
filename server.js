
const { setGlobalDispatcher, Agent } = require('undici');
setGlobalDispatcher(new Agent({ connections: 50, keepAliveTimeout: 60000 }));

require('dotenv').config();
const express = require('express');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

let MODEL_POOL = ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro'];

async function fetchAvailableModels() {
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`);
    const data = await response.json();
    const textModels = data.models
      .filter(m => m.supportedGenerationMethods?.includes('generateContent'))
      .map(m => m.name.replace('models/', ''))
      .filter(name => !name.includes('tts') && !name.includes('image') && !name.includes('customtools') && !name.includes('banana') && !name.includes('lyria'));

    if (textModels.length > 0) {
      MODEL_POOL = textModels.sort((a, b) => {
        const score = (name) => name.includes('flash') ? 3 : name.includes('pro') ? 2 : 1;
        return score(b) - score(a);
      });
    }
  } catch (error) {
    console.log("Using fallback models.");
  }
}
fetchAvailableModels();

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function extractGroundingSources(groundingMetadata) {
  if (!groundingMetadata || !groundingMetadata.groundingChunks) return [];
  const sources = [];
  for (const chunk of groundingMetadata.groundingChunks) {
    if (chunk.web && chunk.web.uri) {
      if (!sources.some(s => s.url === chunk.web.uri)) {
        sources.push({ title: chunk.web.title || "Search Result", url: chunk.web.uri });
      }
    }
  }
  return sources;
}

async function generateWithFallback(mode, message, subject, level, history) {
  let lastError = null;
  for (let i = 0; i < MODEL_POOL.length; i++) {
    const modelName = MODEL_POOL[i];
    try {
      const model = genAI.getGenerativeModel({ model: modelName, tools: [{ googleSearch: {} }] });
      
      if (mode === 'roadmap') {
        const prompt = `You are an AI tutor. Create a short learning path for "${message}" for a ${level} student. Provide EXACTLY 5 numbered practical steps. Do not write any introduction. Just the 5 steps.`;
        const result = await model.generateContent(prompt);
        return { reply: result.response.text(), sources: extractGroundingSources(result.response.candidates[0].groundingMetadata) };
      }

      // THE STRICT SYSTEM PROMPT
      const chat = model.startChat({
        history: [
          { role: "user", parts: [{ text: `You are a helpful AI tutor for students. 
          CRITICAL INSTRUCTION: DO NOT output your internal thought process. DO NOT say "Wait...", "Search Result Summary", or "Final Hint Formulation". 
          Keep the final answer clean, use Markdown for formatting, and speak directly to the student.` }] },
          { role: "model", parts: [{ text: "Understood. I will only output the final response." }] },
          ...history.map(msg => ({ role: msg.role === 'user' ? 'user' : 'model', parts: [{ text: msg.content }] }))
        ]
      });

      let finalMessage = message;
      if (mode === 'recall_quiz') finalMessage = `[SYSTEM: Start a short quiz about "${message}". Ask ONE question and wait.]`;
      if (mode === 'review_attempt') finalMessage = `[SYSTEM: Review my attempt: "${message}". Tell me what is right and what to fix, but do NOT give the answer.]`;
      if (mode === 'hint_ladder') finalMessage = `[SYSTEM: The student is stuck on "${message}". Give a short hint. Do NOT output your thought process or search process. Just give the hint.]`;

      const result = await chat.sendMessage(finalMessage);
      return { reply: result.response.text(), sources: extractGroundingSources(result.response.candidates[0].groundingMetadata) };
    } catch (error) {
      lastError = error;
      if (error.message.includes('429') || error.message.includes('503')) await delay(1000);
    }
  }
  throw new Error("All models failed.");
}

app.post('/chat', async (req, res) => {
  const { mode, message, subject, level, history = [] } = req.body;
  try {
    const response = await generateWithFallback(mode, message, subject, level, history);
    res.json(response);
  } catch (error) {
    res.status(503).json({ error: "AI busy. Try again." });
  }
});

app.post('/drill', async (req, res) => {
  const { step, subject } = req.body;
  const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

  const prompt = `Create exactly 2 multiple-choice questions to test a Nigerian student's understanding of this lesson step: "${step}" in ${subject}.
  Return ONLY a valid JSON array. Do not include markdown code blocks like \`\`\`json.
  Each object must have exactly these keys: 
  - "question": (string) The question.
  - "options": (array of exactly 3 strings) The choices.
  - "answer": (string) The exact string from the options that is correct.
  
  Example:
  [
    {"question": "What is 2+2?", "options": ["3", "4", "5"], "answer": "4"},
    {"question": "What color is the sky?", "options": ["Blue", "Red", "Green"], "answer": "Blue"}
  ]`;

  try {
    const result = await model.generateContent(prompt);
    let text = result.response.text();
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("No JSON found");
    const questions = JSON.parse(jsonMatch[0]);
    res.json(questions);
  } catch (error) {
    res.json([{ question: `Have you reviewed the concept: "${step.substring(0, 30)}..."?`, options: ["Yes", "No"], answer: "Yes" }]);
  }
});

app.get('/resources', async (req, res) => {
  const { subject, level, topic } = req.query;
  if (!topic) return res.json([]);
  
  const modelName = MODEL_POOL[0] || "gemini-1.5-flash";

  try {
    const model = genAI.getGenerativeModel({ model: modelName, tools: [{ googleSearch: {} }] });
    const prompt = `Find 3 real, educational URLs to help a Nigerian ${level} student learn about "${topic}" in ${subject}. Search the web and return the actual links you find.`;
    const result = await model.generateContent(prompt);
    const sources = extractGroundingSources(result.response.candidates[0].groundingMetadata);
    
    const formattedResources = sources.slice(0, 3).map(s => ({
      title: s.title,
      url: s.url,
      reason: "Found via Google Search"
    }));

    res.json(formattedResources);
  } catch (error) {
    const searchQuery = encodeURIComponent(`${topic} ${subject} ${level} Nigeria curriculum tutorial`);
    res.json([{ title: `Search web for: ${topic}`, url: `https://www.google.com/search?q=${searchQuery}`, reason: "Find specific tutorials for this topic." }]);
  }
});

app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));