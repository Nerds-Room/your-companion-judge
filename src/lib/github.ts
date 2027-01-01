import type { RepoForensics } from './types';

export function parseGitHubRepo(url: string): { owner: string; repo: string } | null {
  try {
    const cleaned = url.trim().replace(/\.git$/, '').replace(/\/+$/, '');
    const match = cleaned.match(/github\.com\/([^/]+)\/([^/?#]+)/i);
    if (!match) return null;
    return { owner: match[1], repo: match[2] };
  } catch {
    return null;
  }
}

async function checkDemoUrl(demoUrl?: string): Promise<RepoForensics['demoStatus']> {
  if (!demoUrl || !demoUrl.trim()) {
    return { checked: false, ok: false };
  }
  const normalized = /^https?:\/\//i.test(demoUrl.trim()) ? demoUrl.trim() : `https://${demoUrl.trim()}`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(normalized, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'NerdsRoom-JudgeCompanion/1.0' },
    });
    const latencyMs = Date.now() - start;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
    return {
      checked: true,
      url: normalized,
      ok: res.ok,
      statusCode: res.status,
      title: titleMatch ? titleMatch[1].trim() : undefined,
      latencyMs,
    };
  } catch (err) {
    return {
      checked: true,
      url: normalized,
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function inspectGitHubRepo(
  repoUrl: string,
  demoUrl: string | undefined,
  hackathonStartIso: string,
  hackathonEndIso: string,
  githubToken?: string
): Promise<RepoForensics> {
  const parsed = parseGitHubRepo(repoUrl);
  if (!parsed) {
    return {
      owner: '',
      repo: '',
      fullName: repoUrl,
      exists: false,
      error: 'Invalid GitHub repository URL',
      description: null,
      createdAt: null,
      pushedAt: null,
      defaultBranch: null,
      language: null,
      languages: [],
      license: null,
      stars: 0,
      forks: 0,
      totalCommitsSampled: 0,
      commitsInsideWindow: 0,
      commitsBeforeWindow: 0,
      commitsAfterWindow: 0,
      uniqueAuthors: 0,
      createdBeforeHackathon: false,
      singleCommitDump: false,
      readmeLength: 0,
      readmeExcerpt: '',
      fileTreeSample: [],
      demoStatus: await checkDemoUrl(demoUrl),
      forensicFlags: ['Invalid GitHub URL'],
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'NerdsRoom-JudgeCompanion/1.0',
  };
  if (githubToken && githubToken.trim()) {
    headers.Authorization = `Bearer ${githubToken.trim()}`;
  }

  const base = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  const [repoRes, demoStatus] = await Promise.all([fetch(base, { headers }), checkDemoUrl(demoUrl)]);

  if (!repoRes.ok) {
    const errText = await repoRes.text();
    return {
      owner: parsed.owner,
      repo: parsed.repo,
      fullName: `${parsed.owner}/${parsed.repo}`,
      exists: false,
      error: `GitHub API ${repoRes.status}: ${errText.slice(0, 180)}`,
      description: null,
      createdAt: null,
      pushedAt: null,
      defaultBranch: null,
      language: null,
      languages: [],
      license: null,
      stars: 0,
      forks: 0,
      totalCommitsSampled: 0,
      commitsInsideWindow: 0,
      commitsBeforeWindow: 0,
      commitsAfterWindow: 0,
      uniqueAuthors: 0,
      createdBeforeHackathon: false,
      singleCommitDump: false,
      readmeLength: 0,
      readmeExcerpt: '',
      fileTreeSample: [],
      demoStatus,
      forensicFlags: [`Repository inaccessible (HTTP ${repoRes.status})`],
    };
  }

  const repoData = await repoRes.json();
  const branch = repoData.default_branch || 'main';

  const [commitsRes, readmeRes, langsRes, treeRes] = await Promise.all([
    fetch(`${base}/commits?per_page=100`, { headers }),
    fetch(`${base}/readme`, { headers }),
    fetch(`${base}/languages`, { headers }),
    fetch(`${base}/git/trees/${encodeURIComponent(branch)}?recursive=0`, { headers }),
  ]);

  const commitsData = commitsRes.ok ? await commitsRes.json() : [];
  const commitsList = Array.isArray(commitsData) ? commitsData : [];

  const startMs = Date.parse(hackathonStartIso);
  const endMs = Date.parse(hackathonEndIso);
  const createdMs = repoData.created_at ? Date.parse(repoData.created_at) : NaN;

  let commitsInsideWindow = 0;
  let commitsBeforeWindow = 0;
  let commitsAfterWindow = 0;
  const authors = new Set<string>();

  for (const c of commitsList) {
    const dateStr = c.commit?.author?.date || c.commit?.committer?.date;
    const ms = dateStr ? Date.parse(dateStr) : NaN;
    const author = c.author?.login || c.commit?.author?.email || c.commit?.author?.name;
    if (author) authors.add(author);

    if (!Number.isNaN(ms) && !Number.isNaN(startMs) && !Number.isNaN(endMs)) {
      if (ms < startMs) commitsBeforeWindow += 1;
      else if (ms > endMs) commitsAfterWindow += 1;
      else commitsInsideWindow += 1;
    }
  }

  let readmeText = '';
  if (readmeRes.ok) {
    const readmeJson = await readmeRes.json();
    if (readmeJson.content) {
      readmeText = Buffer.from(readmeJson.content, 'base64').toString('utf8');
    }
  }

  const langsJson = langsRes.ok ? await langsRes.json() : {};
  const languages = Object.keys(langsJson || {});

  const treeJson = treeRes.ok ? await treeRes.json() : {};
  const fileTreeSample: string[] = Array.isArray(treeJson.tree)
    ? treeJson.tree.slice(0, 35).map((item: { path: string }) => item.path)
    : [];

  const createdBeforeHackathon = !Number.isNaN(createdMs) && !Number.isNaN(startMs) && createdMs < startMs;
  const singleCommitDump = commitsList.length <= 2 && commitsInsideWindow <= 2;

  const forensicFlags: string[] = [];
  if (createdBeforeHackathon) {
    forensicFlags.push(`Repo created before hackathon start (${repoData.created_at?.slice(0, 10)})`);
  }
  if (commitsBeforeWindow > 0) {
    forensicFlags.push(`${commitsBeforeWindow} commit(s) before hackathon window`);
  }
  if (commitsAfterWindow > 0) {
    forensicFlags.push(`${commitsAfterWindow} commit(s) after deadline`);
  }
  if (commitsInsideWindow === 0 && !Number.isNaN(startMs)) {
    forensicFlags.push('Zero commits inside hackathon window');
  }
  if (singleCommitDump) {
    forensicFlags.push('Very low commit count (possible single-dump push)');
  }
  if (readmeText.trim().length < 150) {
    forensicFlags.push('Minimal or missing README');
  }
  if (demoUrl && demoStatus.checked && !demoStatus.ok) {
    forensicFlags.push(`Demo URL failed (${demoStatus.statusCode || demoStatus.error || 'unreachable'})`);
  }

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    fullName: repoData.full_name || `${parsed.owner}/${parsed.repo}`,
    exists: true,
    description: repoData.description ?? null,
    createdAt: repoData.created_at ?? null,
    pushedAt: repoData.pushed_at ?? null,
    defaultBranch: branch,
    language: repoData.language ?? null,
    languages,
    license: repoData.license?.spdx_id ?? null,
    stars: repoData.stargazers_count ?? 0,
    forks: repoData.forks_count ?? 0,
    totalCommitsSampled: commitsList.length,
    commitsInsideWindow,
    commitsBeforeWindow,
    commitsAfterWindow,
    uniqueAuthors: authors.size,
    createdBeforeHackathon,
    singleCommitDump,
    readmeLength: readmeText.length,
    readmeExcerpt: readmeText.slice(0, 3500),
    fileTreeSample,
    demoStatus,
    forensicFlags,
  };
}
