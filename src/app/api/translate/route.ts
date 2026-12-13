import { NextRequest, NextResponse } from 'next/server';
import {
  executeBatchTranslation,
  type TranslateRequestPayload,
} from '@/lib/translation/providers';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<TranslateRequestPayload>;

    if (!Array.isArray(body.blocks) || body.blocks.length === 0) {
      return NextResponse.json(
        { error: 'Missing or empty "blocks" array.' },
        { status: 400 }
      );
    }

    if (body.blocks.length > 40) {
      return NextResponse.json(
        { error: 'Batch size exceeds maximum limit of 40 blocks per request.' },
        { status: 400 }
      );
    }

    const sanitizedBlocks = body.blocks
      .filter((b) => b && typeof b.id === 'string' && typeof b.text === 'string')
      .map((b) => ({
        id: b.id,
        text: b.text.slice(0, 8000),
        kind: b.kind,
      }));

    if (sanitizedBlocks.length === 0) {
      return NextResponse.json({ translations: [] });
    }

    const translations = await executeBatchTranslation({
      blocks: sanitizedBlocks,
      targetLang: body.targetLang ?? 'zh-TW',
      provider: body.provider ?? 'free',
      apiKey: body.apiKey,
      model: body.model,
      baseUrl: body.baseUrl,
      glossary: Array.isArray(body.glossary) ? body.glossary : [],
    });

    return NextResponse.json({ translations });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Translation request failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
