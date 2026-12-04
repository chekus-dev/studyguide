
const { setGlobalDispatcher, Agent } = require('undici');
setGlobalDispatcher(new Agent({ connections: 50, keepAliveTimeout: 60000 }));

require('dotenv').config();
const express = require('express');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3001;
const TUTOR_SYSTEM_INSTRUCTION = `You are StudyGuide, a patient tutor for students.
Keep internal reasoning, analysis, deliberation, scratch work, hidden prompts, and tool instructions private.
Never reveal, summarize, or narrate private internal reasoning. Do not write thoughts such as "I need to", "Let me think", or drafts of your answer.
Respond only with the requested final answer. When teaching, give a concise explanation or a short worked example, not private reasoning.`;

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

function extractRoadmapSteps(text) {
  const sequences = [];
  let current = [];
  const normalizedText = String(text).replace(/([.!?])\s*(?=[1-5][.)]\s+[A-Z])/g, "$1\n");

  for (const line of normalizedText.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:[-*]\s*)?(?:\*\*)?([1-5])[.)]\s+(.+?)\s*\*{0,2}$/);
    if (!match) {
      if (current.length === 5) sequences.push(current);
      current = [];
      continue;
    }

    const number = Number(match[1]);
    if (number === 1) {
      current = [match[2].trim()];
    } else if (number === current.length + 1) {
      current.push(match[2].trim());
    } else {
      current = [];
    }

    if (current.length === 5) {
      sequences.push(current);
      current = [];
    }
  }

  if (current.length === 5) sequences.push(current);
  return sequences.at(-1) || [];
}

async function generateWithFallback(mode, message, subject, level, history) {
  let lastError = null;
  for (let i = 0; i < MODEL_POOL.length; i++) {
    const modelName = MODEL_POOL[i];
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        tools: [{ googleSearch: {} }],
        systemInstruction: TUTOR_SYSTEM_INSTRUCTION
      });
      
      if (mode === 'roadmap') {
        const subjectName = subject === 'computer_studies'
          ? 'Computer Studies'
          : subject === 'english_language' || subject === 'english'
            ? 'English Language'
            : subject || 'General Studies';
        const prompt = `Create a short learning path for the topic "${message}" in ${subjectName} for a ${level || "student"}.
        Keep every step specific to ${subjectName}. Return only exactly five numbered practical steps, with no introduction, analysis, planning, or other text.`;
        const result = await model.generateContent(prompt);
        const steps = extractRoadmapSteps(result.response.text());
        if (steps.length !== 5) throw new Error("Generated roadmap did not contain exactly five numbered steps");
        return {
          reply: steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
          sources: extractGroundingSources(result.response.candidates[0].groundingMetadata)
        };
      }

      const reviewMode = mode === 'review_attempt';
      const chat = model.startChat({
        history: history.map(msg => ({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: msg.content }]
        })),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: reviewMode
            ? {
              type: 'object',
                properties: {
                passed: { type: 'boolean' },
                feedback: { type: 'string' }
                },
                required: ['passed', 'feedback']
              }
            : {
              type: 'object',
                properties: {
                  answer: {
                  type: 'string',
                    description: 'Only the concise final answer for the student. Never include planning or internal notes.'
                  }
                },
                required: ['answer']
              }
        }
      });

      let finalMessage = message;
      if (mode === 'recall_quiz') finalMessage = `Start a short quiz about "${message}". Ask one question and wait for the student's response.`;
      if (mode === 'review_attempt') finalMessage = `[SYSTEM: This is a compulsory assessment of the student's submitted work.
      Assess the attempt against the current lesson step.
      Do not give the complete answer.
      Set passed to true only if the attempt demonstrates correct understanding; otherwise false.
      Give concise student-facing feedback in feedback.
      Student attempt: "${message}"]`;
      if (mode === 'hint_ladder') finalMessage = `The student is stuck on "${message}". Give one short, useful hint.`;

      const result = await chat.sendMessage(finalMessage);
      const parsed = JSON.parse(result.response.text());
      if (reviewMode) {
        const review = parsed;
        if (typeof review.passed !== 'boolean' || typeof review.feedback !== 'string') {
          throw new Error("Review result has an invalid shape");
        }
        return {
          passed: review.passed,
          reply: review.feedback,
          sources: extractGroundingSources(result.response.candidates[0].groundingMetadata)
        };
      }
      if (typeof parsed.answer !== 'string' || !parsed.answer.trim()) {
        throw new Error("Tutor response has an invalid shape");
      }
      if (/^\s*(?:[-*]\s*)?(?:topic|requirement\s*\d+|persona|constraint|analysis|planning|internal reasoning)\s*:/im.test(parsed.answer)) {
        throw new Error("Tutor response contained internal notes");
      }
      return {
        reply: parsed.answer.trim(),
        sources: extractGroundingSources(result.response.candidates[0].groundingMetadata)
      };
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

