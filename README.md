# StudyGuide

## Configure AI providers

Create a `.env` file in the project root and add your provider keys:

```env
GEMINI_API_KEYS=first_gemini_key,second_gemini_key
DEEPSEEK_API_KEYS=first_deepseek_key,second_deepseek_key
DEEPGRAM_API_KEYS=first_deepgram_key,second_deepgram_key
```

Keys are comma-separated and tried in order, moving to the next key only when a request fails. The single-key variables `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, and `DEEPGRAM_API_KEY` are also supported.

StudyGuide tries Gemini first and uses DeepSeek when Gemini fails to generate or validate a lesson, tutor response, or drill. Resource recommendations use Gemini's Google Search grounding and require at least one Gemini key.

The Tutor uses Deepgram for microphone transcription and your browser's built-in speech synthesis to read tutor responses aloud. Deepgram keys are used only by the server.

Keep all keys in the server-side `.env` file. Never add them to files in `public/` or commit real keys.