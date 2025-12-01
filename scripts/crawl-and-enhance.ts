#!/usr/bin/env npx tsx
/**
 * INDRASCOPE 크롤링 & 그래프 강화 스크립트
 *
 * 사용법:
 *   npx tsx scripts/crawl-and-enhance.ts --tag "김병기" --max 10
 *   npx tsx scripts/crawl-and-enhance.ts --tag "윤석열" --max 20 --delay 3000
 *
 * 필요한 환경변수:
 *   - GEMINI_API_KEY
 *   - NEXT_PUBLIC_SUPABASE_URL
 *   - NEXT_PUBLIC_SUPABASE_ANON_KEY
 */

import { NewstapaCrawler } from '../src/lib/crawler/newstapa-crawler';

async function main() {
  // CLI 인자 파싱
  const args = process.argv.slice(2);
  const options: Record<string, string> = {};

  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace('--', '');
    const value = args[i + 1];
    options[key] = value;
  }

  // 기본값 설정
  const tag = options.tag || '김병기';
  const maxArticles = parseInt(options.max || '10');
  const delay = parseInt(options.delay || '2000');

  console.log(`
╔════════════════════════════════════════════════════════════╗
║              INDRASCOPE 크롤링 & 분석 시스템               ║
╠════════════════════════════════════════════════════════════╣
║  태그: ${tag.padEnd(50)}║
║  최대 기사 수: ${String(maxArticles).padEnd(42)}║
║  딜레이: ${String(delay + 'ms').padEnd(48)}║
╚════════════════════════════════════════════════════════════╝
`);

  // 환경변수 확인
  if (!process.env.GEMINI_API_KEY) {
    console.error('❌ GEMINI_API_KEY 환경변수가 설정되지 않았습니다.');
    process.exit(1);
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('❌ NEXT_PUBLIC_SUPABASE_URL 환경변수가 설정되지 않았습니다.');
    process.exit(1);
  }

  try {
    const startTime = Date.now();

    // 크롤러 초기화 및 실행
    const crawler = new NewstapaCrawler(delay);
    const result = await crawler.crawlAndEnhance(tag, { maxArticles });

    const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);

    console.log(`
╔════════════════════════════════════════════════════════════╗
║                      ✅ 작업 완료                          ║
╠════════════════════════════════════════════════════════════╣
║  크롤링된 기사: ${String(result.crawled + '건').padEnd(42)}║
║  분석 완료: ${String(result.enhanced + '건').padEnd(46)}║
║  추가된 노드: ${String(result.nodesAdded + '개').padEnd(44)}║
║  추가된 관계: ${String(result.edgesAdded + '개').padEnd(44)}║
║  소요 시간: ${String(duration + '분').padEnd(46)}║
╚════════════════════════════════════════════════════════════╝
`);

  } catch (error) {
    console.error('❌ 실행 중 오류 발생:', error);
    process.exit(1);
  }
}

main();
