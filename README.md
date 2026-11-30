# ExplAIn audio walks

[Open the live MVP](https://explain-chicago-walks.anranga95.workers.dev/). Start a recorded UChicago tour or build a personalized walk with nearby landmarks, cited stories, and ElevenLabs narration.

## Local development

Run `npm ci` and `npm run dev`. For live research and speech, set `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` in a local `.dev.vars` file. Recorded campus tours include their audio and word timings.

Run `npm test` and `npm run build` to verify changes. The app uses Vite, Cloudflare Workers, and Durable Objects.
