'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ExternalLink,
  GitCommit,
  Globe,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AIProviderId, EvaluationResult, RubricCriterion, SubmissionInput } from '@/lib/types';

const PROVIDER_META: Record<
  AIProviderId,
  { label: string; badge: string; defaultModel: string; hint: string }
> = {
  gemini: {
    label: 'Google Gemini',
    badge: 'Free Tier',
    defaultModel: 'gemini-2.5-flash',
    hint: 'Free key from Google AI Studio (aistudio.google.com) - huge context window.',
  },
  groq: {
    label: 'Groq (Llama / DeepSeek)',
    badge: 'Free Tier',
    defaultModel: 'llama-3.3-70b-versatile',
    hint: 'Ultra-fast free tier at console.groq.com.',
  },
  openrouter: {
    label: 'OpenRouter',
    badge: 'Free & Paid',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    hint: '1 key for 100+ models including :free open-weight models (openrouter.ai).',
  },
  openai: {
    label: 'OpenAI (ChatGPT)',
    badge: 'Paid',
    defaultModel: 'gpt-4o-mini',
    hint: 'Use gpt-4o-mini or gpt-4o from platform.openai.com.',
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    badge: 'Paid',
    defaultModel: 'claude-3-5-sonnet-latest',
    hint: 'Great code reasoning via console.anthropic.com.',
  },
  xai: {
    label: 'xAI (Grok)',
    badge: 'Paid',
    defaultModel: 'grok-2-latest',
    hint: 'Grok API key from console.x.ai.',
  },
  custom: {
    label: 'Custom / Local (Ollama, LM Studio)',
    badge: 'Free Local',
    defaultModel: 'llama3.2',
    hint: 'Point to any OpenAI-compatible endpoint (e.g. http://localhost:11434/v1).',
  },
  none: {
    label: 'Forensics Only (No AI Key)',
    badge: '₹0 Instant',
    defaultModel: '',
    hint: 'Scores purely on GitHub creation date, commits in window, README & demo uptime.',
  },
};

const DEFAULT_CRITERIA: RubricCriterion[] = [
  { id: 'innovation', name: 'Innovation & Problem Fit', description: 'Originality and clarity of the problem solved', weight: 30 },
  { id: 'tech', name: 'Technical Depth & Code Quality', description: 'Architecture, cleanliness, tests, and real engineering effort', weight: 30 },
  { id: 'demo', name: 'Completeness & Live Demo', description: 'Working prototype, live demo availability, and UX polish', weight: 25 },
  { id: 'docs', name: 'Docs & Open Source Readiness', description: 'README setup instructions, license, and reproducibility', weight: 15 },
];

const SAMPLE_TEAMS: SubmissionInput[] = [
  {
    id: 'sample-1',
    team: 'Nerds Room NWoC Hub',
    track: 'Open Source',
    repoUrl: 'https://github.com/Nerds-Room/nwoc-2027',
    demoUrl: 'https://www.nerdsroom.org',
  },
  {
    id: 'sample-2',
    team: 'Next.js Starter Reference',
    track: 'Web & AI',
    repoUrl: 'https://github.com/vercel/next.js',
    demoUrl: 'https://nextjs.org',
  },
];

function parseCsvText(csv: string): SubmissionInput[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: SubmissionInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /team/i.test(cols[0]) && /repo/i.test(cols[1] || '')) continue;
    if (!cols[1]) continue;
    rows.push({
      id: `csv-${Date.now()}-${i}`,
      team: cols[0] || `Team ${i + 1}`,
      repoUrl: cols[1],
      demoUrl: cols[2] || '',
      track: cols[3] || 'General',
    });
  }
  return rows;
}

