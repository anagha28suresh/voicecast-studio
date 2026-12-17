# VoiceCast Studio

VoiceCast turns a spoken idea into a podcast draft you can shape and listen to. Speak or type an idea, explore related angles, generate a script, edit it by typing or voice, choose a browser narrator, add your own background audio for a preview, and save episodes to PostgreSQL.

## What works in this MVP

- Browser speech recognition for dictating an idea and voice-editing instructions (Chrome or Edge recommended).
- Related topic suggestions and podcast-script generation through a configurable OpenAI-compatible chat-completions API.
- A clearly labelled sample mode when no AI provider is configured, so the interface can be tried without an API key.
- Editable title and script, natural-language revisions, browser text-to-speech playback, and user-supplied soundtrack preview.
- PostgreSQL episode library with save, reopen, and delete.
- Angular frontend and ASP.NET Core API, with no API keys stored in the browser or repository.

The uploaded soundtrack remains in the browser. The current preview plays speech and soundtrack together but does not export a mixed audio file.

## Prerequisites

- .NET 10 SDK
- Node.js 22+ and npm
- Docker Compose, or a PostgreSQL 16 database
- Chrome or Edge for microphone dictation and speech playback

## Run locally

In PowerShell, from the repository root:

```powershell
$env:VOICECAST_DB_PASSWORD = "choose-a-local-password"
docker compose -f .\voicecast-studio\docker-compose.yml up -d postgres

$env:ConnectionStrings__VoiceCastDatabase = "Host=localhost;Port=5434;Database=voicecast;Username=voicecast;Password=$env:VOICECAST_DB_PASSWORD"
dotnet run --project .\voicecast-studio\backend\VoiceCast.Api --urls http://localhost:5200
```

In a second terminal:

```powershell
Set-Location .\voicecast-studio\frontend
npm install
npm start
```

Open <http://localhost:4301>. The API health check is at <http://localhost:5200/health>. Without AI configuration, generation and editing use sample logic and the UI displays a Preview mode notice. The API can also start without PostgreSQL for a quick preview; in that case, saved episodes are held in memory and disappear when the API restarts.

## Install on a phone

The Angular frontend is an installable Progressive Web App (PWA). Build it with `npm run build` and deploy the contents of `frontend/dist/voicecast-studio/browser` to an HTTPS website. Before building for deployment, set `apiBaseUrl` in `frontend/src/assets/runtime-config.js` to the public HTTPS origin of the API. Configure the API's `Cors__AllowedOrigins` setting to the exact frontend origin (for example, `https://voicecast.example.com`).

On Android, open the deployed URL in Chrome and choose **Install app**. On iPhone, open it in Safari, tap **Share**, then **Add to Home Screen**. The service worker caches the app shell; podcast generation and episode storage still require the API and an internet connection. Browser speech input and voices vary by device and browser.

The GitHub Pages build runs a client-only sample mode: draft generation and edits are examples, and saved episodes stay in that browser's local storage. It does not expose or call the API. Configure a secured, hosted API separately for real AI generation and shared database storage.

This is still a portfolio MVP without sign-in, user isolation, or rate limits. Do not expose a production API or database publicly until those protections and appropriate data-retention controls are in place.

## Enable real AI generation

Configure an OpenAI-compatible chat-completions provider in the backend process environment. Never put the key in Angular code or commit it:

```powershell
$env:AI__ApiKey = "your-provider-key"
$env:AI__BaseUrl = "https://api.openai.com/v1"
$env:AI__Model = "gpt-4o-mini"
dotnet run --project .\voicecast-studio\backend\VoiceCast.Api --urls http://localhost:5200
```

The spoken transcript, idea, and script are sent to that configured provider when generating or revising. The provider returns topic suggestions and a script; it does not perform web research or verify facts. Review the script before sharing it.

## Privacy and release notes

- Voice input uses browser speech recognition; its transcription behavior depends on the browser. The app sends recognized text—not a raw microphone recording—to the configured API/provider.
- Episode ideas and scripts are stored in the local PostgreSQL database. The selected soundtrack file stays local to the browser.
- This is a local portfolio MVP without sign-in, user isolation, rate limits, or production deletion/retention controls. Do not expose it publicly until those are added.
- Use only audio you have rights to use. The current soundtrack control is a local preview feature, not an audio mixer/export pipeline.
- Store publishing requires mobile packaging, device testing, privacy disclosures, and app-store review; this folder is currently a responsive web app.
