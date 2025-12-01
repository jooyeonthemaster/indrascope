/**
 * INDRASCOPE Graph Enhancement API
 *
 * POST /api/enhance
 * - 단일 기사 분석 및 그래프 강화
 *
 * POST /api/enhance/batch
 * - 여러 기사 일괄 분석
 */

import { NextRequest, NextResponse } from 'next/server';
import { GraphEnhancer } from '@/lib/analysis/graph-enhancer';

// 단일 기사 분석
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // 입력 검증
    const { title, content, url, publishedAt } = body;

    if (!title || !content || !url) {
      return NextResponse.json(
        { error: 'Missing required fields: title, content, url' },
        { status: 400 }
      );
    }

    // GraphEnhancer 초기화 및 실행
    const enhancer = new GraphEnhancer();
    const result = await enhancer.enhanceFromArticle({
      title,
      content,
      url,
      publishedAt: publishedAt || new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: `분석 완료: ${title}`,
      result: {
        nodesAdded: result.nodesAdded,
        nodesUpdated: result.nodesUpdated,
        edgesAdded: result.edgesAdded,
        edgesUpdated: result.edgesUpdated,
        totalChanges: result.nodesAdded + result.nodesUpdated + result.edgesAdded + result.edgesUpdated
      }
    });

  } catch (error) {
    console.error('Enhancement error:', error);
    return NextResponse.json(
      {
        error: 'Enhancement failed',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

// API 상태 확인
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'INDRASCOPE Graph Enhancement API',
    endpoints: {
      'POST /api/enhance': '단일 기사 분석 및 그래프 강화',
      'POST /api/enhance/batch': '여러 기사 일괄 분석 (예정)'
    },
    requiredFields: {
      title: 'string (필수)',
      content: 'string (필수)',
      url: 'string (필수)',
      publishedAt: 'string YYYY-MM-DD (선택)'
    }
  });
}