export default function JudgeCompanionPage() {
  const [hackathonStart, setHackathonStart] = useState('2027-01-16T10:00');
  const [hackathonEnd, setHackathonEnd] = useState('2027-01-30T23:59');
  const [criteria, setCriteria] = useState<RubricCriterion[]>(DEFAULT_CRITERIA);

  const [provider, setProvider] = useState<AIProviderId>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(PROVIDER_META.gemini.defaultModel);
  const [customBaseUrl, setCustomBaseUrl] = useState('http://localhost:11434/v1');
  const [githubToken, setGithubToken] = useState('');

  const [submissions, setSubmissions] = useState<SubmissionInput[]>(SAMPLE_TEAMS);
  const [newTeam, setNewTeam] = useState('');
  const [newTrack, setNewTrack] = useState('General');
  const [newRepo, setNewRepo] = useState('');
  const [newDemo, setNewDemo] = useState('');
  const [csvInput, setCsvInput] = useState('');
  const [showCsvBox, setShowCsvBox] = useState(false);

  const [results, setResults] = useState<EvaluationResult[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'evaluate' | 'cognee'>('evaluate');
  const [cogneeUrl, setCogneeUrl] = useState('http://localhost:8000');
  const [cogneeDataset, setCogneeDataset] = useState('hackathon_submissions');
  const [cogneeHealth, setCogneeHealth] = useState<{
    checked: boolean;
    ok: boolean;
    cogneeAvailable?: boolean;
    error?: string;
  }>({ checked: false, ok: false });
  const [cogneeSyncing, setCogneeSyncing] = useState(false);
  const [cogneeSyncedCount, setCogneeSyncedCount] = useState<number | null>(null);
  const [cogneeError, setCogneeError] = useState<string | null>(null);
  const [cogneeSearchType, setCogneeSearchType] = useState<'GRAPH_COMPLETION' | 'INSIGHTS' | 'CHUNKS'>(
    'GRAPH_COMPLETION'
  );
  const [cogneeQuestion, setCogneeQuestion] = useState('');
  const [cogneeQuerying, setCogneeQuerying] = useState(false);
  const [cogneeHistory, setCogneeHistory] = useState<
    Array<{ question: string; answer: string; searchType: string }>
  >([]);

  // Load saved BYOK keys from browser localStorage only
  useEffect(() => {
    try {
      const savedProv = localStorage.getItem('jc_provider') as AIProviderId | null;
      const savedKey = localStorage.getItem('jc_api_key');
      const savedGh = localStorage.getItem('jc_gh_token');
      const savedCognee = localStorage.getItem('jc_cognee_url');
      if (savedProv && PROVIDER_META[savedProv]) {
        setProvider(savedProv);
        setModel(PROVIDER_META[savedProv].defaultModel);
      }
      if (savedKey) setApiKey(savedKey);
      if (savedGh) setGithubToken(savedGh);
      if (savedCognee) setCogneeUrl(savedCognee);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleProviderChange = (next: AIProviderId) => {
    setProvider(next);
    setModel(PROVIDER_META[next].defaultModel);
    try {
      localStorage.setItem('jc_provider', next);
    } catch {}
  };

  const totalWeight = useMemo(() => criteria.reduce((sum, c) => sum + Number(c.weight || 0), 0), [criteria]);

  const rankedResults = useMemo(() => {
    return [...results].sort((a, b) => {
      const scoreA = a.judgeOverrideScore ?? a.weightedScore;
      const scoreB = b.judgeOverrideScore ?? b.weightedScore;
      return scoreB - scoreA;
    });
  }, [results]);

  const addSubmission = () => {
    if (!newRepo.trim()) return;
    setSubmissions((prev) => [
      ...prev,
      {
        id: `team-${Date.now()}`,
        team: newTeam.trim() || `Team ${prev.length + 1}`,
        track: newTrack.trim() || 'General',
        repoUrl: newRepo.trim(),
        demoUrl: newDemo.trim(),
      },
    ]);
    setNewTeam('');
    setNewRepo('');
    setNewDemo('');
  };

  const importCsv = () => {
    const parsed = parseCsvText(csvInput);
    if (parsed.length > 0) {
      setSubmissions(parsed);
      setCsvInput('');
      setShowCsvBox(false);
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseCsvText(text);
      if (parsed.length > 0) setSubmissions(parsed);
    };
    reader.readAsText(file);
  };

  const runEvaluations = async () => {
    if (submissions.length === 0) return;
    try {
      localStorage.setItem('jc_api_key', apiKey);
      localStorage.setItem('jc_gh_token', githubToken);
    } catch {}

    setRunning(true);
    setResults([]);
    setProgress({ done: 0, total: submissions.length });

    const startIso = new Date(hackathonStart).toISOString();
    const endIso = new Date(hackathonEnd).toISOString();

    for (let i = 0; i < submissions.length; i++) {
      const sub = submissions[i];
      try {
        const res = await fetch('/api/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            submission: sub,
            hackathonStart: startIso,
            hackathonEnd: endIso,
            criteria,
            aiConfig: { provider, apiKey, model, customBaseUrl },
            githubToken,
          }),
        });
        const data = (await res.json()) as EvaluationResult;
        if (res.ok) {
          setResults((prev) => [...prev, data]);
        }
      } catch {
        // continue with remaining teams
      }
      setProgress({ done: i + 1, total: submissions.length });
    }
    setRunning(false);
  };

  const updateOverrideScore = (id: string, val: string) => {
    const parsed = val === '' ? null : Math.max(0, Math.min(100, Number(val)));
    setResults((prev) =>
      prev.map((r) => (r.submission.id === id ? { ...r, judgeOverrideScore: Number.isNaN(parsed) ? null : parsed } : r))
    );
  };

  const exportCsv = () => {
    const header = [
      'Rank',
      'Team',
      'Track',
      'Final Score',
      'AI/Forensic Score',
      'Judge Override',
      'Repo',
      'Created At',
      'Pre-Built Flag',
      'Commits In Window',
      'Demo Live',
      'Red Flags',
      'Summary',
    ];
    const rows = rankedResults.map((r, idx) => [
      idx + 1,
      `"${r.submission.team.replace(/"/g, '""')}"`,
      `"${r.submission.track.replace(/"/g, '""')}"`,
      r.judgeOverrideScore ?? r.weightedScore,
      r.weightedScore,
      r.judgeOverrideScore ?? '',
      r.submission.repoUrl,
      r.forensics.createdAt || '',
      r.forensics.createdBeforeHackathon ? 'YES' : 'NO',
      r.forensics.commitsInsideWindow,
      r.forensics.demoStatus.checked ? (r.forensics.demoStatus.ok ? 'UP' : 'DOWN') : 'N/A',
      `"${r.redFlags.join('; ').replace(/"/g, '""')}"`,
      `"${r.summary.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nwoc-judge-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const checkCogneeHealth = async () => {
    try {
      localStorage.setItem('jc_cognee_url', cogneeUrl);
    } catch {}
    setCogneeError(null);
    try {
      const res = await fetch('/api/cognee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'health', cogneeUrl }),
      });
      const data = (await res.json()) as { ok?: boolean; cognee_available?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setCogneeHealth({ checked: true, ok: false, error: data.error || 'Sidecar unreachable' });
        return;
      }
      setCogneeHealth({ checked: true, ok: true, cogneeAvailable: Boolean(data.cognee_available) });
    } catch (err) {
      setCogneeHealth({
        checked: true,
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to reach sidecar',
      });
    }
  };

  const syncToCognee = async () => {
    if (results.length === 0) return;
    setCogneeSyncing(true);
    setCogneeError(null);
    try {
      const projects = results.map((r) => ({
        team: r.submission.team,
        track: r.submission.track,
        repo_url: r.submission.repoUrl,
        full_name: r.forensics.fullName,
        demo_url: r.submission.demoUrl || '',
        weighted_score: r.judgeOverrideScore ?? r.weightedScore,
        commits_inside_window: r.forensics.commitsInsideWindow,
        commits_before_window: r.forensics.commitsBeforeWindow,
        created_before_hackathon: r.forensics.createdBeforeHackathon,
        languages: r.forensics.languages,
        forensic_flags: r.forensics.forensicFlags,
        summary: r.summary,
        strengths: r.strengths,
        red_flags: r.redFlags,
        readme_excerpt: r.forensics.readmeExcerpt,
        file_tree_sample: r.forensics.fileTreeSample,
      }));
      const res = await fetch('/api/cognee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ingest',
          cogneeUrl,
          payload: {
            projects,
            dataset_name: cogneeDataset,
            llm_provider: provider,
            llm_api_key: apiKey,
            llm_model: model,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; ingested_count?: number; error?: string };
      if (!res.ok || !data.ok) {
        setCogneeError(data.error || 'Failed to sync projects into Cognee');
      } else {
        setCogneeSyncedCount(data.ingested_count ?? projects.length);
      }
    } catch (err) {
      setCogneeError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setCogneeSyncing(false);
    }
  };

  const askCognee = async (customPrompt?: string) => {
    const q = (customPrompt ?? cogneeQuestion).trim();
    if (!q) return;
    setCogneeQuerying(true);
    setCogneeError(null);
    try {
      const res = await fetch('/api/cognee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'query',
          cogneeUrl,
          payload: {
            question: q,
            dataset_name: cogneeDataset,
            search_type: cogneeSearchType,
            llm_provider: provider,
            llm_api_key: apiKey,
            llm_model: model,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; answer?: string; error?: string };
      if (!res.ok || !data.ok) {
        setCogneeError(data.error || 'Cognee query failed');
      } else {
        setCogneeHistory((prev) => [
          { question: q, answer: data.answer || 'No answer returned.', searchType: cogneeSearchType },
          ...prev,
        ]);
        if (!customPrompt) setCogneeQuestion('');
      }
    } catch (err) {
      setCogneeError(err instanceof Error ? err.message : 'Query failed');
    } finally {
      setCogneeQuerying(false);
    }
  };

  const resetCognee = async () => {
    setCogneeError(null);
    try {
      const res = await fetch('/api/cognee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          cogneeUrl,
          payload: { dataset_name: cogneeDataset },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setCogneeError(data.error || 'Reset failed');
      } else {
        setCogneeSyncedCount(null);
        setCogneeHistory([]);
      }
    } catch (err) {
      setCogneeError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
            <Sparkles className="h-4 w-4" />
            Nerds Room Open Source · MIT License
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Your Companion Judge
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            GitHub commit forensics, live demo health checks, Bring-Your-Own-AI scoring, and optional Cognee cross-repo memory.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={rankedResults.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            Export Ranked CSV
          </button>
          <button
            onClick={runEvaluations}
            disabled={running || submissions.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {running ? `Evaluating ${progress.done}/${progress.total}...` : `Evaluate ${submissions.length} Team(s)`}
          </button>
        </div>
      </header>

      {/* Mode Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setActiveTab('evaluate')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'evaluate'
              ? 'bg-blue-600 text-white shadow'
              : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <GitCommit className="h-4 w-4" />
          Evaluate &amp; Rank
        </button>
        <button
          onClick={() => setActiveTab('cognee')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'cognee'
              ? 'bg-purple-600 text-white shadow'
              : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Brain className="h-4 w-4" />
          Cross-Repo Memory (Cognee)
          {cogneeSyncedCount !== null && (
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px]">{cogneeSyncedCount} synced</span>
          )}
        </button>
      </div>

      {activeTab === 'evaluate' ? (
        <>
          {/* Configuration Grid */}
          <div className="grid gap-6 lg:grid-cols-3">
            {/* 1. AI Brain (BYOK) */}
            <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Bot className="h-4 w-4 text-blue-400" />
              1. Plug Your AI Brain (BYOK)
            </h2>
            <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-xs font-medium text-blue-300">
              {PROVIDER_META[provider].badge}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">AI Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {Object.entries(PROVIDER_META).map(([id, meta]) => (
                  <option key={id} value={id}>
                    {meta.label} ({meta.badge})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-400">{PROVIDER_META[provider].hint}</p>
            </div>

            {provider !== 'none' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Model Name</label>
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={PROVIDER_META[provider].defaultModel}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                {provider === 'custom' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">OpenAI-Compatible Base URL</label>
                    <input
                      value={customBaseUrl}
                      onChange={(e) => setCustomBaseUrl(e.target.value)}
                      placeholder="http://localhost:11434/v1"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-400">
                    <KeyRound className="h-3.5 w-3.5" />
                    API Key (stored only in your browser)
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={provider === 'custom' ? 'Optional for local Ollama' : 'Paste API key...'}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className="border-t border-slate-800 pt-3">
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Optional GitHub Read-Only Token (5,000 req/hr vs 60/hr)
              </label>
              <input
                type="password"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder="ghp_... or github_pat_... (optional)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* 2. Hackathon Window & Rubric */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <GitCommit className="h-4 w-4 text-emerald-400" />
              2. Hackathon Window &amp; Judging Rubric
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                totalWeight === 100 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              Total Weight: {totalWeight}%
            </span>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Hackathon Start (Forensic Baseline)</label>
              <input
                type="datetime-local"
                value={hackathonStart}
                onChange={(e) => setHackathonStart(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Submission Deadline</label>
              <input
                type="datetime-local"
                value={hackathonEnd}
                onChange={(e) => setHackathonEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            {criteria.map((c, idx) => (
              <div key={c.id} className="grid items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 sm:grid-cols-12">
                <input
                  value={c.name}
                  onChange={(e) =>
                    setCriteria((prev) => prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))
                  }
                  placeholder="Criterion name"
                  className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-sm text-white sm:col-span-4"
                />
                <input
                  value={c.description}
                  onChange={(e) =>
                    setCriteria((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, description: e.target.value } : item))
                    )
                  }
                  placeholder="What should AI/judges look for?"
                  className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-300 sm:col-span-6"
                />
                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={c.weight}
                    onChange={(e) =>
                      setCriteria((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, weight: Number(e.target.value) } : item))
                      )
                    }
                    className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1.5 text-center text-sm text-white"
                  />
                  <span className="text-xs text-slate-400">%</span>
                  <button
                    onClick={() => setCriteria((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={criteria.length <= 1}
                    className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                    title="Remove criterion"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() =>
              setCriteria((prev) => [
                ...prev,
                { id: `c-${Date.now()}`, name: 'New Criterion', description: 'Describe expected quality', weight: 10 },
              ])
            }
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            <Plus className="h-3.5 w-3.5" /> Add Judging Pointer
          </button>
        </section>
      </div>

      {/* 3. Submissions Input */}
      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">3. Team Submissions ({submissions.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              Upload CSV
              <input type="file" accept=".csv" onChange={handleCsvFile} className="hidden" />
            </label>
            <button
              onClick={() => setShowCsvBox((v) => !v)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {showCsvBox ? 'Hide CSV Paste' : 'Paste CSV'}
            </button>
            <button
              onClick={() => setSubmissions(SAMPLE_TEAMS)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-slate-800"
            >
              Load Sample Teams
            </button>
          </div>
        </div>

        {showCsvBox && (
          <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950 p-3">
            <p className="mb-1.5 text-xs text-slate-400">
              Format: <code className="text-slate-200">team, repoUrl, demoUrl, track</code> (1 team per line)
            </p>
            <textarea
              rows={4}
              value={csvInput}
              onChange={(e) => setCsvInput(e.target.value)}
              placeholder={'Team Alpha, https://github.com/owner/repo, https://demo.app, AI\nTeam Beta, https://github.com/owner/repo2, , Web'}
              className="w-full rounded border border-slate-800 bg-slate-900 p-2 text-xs text-white focus:outline-none"
            />
            <button
              onClick={importCsv}
              className="mt-2 rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Replace List from CSV
            </button>
          </div>
        )}

        <div className="mb-4 grid gap-2 sm:grid-cols-12">
          <input
            value={newTeam}
            onChange={(e) => setNewTeam(e.target.value)}
            placeholder="Team name"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-3"
          />
          <input
            value={newRepo}
            onChange={(e) => setNewRepo(e.target.value)}
            placeholder="https://github.com/owner/repo"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-4"
          />
          <input
            value={newDemo}
            onChange={(e) => setNewDemo(e.target.value)}
            placeholder="Demo URL (optional)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-3"
          />
          <div className="flex gap-2 sm:col-span-2">
            <input
              value={newTrack}
              onChange={(e) => setNewTrack(e.target.value)}
              placeholder="Track"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
            <button
              onClick={addSubmission}
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
              title="Add Team"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {submissions.map((s) => (
            <div
              key={s.id}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300"
            >
              <span className="font-semibold text-white">{s.team}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{s.track}</span>
              <button
                onClick={() => setSubmissions((prev) => prev.filter((item) => item.id !== s.id))}
                className="text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Ranked Leaderboard & Forensic Breakdown */}
      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">4. Ranked Leaderboard &amp; Forensics</h2>
          {rankedResults.length > 0 && (
            <span className="text-xs text-slate-400">Click any row to inspect commits, demo check &amp; AI rationale</span>
          )}
        </div>

        {rankedResults.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-12 text-center text-sm text-slate-400">
            Click <strong className="text-white">Evaluate Team(s)</strong> above to inspect GitHub commits, check live demos, and rank submissions.
          </div>
        ) : (
          <div className="space-y-3">
            {rankedResults.map((r, idx) => {
              const finalScore = r.judgeOverrideScore ?? r.weightedScore;
              const isExpanded = expandedId === r.submission.id;
              return (
                <div key={r.submission.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
                  <div
                    onClick={() => setExpandedId(isExpanded ? null : r.submission.id)}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-4 p-4 hover:bg-slate-900/60"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${
                          idx === 0
                            ? 'bg-amber-500/20 text-amber-300'
                            : idx === 1
                            ? 'bg-slate-400/20 text-slate-200'
                            : idx === 2
                            ? 'bg-orange-500/20 text-orange-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white">{r.submission.team}</span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{r.submission.track}</span>
                          {r.forensics.createdBeforeHackathon && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300">
                              <AlertTriangle className="h-3 w-3" /> Pre-built Repo
                            </span>
                          )}
                          {r.forensics.demoStatus.checked && (
                            <span
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${
                                r.forensics.demoStatus.ok
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              <Globe className="h-3 w-3" />
                              {r.forensics.demoStatus.ok ? 'Demo Live' : 'Demo Down'}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">{r.summary}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right text-xs text-slate-400">
                        <div>{r.forensics.commitsInsideWindow} commits in window</div>
                        <div>{r.aiUsed ? `AI: ${r.aiModel}` : 'Forensic baseline'}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-white">{finalScore.toFixed(1)}</div>
                        <div className="text-[11px] text-slate-400">/ 100 pts</div>
                      </div>
                      {isExpanded ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-800 bg-slate-900/40 p-4">
                      <div className="grid gap-4 md:grid-cols-3">
                        {/* Repo Forensics */}
                        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                          <h3 className="mb-2 font-semibold text-white">GitHub Forensics</h3>
                          <ul className="space-y-1 text-slate-300">
                            <li>
                              Repo:{' '}
                              <a
                                href={r.submission.repoUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                              >
                                {r.forensics.fullName} <ExternalLink className="h-3 w-3" />
                              </a>
                            </li>
                            <li>Created: {r.forensics.createdAt?.slice(0, 16).replace('T', ' ') || 'N/A'}</li>
                            <li>
                              Commits: <b>{r.forensics.commitsInsideWindow}</b> inside · {r.forensics.commitsBeforeWindow} before ·{' '}
                              {r.forensics.commitsAfterWindow} after
                            </li>
                            <li>Authors: {r.forensics.uniqueAuthors} · Languages: {r.forensics.languages.slice(0, 4).join(', ') || 'N/A'}</li>
                            <li>License: {r.forensics.license || 'None'} · README: {r.forensics.readmeLength} chars</li>
                          </ul>
                          {r.aiError && <p className="mt-2 text-amber-300">AI fallback reason: {r.aiError}</p>}
                        </div>

                        {/* Criteria Scores */}
                        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs md:col-span-2">
                          <div className="mb-2 flex items-center justify-between">
                            <h3 className="font-semibold text-white">Rubric Breakdown</h3>
                            <label className="flex items-center gap-2 text-slate-300">
                              Judge Override (0-100):
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.5}
                                value={r.judgeOverrideScore ?? ''}
                                onChange={(e) => updateOverrideScore(r.submission.id, e.target.value)}
                                placeholder={String(r.weightedScore)}
                                className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                              />
                            </label>
                          </div>
                          <div className="space-y-2">
                            {r.criteriaScores.map((cs) => (
                              <div key={cs.criterionId} className="flex items-start justify-between gap-3 border-b border-slate-800/70 pb-1.5 last:border-0">
                                <div>
                                  <span className="font-medium text-slate-200">{cs.criterionName}</span>{' '}
                                  <span className="text-slate-500">({cs.weight}%)</span>
                                  <p className="text-slate-400">{cs.rationale}</p>
                                </div>
                                <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-semibold text-white">
                                  {cs.score}/10
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            <div>
                              <span className="font-semibold text-emerald-400">Strengths</span>
                              <ul className="mt-1 space-y-0.5 text-slate-300">
                                {r.strengths.length > 0 ? (
                                  r.strengths.map((s, i) => (
                                    <li key={i} className="flex items-start gap-1">
                                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                                      {s}
                                    </li>
                                  ))
                                ) : (
                                  <li className="text-slate-500">None noted</li>
                                )}
                              </ul>
                            </div>
                            <div>
                              <span className="font-semibold text-rose-400">Red Flags</span>
                              <ul className="mt-1 space-y-0.5 text-slate-300">
                                {r.redFlags.length > 0 ? (
                                  r.redFlags.map((f, i) => (
                                    <li key={i} className="flex items-start gap-1">
                                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />
                                      {f}
                                    </li>
                                  ))
                                ) : (
                                  <li className="text-slate-500">No flags detected</li>
                                )}
                              </ul>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
        </>
      ) : (
        <div className="space-y-6">
          {/* Cognee Sidecar Connection & Sync */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Brain className="h-4 w-4 text-purple-400" />
                  Cognee Knowledge Graph Sidecar (Apache-2.0)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Sync evaluated repos into open-source Cognee so judges can ask cross-repo questions. No Cognee account or paid plan required.
                </p>
              </div>
              {cogneeHealth.checked && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    cogneeHealth.ok && cogneeHealth.cogneeAvailable
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : cogneeHealth.ok
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {cogneeHealth.ok && cogneeHealth.cogneeAvailable
                    ? 'Sidecar Online (Cognee Ready)'
                    : cogneeHealth.ok
                    ? 'Sidecar Online (pip install cognee needed)'
                    : 'Sidecar Offline'}
                </span>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="mb-1 block text-xs font-medium text-slate-400">Cognee Sidecar URL</label>
                <input
                  value={cogneeUrl}
                  onChange={(e) => setCogneeUrl(e.target.value)}
                  placeholder="http://localhost:8000"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-400">Dataset Name</label>
                <input
                  value={cogneeDataset}
                  onChange={(e) => setCogneeDataset(e.target.value)}
                  placeholder="hackathon_submissions"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-end gap-2 md:col-span-4">
                <button
                  onClick={checkCogneeHealth}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Check Health
                </button>
                <button
                  onClick={syncToCognee}
                  disabled={cogneeSyncing || results.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Database className="h-3.5 w-3.5" />
                  {cogneeSyncing ? 'Building Graph...' : `Sync ${results.length} Evaluated Repo(s)`}
                </button>
                <button
                  onClick={resetCognee}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-slate-800"
                  title="Clear Cognee graph memory"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {results.length === 0 && (
              <p className="mt-3 text-xs text-amber-300">
                Tip: Run <strong>Evaluate Team(s)</strong> in the first tab first so there are evaluated repos to sync into Cognee.
              </p>
            )}
            {cogneeHealth.error && <p className="mt-3 text-xs text-rose-300">{cogneeHealth.error}</p>}
            {cogneeError && <p className="mt-3 text-xs text-rose-300">{cogneeError}</p>}
          </section>

          {/* Cross-Repo Q&A */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Cross-Repo Q&amp;A Across All Submissions</h2>
              <select
                value={cogneeSearchType}
                onChange={(e) =>
                  setCogneeSearchType(e.target.value as 'GRAPH_COMPLETION' | 'INSIGHTS' | 'CHUNKS')
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
              >
                <option value="GRAPH_COMPLETION">Graph Completion (Recommended)</option>
                <option value="INSIGHTS">Graph Insights</option>
                <option value="CHUNKS">Direct Chunk Search</option>
              </select>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              {[
                'Which teams built genuine custom backends vs starter templates?',
                'Which projects are best suited for Open Source & Public Welfare?',
                'Compare the technical depth and red flags of the top 3 teams.',
                'Are any two submissions solving the exact same problem or sharing code?',
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => askCognee(preset)}
                  disabled={cogneeQuerying}
                  className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300 hover:border-purple-500 hover:text-white disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={cogneeQuestion}
                onChange={(e) => setCogneeQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !cogneeQuerying) askCognee();
                }}
                placeholder="Ask anything across all synced hackathon repositories..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
              <button
                onClick={() => askCognee()}
                disabled={cogneeQuerying || !cogneeQuestion.trim()}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {cogneeQuerying ? 'Thinking...' : 'Ask'}
              </button>
            </div>

            <div className="mt-5 space-y-3">
              {cogneeHistory.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 py-10 text-center text-xs text-slate-400">
                  Sync your evaluated teams above, then ask a cross-repo question or click one of the quick prompts.
                </div>
              ) : (
                cogneeHistory.map((item, i) => (
                  <div key={i} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-purple-300">{item.question}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                        {item.searchType}
                      </span>
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {item.answer}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
