<div align="center">

# Your Companion Judge

**Open-source AI Hackathon Judging Companion by [Nerds Room](https://www.nerdsroom.org)**  
GitHub repo forensics · Live demo health checks · Bring-Your-Own-AI (BYOK) rubric scoring

[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](./LICENSE)
[![NWoC '27](https://img.shields.io/badge/NWoC-'27-2563EB?style=for-the-badge)](https://github.com/Nerds-Room/nwoc-2027)
[![Deploy with Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNerds-Room%2Fyour-companion-judge)
[![Deploy to Netlify](https://img.shields.io/badge/Deploy-Netlify-00C7B7?style=for-the-badge&logo=netlify&logoColor=white)](https://app.netlify.com/start/deploy?repository=https://github.com/Nerds-Room/your-companion-judge)

</div>

---

## Why Your Companion Judge?

Hackathon organizers, mentors, and judges waste hours manually opening hundreds of GitHub repos, checking whether a project was pre-built before the hackathon, testing broken demo links, and writing rubric feedback.

**Your Companion Judge v1** is a **100% stateless, zero-database** Next.js Control Panel anyone - including **student clubs, NGOs, civic hackathons, and community organizers** - can deploy for free on Netlify or Vercel.

## Features (v1)
- **GitHub Repo Forensics (Zero AI required):**
  - Checks `created_at` against your hackathon start time (flags pre-built repos)
  - Counts commits **inside**, **before**, and **after** the hackathon window
  - Flags single-commit dumps, missing READMEs, and unique contributor count
- **Live Demo URL Health Check:** Verifies HTTP status, latency, and page title
- **Plug Your Own AI Brain (BYOK):**
  - Free-tier friendly: **Google Gemini**, **Groq**, **OpenRouter (`:free` models)**, **Ollama / LM Studio (local)**
  - Frontier models: **OpenAI (ChatGPT)**, **Anthropic (Claude)**, **xAI (Grok)**
  - Deterministic **Forensic-Only** mode if no AI key is provided
- **Custom Rubric & Human Override:** Edit criteria/weights, adjust final scores manually, and export ranked results to CSV.
- **Cross-Repo Memory (v2 Optional Add-on via [Cognee](https://github.com/topoteretes/cognee)):** Sync all evaluated repos into an Apache-2.0 knowledge graph and ask cross-repo questions across every submission.

## Quick Start

```bash
git clone https://github.com/Nerds-Room/your-companion-judge.git
cd your-companion-judge
npm install
npm run dev
```
Open `http://localhost:3000`.

### Optional: Enable Cross-Repo Memory (Cognee Sidecar)
No Cognee account or paid plan is required. Run the optional Python sidecar in a second terminal:

```bash
cd cognee-service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
Or via Docker Compose: `cd cognee-service && docker compose up --build`.

## Public Welfare & Open Source
Released under the **MIT License**. Free for student communities, non-profits, universities, and public-welfare hackathons to use, customize, and self-host.
