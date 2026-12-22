# StudyGuide

An AI study companion for Nigerian secondary-school students (JSS1–SSS3). Choose a subject, class, and syllabus topic, and StudyGuide builds a five-step learning path, finds study resources and videos, tutors you through each step, and checks your work before you move on.

## Features

### Dashboard
- Create a lesson by choosing one of 16 subjects, a class level (JSS1–JSS3 or SSS1–SSS3), and a syllabus topic.
- Running totals for saved lessons, steps completed, reviews passed, lessons completed, and the current class.
- "Continue learning" card that resumes the lesson you last worked on.
- Saved Lessons library, searchable by topic, subject, or class; each card shows progress and can be opened or removed.
- Progress by lesson, with completion based on steps finished.
- Class-specific topic suggestions (e.g. "Spreadsheet formulas" for Computer Studies, "Photosynthesis" for Basic Science).

### My Lessons
- A five-step roadmap generated for the exact subject, class, and topic.
- Steps unlock in order: completed steps are ticked, the current step is highlighted, and later steps are locked.
- Curated web resources for the topic, selected for the student's class and the Nigerian school curriculum.
- A YouTube search for the lesson, plus a print/save-as-PDF button for the roadmap.
- A three-question knowledge check at the end of each step. The drill must be passed in full before the next step unlocks; repeated or duplicate questions are rejected and the drill can be retried.
- Direct hand-off to the AI Tutor from any step.

### AI Tutor
- Context-aware chat that knows the current subject, class, topic, and lesson step.
- Markdown-formatted answers with "Helpful sources" links from web-grounded search.
- A hint ladder capped at four hints, so hints stay useful without giving the whole answer away.
- Ready-made prompts: explain it simply, give an example, or give a practice question.
- Voice input through the microphone (Deepgram transcription) and "Read aloud" playback of tutor replies using the browser's speech synthesis.
- Inline YouTube video search, with videos playable inside the chat.
- "Submit work" jumps straight to the compulsory review for the current step.

### Review Work
- Every step has a compulsory written review: explain the concept in your own words or submit your completed attempt.
- The AI reviewer assesses the attempt against the current step, gives concise feedback, and does not hand over the complete answer.
- A failed attempt can be corrected and resubmitted; a pass unlocks the step drill.
- Voice input and read-aloud are available here too.

### Video Lessons
- Search for videos by subject, class, and topic.
- Results are matched to the class and syllabus. YouTube API results use safe search and embeddable-only filtering.
- Privacy-enhanced player using `youtube-nocookie.com`, plus a link to open the video on YouTube.
- If the primary search finds nothing, StudyGuide retries with YouTube spelling suggestions and simpler queries, then falls back to Gemini-grounded search and, finally, direct YouTube search links.
- Topic typos are handled automatically (e.g. "copumter" → "computer").

### Exam Practice (WAEC / NECO)
- Free. Choose exam, subject, 10 or 20 questions, and an optional topic.
- AI-generated SSCE-style objective questions (`POST /exam-questions`); each question is validated before it is shown.
- Submit to see your score, the correct answers and a short explanation for each question.

### Help
- A built-in quick-start guide covering lesson creation, the learning path, and review, plus tips on writing good topics and using AI material responsibly.

### General
- Responsive layout with a collapsible mobile navigation.
- Keyboard- and screen-reader-friendly controls, with status messages announced via ARIA live regions.
- No accounts or sign-up: lessons, progress, review results, and chat history are stored in the browser on the device.

## Models used for each task

| Task | Primary model | Fallback |
| --- | --- | --- |
| Lesson plan (five steps) | Gemini with Google Search grounding | DeepSeek `deepseek-flash` |
| AI Tutor chat and hints | Gemini with Google Search grounding | DeepSeek `deepseek-flash` |
| Compulsory review | Gemini with structured JSON output | DeepSeek `deepseek-flash` (JSON mode) |
| Knowledge-check drill | Gemini (8s per attempt, 24s total) | DeepSeek `deepseek-flash`, then a built-in template drill |
| Topic resources | Gemini with Google Search grounding | Google search link for the topic |
| Video search | YouTube Data API v3 (`search`, 8 results) | Gemini grounded search, then YouTube search suggestions |
| Voice transcription | Deepgram `nova-3` (`smart_format`) | — (voice input reports an error) |
| Read aloud | Browser `SpeechSynthesis` (prefers a female English voice) | — |

### Gemini model selection

Gemini model names are discovered at runtime from the provider's model list. Gemini Flash models are tried first, then Pro, then other text models; 2.5-series models are ranked last because they fail for newly created keys. Every configured Gemini key is tried against every model in that order. If discovery fails, the server defaults to `gemini-1.5-flash`, `gemini-1.5-pro`, and `gemini-pro`.

### Provider summary

- **Google Gemini** — lesson plans, tutor chat, reviews, drills, resources, and the video-search fallback. At least one key is required for resource recommendations.
- **DeepSeek** (`deepseek-flash`, reasoning disabled) — fallback for lesson plans, chat, reviews, and drills.
- **Deepgram** (`nova-3`) — microphone transcription, called server-side only.
- **YouTube Data API v3** — video search when a key is configured.
- **Browser speech synthesis** — read-aloud playback; no external service.

## Getting started

Requires Node.js 22.19 or newer.

```bash
npm install
node server.js
```

Open <http://localhost:3001>. Set `PORT` in the environment to use a different port.

## Configure AI providers

Create a `.env` file in the project root and add your provider keys. A starter file is included — copy it and fill in your keys:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEYS=first_gemini_key,second_gemini_key
DEEPSEEK_API_KEYS=first_deepseek_key,second_deepseek_key
DEEPGRAM_API_KEYS=first_deepgram_key,second_deepgram_key
YOUTUBE_API_KEYS=first_youtube_key,second_youtube_key
```

Keys are comma-separated and tried in order, moving to the next key only when a request fails. The single-key variables `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `DEEPGRAM_API_KEY`, and `YOUTUBE_API_KEY` are also supported.

Keep all keys in the server-side `.env` file. Never add them to files in `public/` or commit real keys.

## Project structure

```
server.js          Express server, AI provider routing, and API routes
public/
  index.html       Dashboard (lesson builder, progress, saved lessons)
  roadmap.html     My Lessons (steps, resources, drills)
  tutor.html       AI Tutor chat
  review.html      Compulsory step review
  videos.html      Video Lessons search and player
  exam.html        WAEC / NECO exam practice
  help.html        How-to guide
  app.js           Client-side state, rendering, and API calls
  styles.css       Application styles
  vendor/          Self-hosted marked.js for Markdown rendering
```

## API routes

| Route | Purpose | Models used |
| --- | --- | --- |
| `POST /chat` | Lesson plans, tutor chat, hints, and review attempts | Gemini (grounded) → DeepSeek `deepseek-flash` |
| `POST /transcribe` | Audio → text | Deepgram `nova-3` |
| `POST /drill` | Three-question knowledge check for a step | Gemini → DeepSeek `deepseek-flash` → built-in drill |
| `GET /resources` | Topic resources | Gemini grounded search → Google search link |
| `GET /video-search` | YouTube video search with layered fallbacks | YouTube Data API v3 → Gemini grounded search → YouTube search links |
