export type AIProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'xai'
  | 'custom'
  | 'none';

export interface RubricCriterion {
  id: string;
  name: string;
  description: string;
  weight: number; // percentage, total typically 100
}

export interface SubmissionInput {
  id: string;
  team: string;
  track: string;
  repoUrl: string;
  demoUrl?: string;
}

export interface RepoForensics {
  owner: string;
  repo: string;
  fullName: string;
  exists: boolean;
  error?: string;
  description: string | null;
  createdAt: string | null;
  pushedAt: string | null;
  defaultBranch: string | null;
  language: string | null;
  languages: string[];
  license: string | null;
  stars: number;
  forks: number;
  totalCommitsSampled: number;
  commitsInsideWindow: number;
  commitsBeforeWindow: number;
  commitsAfterWindow: number;
  uniqueAuthors: number;
  createdBeforeHackathon: boolean;
  singleCommitDump: boolean;
  readmeLength: number;
  readmeExcerpt: string;
  fileTreeSample: string[];
  demoStatus: {
    checked: boolean;
    url?: string;
    ok: boolean;
    statusCode?: number;
    title?: string;
    latencyMs?: number;
    error?: string;
  };
  forensicFlags: string[];
}

export interface CriterionScore {
  criterionId: string;
  criterionName: string;
  score: number; // 0 - 10
  weight: number;
  rationale: string;
}

export interface EvaluationResult {
  submission: SubmissionInput;
  forensics: RepoForensics;
  aiUsed: boolean;
  aiProvider: AIProviderId;
  aiModel?: string;
  aiError?: string;
  criteriaScores: CriterionScore[];
  weightedScore: number; // 0 - 100
  judgeOverrideScore?: number | null;
  summary: string;
  strengths: string[];
  redFlags: string[];
  evaluatedAt: string;
}
