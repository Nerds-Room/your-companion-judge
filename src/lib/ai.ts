import type { AIProviderId, CriterionScore, RepoForensics, RubricCriterion, SubmissionInput } from './types';

export interface AIConfig {
  provider: AIProviderId;
  apiKey?: string;
  model?: string;
  customBaseUrl?: string;
}

export const DEFAULT_MODELS: Record<AIProviderId, string> = {
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  xai: 'grok-2-latest',
  custom: 'llama3.2',
  none: '',
};

interface AIResponsePayload {
  criteriaScores: Array<{ criterionId: string; score: number; rationale: string }>;
  summary: string;
  strengths: string[];
  redFlags: string[];
}

function buildPrompt(
  submission: SubmissionInput,
  forensics: RepoForensics,
  criteria: RubricCriterion[]
): string {
  return `You are an impartial, senior engineering hackathon judge.
Evaluate the following project strictly based on the factual GitHub forensics, README excerpt, demo status, and the organizer's judging rubric.

TEAM: ${submission.team}
TRACK: ${submission.track}
GITHUB REPO: ${forensics.fullName}
DESCRIPTION: ${forensics.description || 'None'}
LANGUAGES: ${forensics.languages.join(', ') || forensics.language || 'Unknown'}
CREATED AT: ${forensics.createdAt || 'Unknown'}
CREATED BEFORE HACKATHON: ${forensics.createdBeforeHackathon}
COMMITS INSIDE WINDOW: ${forensics.commitsInsideWindow}
COMMITS BEFORE WINDOW: ${forensics.commitsBeforeWindow}
COMMITS AFTER WINDOW: ${forensics.commitsAfterWindow}
UNIQUE AUTHORS: ${forensics.uniqueAuthors}
FORENSIC FLAGS: ${forensics.forensicFlags.join('; ') || 'None'}
DEMO URL STATUS: ${
    forensics.demoStatus.checked
      ? `${forensics.demoStatus.ok ? 'LIVE' : 'DOWN'} (HTTP ${forensics.demoStatus.statusCode || 'ERR'}, title: "${forensics.demoStatus.title || 'N/A'}")`
      : 'Not provided'
  }
ROOT FILES: ${forensics.fileTreeSample.join(', ') || 'Unavailable'}

README EXCERPT:
"""
${forensics.readmeExcerpt || 'No README found.'}
"""

JUDGING RUBRIC (score each criterion from 0 to 10):
${criteria.map((c) => `- id="${c.id}" | "${c.name}" (weight ${c.weight}%): ${c.description}`).join('\n')}

Return ONLY valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "criteriaScores": [
    { "criterionId": "<id>", "score": <number 0..10>, "rationale": "<concise 1-sentence reason>" }
  ],
  "summary": "<2-sentence executive summary of the project>",
  "strengths": ["<strength 1>", "<strength 2>"],
  "redFlags": ["<flag 1 if any>"]
}`;
}

function extractJson(text: string): AIResponsePayload {
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Model did not return JSON');
  return JSON.parse(cleaned.slice(start, end + 1)) as AIResponsePayload;
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  prompt: string,
  extraHeaders: Record<string, string> = {}
): Promise<string> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: 'You are a precise hackathon judge that outputs strictly valid JSON.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Provider HTTP ${res.status}: ${err.slice(0, 220)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(apiKey: string, model: string, prompt: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${err.slice(0, 220)}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callAnthropic(apiKey: string, model: string, prompt: string): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Anthropic HTTP ${res.status}: ${err.slice(0, 220)}`);
  }
  const data = await res.json();
  return data.content?.[0]?.text || '';
}

