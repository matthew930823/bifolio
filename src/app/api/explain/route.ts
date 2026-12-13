import { NextRequest, NextResponse } from 'next/server';
import {
  executeAcademicExplain,
  type ExplainRequestPayload,
} from '@/lib/translation/providers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<ExplainRequestPayload>;

    if (!body.text || typeof body.text !== 'string' || !body.text.trim()) {
      return NextResponse.json({ error: 'Missing selected text.' }, { status: 400 });
    }

    const result = await executeAcademicExplain({
      text: body.text.trim().slice(0, 3000),
      context: typeof body.context === 'string' ? body.context.slice(0, 2000) : undefined,
      targetLang: body.targetLang ?? 'zh-TW',
      provider: body.provider ?? 'free',
      apiKey: body.apiKey,
      model: body.model,
      baseUrl: body.baseUrl,
      glossary: Array.isArray(body.glossary) ? body.glossary : [],
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Explain request failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
