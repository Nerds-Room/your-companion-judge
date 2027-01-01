import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

type CogneeAction = 'health' | 'ingest' | 'query' | 'reset';

function resolveSidecarUrl(inputUrl?: string): string {
  const raw = (inputUrl || process.env.COGNEE_API_URL || 'http://127.0.0.1:8000').trim();
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Cognee sidecar URL must start with http:// or https://');
  }
  return parsed.toString().replace(/\/$/, '');
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: CogneeAction;
      cogneeUrl?: string;
      payload?: Record<string, unknown>;
    };

    const action = body.action;
    if (!action || !['health', 'ingest', 'query', 'reset'].includes(action)) {
      return NextResponse.json({ ok: false, error: 'Invalid Cognee action' }, { status: 400 });
    }

    const baseUrl = resolveSidecarUrl(body.cogneeUrl);
    const endpoint = `${baseUrl}/${action}`;
    const method = action === 'health' ? 'GET' : 'POST';

    const upstream = await fetch(endpoint, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(body.payload || {}) : undefined,
      signal: AbortSignal.timeout(action === 'ingest' ? 120_000 : 30_000),
    });

    const text = await upstream.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { raw: text };
    }

    if (!upstream.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: (data.detail as string) || (data.error as string) || `Sidecar HTTP ${upstream.status}`,
        },
        { status: upstream.status }
      );
    }

    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Cognee sidecar';
    return NextResponse.json(
      {
        ok: false,
        error: `${message}. Make sure cognee-service is running (uvicorn main:app --port 8000).`,
      },
      { status: 502 }
    );
  }
}
