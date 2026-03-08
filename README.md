# FLOW//SCAN — PostScanner

Social intelligence layer for investment commentary. Scans X/Twitter, Substack, and Reddit for posts about any ticker or topic, then drafts tailored comments based on your investing style and current positions.

## Features

- 🔍 Scan X, Substack, Reddit simultaneously
- ⏱ Configurable time range (7–90 days)
- ✎ Click-to-edit generated comments inline
- ⟳ Generate alternative comment per post
- 📋 One-click copy per comment
- ↓ Export full results as CSV

## Setup

### Local development

```bash
npm install
cp .env.example .env.local
# Add your Anthropic API key to .env.local
npm run dev
```

### Environment variables

| Variable | Description |
|---|---|
| `VITE_ANTHROPIC_API_KEY` | Your Anthropic API key (get it at console.anthropic.com) |

## Deploy to Vercel

1. Push this repo to GitHub
2. Import the repo in [vercel.com](https://vercel.com)
3. Add `VITE_ANTHROPIC_API_KEY` in Project Settings → Environment Variables
4. Deploy

## Tech stack

- React 18 + Vite
- Claude claude-sonnet-4-20250514 with web search tool
- Zero backend — runs entirely in the browser
