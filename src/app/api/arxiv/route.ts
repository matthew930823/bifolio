import { NextRequest, NextResponse } from 'next/server';
import {
  buildArxivMetaUrl,
  buildArxivPdfUrl,
  parseArxivAtomXml,
  parseArxivId,
} from '@/lib/arxiv';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const rawInput = req.nextUrl.searchParams.get('id') ?? '';
  const mode = req.nextUrl.searchParams.get('mode') ?? 'pdf';

  const arxivId = parseArxivId(rawInput);
  if (!arxivId) {
    return NextResponse.json(
      { error: '無效的 arXiv 論文編號或網址（範例：2502.14802 或 https://arxiv.org/abs/2502.14802）' },
      { status: 400 }
    );
  }

  try {
    if (mode === 'meta') {
      const metaUrl = buildArxivMetaUrl(arxivId);
      const res = await fetch(metaUrl, {
        headers: { 'User-Agent': 'Bifolio-Paper-Reader/1.0' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: `無法讀取 arXiv 論文資訊 (HTTP ${res.status})` },
          { status: 502 }
        );
      }
      const xml = await res.text();
      const metadata = parseArxivAtomXml(xml, arxivId);
      return NextResponse.json(metadata);
    }

    const pdfUrl = buildArxivPdfUrl(arxivId);
    const pdfRes = await fetch(pdfUrl, {
      headers: { 'User-Agent': 'Bifolio-Paper-Reader/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });

    if (!pdfRes.ok) {
      return NextResponse.json(
        { error: `無法下載 arXiv PDF (HTTP ${pdfRes.status})，請確認論文編號是否正確。` },
        { status: 502 }
      );
    }

    const contentType = pdfRes.headers.get('content-type') ?? '';
    if (!contentType.includes('pdf') && !contentType.includes('octet-stream')) {
      return NextResponse.json(
        { error: 'arXiv 回傳的檔案並非有效 PDF，請確認論文是否存在 PDF 版本。' },
        { status: 502 }
      );
    }

    const arrayBuffer = await pdfRes.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="arxiv-${arxivId.replace(/\//g, '_')}.pdf"`,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '無法連線至 arXiv';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