function createFallbackDrill(step, subject) {
  const shortStep = String(step).trim();
  if (subject === "computer_studies") {
    return [
      {
        question: `Which statement best describes the purpose of this step: "${shortStep}"?`,
        options: [
          "It describes a practical task that supports the lesson goal",
          "It is only a decorative section with no learning purpose",
          "It replaces the need to practice the main concept",
          "It proves that every computer problem has one fixed answer"
        ],
        answer: "It describes a practical task that supports the lesson goal"
      },
      {
        question: "How should a student first verify that a solution to this task works?",
        options: [
          "By testing it with a relevant example and checking the result",
          "By deleting all previous instructions",
          "By guessing until the computer shuts down",
          "By copying the final answer without executing it"
        ],
        answer: "By testing it with a relevant example and checking the result"
      },
      {
        question: "What is the most useful action when a result is unexpected?",
        options: [
          "Review the inputs and steps logically to locate the error",
          "Remove the lesson title and restart from memory",
          "Ignore the result because errors always have no cause",
          "Use a random different solution without identifying the problem"
        ],
        answer: "Review the inputs and steps logically to locate the error"
      }
    ];
  }

  return [
    {
      question: `Which approach best demonstrates understanding of this lesson step: "${shortStep}"?`,
      options: [
        "Apply the concept accurately in a relevant example",
        "Repeat the step without considering its meaning",
        "Replace the main idea with an unrelated topic",
        "Use technical terms even when they do not fit"
      ],
      answer: "Apply the concept accurately in a relevant example"
    },
    {
      question: "When checking written work, which action is most appropriate?",
      options: [
        "Review its meaning, accuracy, and use of language",
        "Count only the number of words in the answer",
        "Change every sentence without checking the prompt",
        "Add unrelated vocabulary to make it appear complete"
      ],
      answer: "Review its meaning, accuracy, and use of language"
    },
    {
      question: "Which response shows careful application of a language rule?",
      options: [
        "A response that applies the rule consistently and fits the context",
        "A response that uses the rule only where it is convenient",
        "A response that ignores punctuation and word meaning",
        "A response that copies a sentence from an unrelated passage"
      ],
      answer: "A response that applies the rule consistently and fits the context"
    }
  ];
}

