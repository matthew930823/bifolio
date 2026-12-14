import { NextRequest, NextResponse } from 'next/server';
import {
  discoverProviderModels,
  type DiscoverModelsPayload,
} from '@/lib/translation/modelDiscovery';
import { PROVIDER_PRESETS, type TranslationProviderId } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<DiscoverModelsPayload>;
    const provider = body.provider as TranslationProviderId | undefined;

    if (!provider || !(provider in PROVIDER_PRESETS)) {
      return NextResponse.json(
        { error: 'Missing or unsupported "provider".' },
        { status: 400 }
      );
    }

    const result = await discoverProviderModels({
      provider,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : '無法取得可用模型清單';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