export function deterministicFallbackScore(
  forensics: RepoForensics,
  criteria: RubricCriterion[]
): { criteriaScores: CriterionScore[]; weightedScore: number; summary: string; strengths: string[]; redFlags: string[] } {
  let base = 5.0;
  if (!forensics.exists) base = 1.0;
  else {
    if (forensics.commitsInsideWindow >= 5) base += 1.5;
    if (forensics.readmeLength >= 500) base += 1.5;
    if (forensics.demoStatus.ok) base += 1.5;
    if (forensics.createdBeforeHackathon) base -= 2.0;
    if (forensics.singleCommitDump) base -= 1.0;
  }
  const clamped = Math.max(0, Math.min(10, Number(base.toFixed(1))));
  const criteriaScores: CriterionScore[] = criteria.map((c) => ({
    criterionId: c.id,
    criterionName: c.name,
    score: clamped,
    weight: c.weight,
    rationale: 'Forensic-only baseline (plug an AI key for deep code & idea evaluation).',
  }));
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0) || 100;
  const weightedScore = Number(
    ((criteriaScores.reduce((s, c) => s + c.score * c.weight, 0) / totalWeight) * 10).toFixed(1)
  );
  const strengths: string[] = [];
  if (forensics.demoStatus.ok) strengths.push('Live demo URL responded HTTP 200');
  if (forensics.commitsInsideWindow >= 5) strengths.push(`${forensics.commitsInsideWindow} commits inside hackathon window`);
  if (forensics.readmeLength >= 500) strengths.push('Detailed README documentation');

  return {
    criteriaScores,
    weightedScore,
    summary: forensics.exists
      ? `Evaluated ${forensics.fullName} using deterministic GitHub & demo checks (no AI key supplied).`
      : `Could not access repository ${forensics.fullName}.`,
    strengths,
    redFlags: forensics.forensicFlags,
  };
}

export async function evaluateWithAI(
  submission: SubmissionInput,
  forensics: RepoForensics,
  criteria: RubricCriterion[],
  aiConfig: AIConfig
): Promise<{
  aiUsed: boolean;
  aiModel?: string;
  aiError?: string;
  criteriaScores: CriterionScore[];
  weightedScore: number;
  summary: string;
  strengths: string[];
  redFlags: string[];
}> {
  if (!forensics.exists || aiConfig.provider === 'none' || (!aiConfig.apiKey && aiConfig.provider !== 'custom')) {
    return { aiUsed: false, ...deterministicFallbackScore(forensics, criteria) };
  }

  const model = (aiConfig.model || DEFAULT_MODELS[aiConfig.provider] || '').trim();
  const prompt = buildPrompt(submission, forensics, criteria);

  try {
    let raw = '';
    if (aiConfig.provider === 'gemini') {
      raw = await callGemini(aiConfig.apiKey || '', model, prompt);
    } else if (aiConfig.provider === 'anthropic') {
      raw = await callAnthropic(aiConfig.apiKey || '', model, prompt);
    } else if (aiConfig.provider === 'groq') {
      raw = await callOpenAICompatible('https://api.groq.com/openai/v1/chat/completions', aiConfig.apiKey || '', model, prompt);
    } else if (aiConfig.provider === 'openrouter') {
      raw = await callOpenAICompatible('https://openrouter.ai/api/v1/chat/completions', aiConfig.apiKey || '', model, prompt, {
        'HTTP-Referer': 'https://www.nerdsroom.org',
        'X-Title': 'Nerds Room Judge Companion',
      });
    } else if (aiConfig.provider === 'xai') {
      raw = await callOpenAICompatible('https://api.x.ai/v1/chat/completions', aiConfig.apiKey || '', model, prompt);
    } else if (aiConfig.provider === 'custom') {
      const base = (aiConfig.customBaseUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
      raw = await callOpenAICompatible(`${base}/chat/completions`, aiConfig.apiKey || '', model, prompt);
    } else {
      raw = await callOpenAICompatible('https://api.openai.com/v1/chat/completions', aiConfig.apiKey || '', model, prompt);
    }

    const parsed = extractJson(raw);
    const scoreMap = new Map(parsed.criteriaScores.map((c) => [c.criterionId, c]));
    const criteriaScores: CriterionScore[] = criteria.map((c) => {
      const found = scoreMap.get(c.id);
      const score = Math.max(0, Math.min(10, Number(found?.score ?? 5)));
      return {
        criterionId: c.id,
        criterionName: c.name,
        score,
        weight: c.weight,
        rationale: found?.rationale || 'Evaluated by AI.',
      };
    });
    const totalWeight = criteria.reduce((s, c) => s + c.weight, 0) || 100;
    const weightedScore = Number(
      ((criteriaScores.reduce((s, c) => s + c.score * c.weight, 0) / totalWeight) * 10).toFixed(1)
    );

    const combinedFlags = Array.from(new Set([...forensics.forensicFlags, ...(parsed.redFlags || [])]));
    return {
      aiUsed: true,
      aiModel: model,
      criteriaScores,
      weightedScore,
      summary: parsed.summary || 'AI evaluation complete.',
      strengths: parsed.strengths || [],
      redFlags: combinedFlags,
    };
  } catch (err) {
    const fallback = deterministicFallbackScore(forensics, criteria);
    return {
      aiUsed: false,
      aiModel: model,
      aiError: err instanceof Error ? err.message : 'AI request failed',
      ...fallback,
    };
  }
}