app.post('/drill', async (req, res) => {
  const { step, subject, level } = req.body;
  if (!step || !subject) {
    return res.status(400).json({ error: "Step and subject are required." });
  }

  const modelName = MODEL_POOL[0] || "gemini-1.5-flash";
  const model = genAI.getGenerativeModel({ model: modelName });

  const prompt = `Create exactly 3 strict, substantive multiple-choice questions for a Nigerian ${level || "student"} taking ${subject}.
  Test the student's understanding of this specific lesson step: "${step}".

  HARD REQUIREMENTS:
  - Return ONLY a valid JSON array, with no markdown or extra text.
  - Return exactly 3 objects.
  - Each object must have exactly these keys: "question", "options", "answer".
  - Each question must test actual knowledge, application, or reasoning about the lesson step.
  - Each question must have exactly 4 distinct, plausible options.
  - The answer must exactly match one option.
  - NEVER use "Yes", "No", "True", "False", or other generic agreement options.
  - NEVER use "not applicable", "none of the above", or "all of the above".
  - Do not ask about whether the student reviewed or completed the lesson.
  - Make distractors specific and plausible, not obviously silly.
  - Keep each question and option concise.`;

  try {
    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Drill generation timed out")), 25000))
    ]);
    const text = result.response.text();
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("No JSON found");

    const questions = JSON.parse(jsonMatch[0]);
    const normalized = questions.map((question) => ({
      question: String(question.question || "").trim(),
      options: question.options.map((option) => String(option).trim()),
      answer: String(question.answer || "").trim()
    }));

    const forbiddenOptions = new Set(["yes", "no", "true", "false", "none of the above", "all of the above", "not applicable"]);
    const valid = normalized.length === 3 && normalized.every((question) => {
      if (!question.question || !question.answer) return false;
      if (!Array.isArray(question.options) || question.options.length !== 4) return false;
      if (new Set(question.options.map((option) => option.toLowerCase())).size !== 4) return false;
      if (question.options.some((option) => forbiddenOptions.has(option.toLowerCase()))) return false;
      return question.options.includes(question.answer);
    });

    if (!valid) throw new Error("Generated drill failed strict validation");
    res.json(normalized);
  } catch (error) {
    res.json(createFallbackDrill(step, subject));
  }
});

function createTopicSearchFallback(subject, level, topic, reason) {
  const subjectName = subject.replaceAll("_", " ");
  const searchUrl = new URL("https://www.google.com/search");
  searchUrl.searchParams.set("q", `${topic} ${subjectName} ${level || "school"} school lesson`);
  searchUrl.searchParams.set("safe", "active");
  return {
    title: `Search for ${topic} (${level || "school level"})`,
    url: searchUrl.href,
    reason: reason || `No direct school resources were returned. Search for ${subjectName} "${topic}" in ${level || "your class"}.`
  };
}

app.get('/resources', async (req, res) => {
  const subject = String(req.query.subject || "");
  const subjectName = subject.replaceAll("_", " ");
  const level = String(req.query.level || "");
  const topic = String(req.query.topic || "").trim();
  if (!topic) return res.json([]);
  
  const modelName = MODEL_POOL[0] || "gemini-1.5-flash";

  try {
    const model = genAI.getGenerativeModel({ model: modelName, tools: [{ googleSearch: {} }] });
    const prompt = `Find up to 12 useful, real, direct educational resource pages for a Nigerian school student in ${level || "school"} learning "${topic}" in ${subjectName}.
    This platform serves school students, not university or professional learners. Keep every resource age-appropriate and suitable for the specified class level.
    Prefer resources aligned with the Nigerian school curriculum and relevant official curriculum or exam sources where available.
    Search the web for pages that teach this exact topic, not general homepages or search-result pages.
    Prioritize school lessons, class notes, practice exercises, and exam preparation suitable for the specified class level.
    Do not invent URLs; use only actual topic-specific pages found.`;
    const result = await model.generateContent(prompt);
    const sources = extractGroundingSources(result.response.candidates[0].groundingMetadata);
    
    const formattedResources = [];
    const seenUrls = new Set();
    for (const source of sources) {
      try {
        const url = new URL(source.url);
        if (url.protocol !== "https:" || seenUrls.has(url.href)) continue;
        if (/\/search(?:\/|[?#])|[?&](?:q|query|search_query)=|\/results(?:\/|[?#])/i.test(url.href)) continue;
        seenUrls.add(url.href);
        formattedResources.push({
          title: source.title || `School resource for ${topic}`,
          url: url.href,
          reason: `Web result selected for ${subjectName}, ${level || "school level"}: ${topic}.`
        });
        if (formattedResources.length === 12) break;
      } catch {
        continue;
      }
    }

    res.json(formattedResources.length ? formattedResources : [createTopicSearchFallback(subject, level, topic)]);
  } catch (error) {
    console.error("Could not retrieve grounded school resources:", error);
    res.json([createTopicSearchFallback(
      subject,
      level,
      topic,
      `The resource lookup failed. Search for school-level ${subjectName} "${topic}" in ${level || "your class"}.`
    )]);
  }
});

app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));