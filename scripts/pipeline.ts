#!/usr/bin/env npx tsx
/**
 * INDRASCOPE 파이프라인 CLI
 *
 * 사용법:
 *   npx tsx scripts/pipeline.ts crawl --tag "김병기" --max 10
 *   npx tsx scripts/pipeline.ts analyze [--session <crawl_session_id>]
 *   npx tsx scripts/pipeline.ts stage [--session <analysis_session_id>]
 *   npx tsx scripts/pipeline.ts upload [--session <staging_session_id>]
 *   npx tsx scripts/pipeline.ts status
 *   npx tsx scripts/pipeline.ts review [--session <staging_session_id>]
 */

import { Pipeline } from '../src/lib/pipeline/pipeline';

const HELP = `
╔════════════════════════════════════════════════════════════╗
║              INDRASCOPE 파이프라인 CLI                     ║
╠════════════════════════════════════════════════════════════╣
║                                                            ║
║  명령어:                                                   ║
║                                                            ║
║  crawl    크롤링 실행                                      ║
║           --tag <태그>   검색할 태그 (필수)                ║
║           --max <숫자>   최대 기사 수 (기본: 20)           ║
║                                                            ║
║  analyze  Gemini 분석 실행                                 ║
║           --session <id> 특정 크롤링 세션 (선택)           ║
║                                                            ║
║  stage    DB 매칭 및 스테이징                              ║
║           --session <id> 특정 분석 세션 (선택)             ║
║                                                            ║
║  upload   Supabase에 업로드                                ║
║           --session <id> 특정 스테이징 세션 (선택)         ║
║                                                            ║
║  status   세션 목록 및 상태 확인                           ║
║                                                            ║
║  review   스테이징된 데이터 미리보기                       ║
║           --session <id> 특정 스테이징 세션 (선택)         ║
║                                                            ║
║  예시:                                                     ║
║    npx tsx scripts/pipeline.ts crawl --tag "김병기"        ║
║    npx tsx scripts/pipeline.ts analyze                     ║
║    npx tsx scripts/pipeline.ts review                      ║
║    npx tsx scripts/pipeline.ts upload                      ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
`;

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === 'help' || command === '--help') {
    console.log(HELP);
    return;
  }

  // 옵션 파싱
  const options: Record<string, string> = {};
  for (let i = 1; i < args.length; i += 2) {
    if (args[i].startsWith('--')) {
      options[args[i].replace('--', '')] = args[i + 1];
    }
  }

  const pipeline = new Pipeline();

  try {
    switch (command) {
      case 'crawl': {
        if (!options.tag) {
          console.error('❌ --tag 옵션이 필요합니다.');
          console.log('예: npx tsx scripts/pipeline.ts crawl --tag "김병기"');
          process.exit(1);
        }
        await pipeline.crawl(options.tag, {
          maxArticles: parseInt(options.max || '20'),
          delay: parseInt(options.delay || '2000')
        });
        break;
      }

      case 'analyze': {
        await pipeline.analyze(options.session);
        break;
      }

      case 'stage': {
        await pipeline.stage(options.session);
        break;
      }

      case 'upload': {
        const staging = pipeline.getStorage().getLatestStagingSession();
        if (!staging) {
          console.error('❌ 스테이징 세션이 없습니다. 먼저 stage를 실행하세요.');
          process.exit(1);
        }

        console.log(`\n⚠️  업로드 확인`);
        console.log(`   세션: ${staging.sessionId}`);
        console.log(`   노드: ${staging.stats.nodesToCreate} 생성, ${staging.stats.nodesToUpdate} 업데이트`);
        console.log(`   엣지: ${staging.stats.edgesToCreate} 생성`);
        console.log(`\n   계속하려면 3초 후 자동 실행됩니다... (Ctrl+C로 취소)`);

        await new Promise(resolve => setTimeout(resolve, 3000));
        await pipeline.upload(options.session);
        break;
      }

      case 'status': {
        const storage = pipeline.getStorage();
        console.log(`\n📊 INDRASCOPE 파이프라인 상태`);
        console.log(`   데이터 경로: ${storage.getDataDir()}\n`);

        const crawlSessions = storage.listCrawlSessions();
        console.log(`📰 크롤링 세션 (${crawlSessions.length}개):`);
        for (const id of crawlSessions.slice(0, 5)) {
          const session = storage.loadCrawlSession(id);
          if (session) {
            console.log(`   - ${id}: "${session.tag}" ${session.stats.success}건`);
          }
        }

        const analysisSessions = storage.listAnalysisSessions();
        console.log(`\n🔬 분석 세션 (${analysisSessions.length}개):`);
        for (const id of analysisSessions.slice(0, 5)) {
          const session = storage.loadAnalysisSession(id);
          if (session) {
            console.log(`   - ${id}: ${session.stats.entitiesExtracted} 엔티티, ${session.stats.relationsExtracted} 관계`);
          }
        }

        const stagingSessions = storage.listStagingSessions();
        console.log(`\n📋 스테이징 세션 (${stagingSessions.length}개):`);
        for (const id of stagingSessions.slice(0, 5)) {
          const session = storage.loadStagingSession(id);
          if (session) {
            console.log(`   - ${id}: ${session.stats.nodesToCreate}+${session.stats.nodesToUpdate} 노드, ${session.stats.edgesToCreate} 엣지`);
          }
        }

        break;
      }

      case 'review': {
        const storage = pipeline.getStorage();
        const staging = options.session
          ? storage.loadStagingSession(options.session)
          : storage.getLatestStagingSession();

        if (!staging) {
          console.error('❌ 스테이징 세션이 없습니다.');
          process.exit(1);
        }

        console.log(`\n📋 스테이징 리뷰: ${staging.sessionId}`);
        console.log(`${'='.repeat(60)}\n`);

        console.log(`🆕 생성할 노드 (${staging.stats.nodesToCreate}개):`);
        for (const node of staging.nodes.filter(n => n.action === 'CREATE')) {
          console.log(`   [${node.data.type}] ${node.data.label}`);
          console.log(`      중요도: ${node.data.importance_score}`);
          console.log(`      설명: ${node.data.summary?.slice(0, 50)}...`);
          console.log('');
        }

        console.log(`\n🔄 업데이트할 노드 (${staging.stats.nodesToUpdate}개):`);
        for (const node of staging.nodes.filter(n => n.action === 'UPDATE')) {
          console.log(`   [${node.data.type}] ${node.data.label}`);
          console.log(`      사유: ${node.matchReason}`);
          console.log('');
        }

        console.log(`\n🔗 생성할 관계 (${staging.stats.edgesToCreate}개):`);
        for (const edge of staging.edges.slice(0, 10)) {
          const sourceNode = staging.nodes.find(n => n.tempId === edge.sourceNodeTempId);
          const targetNode = staging.nodes.find(n => n.tempId === edge.targetNodeTempId);
          console.log(`   ${sourceNode?.data.label} → ${targetNode?.data.label}`);
          console.log(`      ${edge.data.relation}`);
          console.log('');
        }

        if (staging.edges.length > 10) {
          console.log(`   ... 외 ${staging.edges.length - 10}개`);
        }

        break;
      }

      default:
        console.error(`❌ 알 수 없는 명령어: ${command}`);
        console.log(HELP);
        process.exit(1);
    }

  } catch (error) {
    console.error('❌ 오류 발생:', error);
    process.exit(1);
  }
}

main();
