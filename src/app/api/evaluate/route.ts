import { NextRequest, NextResponse } from 'next/server';
import { evaluateWithAI, type AIConfig } from '@/lib/ai';
import { inspectGitHubRepo } from '@/lib/github';
import type { EvaluationResult, RubricCriterion, SubmissionInput } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const submission = body.submission as SubmissionInput | undefined;
    const hackathonStart = String(body.hackathonStart || '');
    const hackathonEnd = String(body.hackathonEnd || '');
    const criteria = (body.criteria || []) as RubricCriterion[];
    const aiConfig = (body.aiConfig || { provider: 'none' }) as AIConfig;
    const githubToken = body.githubToken ? String(body.githubToken) : undefined;

    if (!submission || !submission.repoUrl) {
      return NextResponse.json({ error: 'submission.repoUrl is required' }, { status: 400 });
    }
    if (!Array.isArray(criteria) || criteria.length === 0) {
      return NextResponse.json({ error: 'At least one judging criterion is required' }, { status: 400 });
    }

    const forensics = await inspectGitHubRepo(
      submission.repoUrl,
      submission.demoUrl,
      hackathonStart,
      hackathonEnd,
      githubToken
    );

    const aiEval = await evaluateWithAI(submission, forensics, criteria, aiConfig);

    const result: EvaluationResult = {
      submission,
      forensics,
      aiUsed: aiEval.aiUsed,
      aiProvider: aiConfig.provider,
      aiModel: aiEval.aiModel,
      aiError: aiEval.aiError,
      criteriaScores: aiEval.criteriaScores,
      weightedScore: aiEval.weightedScore,
      judgeOverrideScore: null,
      summary: aiEval.summary,
      strengths: aiEval.strengths,
      redFlags: aiEval.redFlags,
      evaluatedAt: new Date().toISOString(),
    };

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected evaluation error' },
      { status: 500 }
    );
  }
}
