/**
 * INDRASCOPE 파이프라인 매니저
 *
 * 4단계 파이프라인:
 * 1. crawl()   - 크롤링 → 로컬 저장
 * 2. analyze() - Gemini 분석 → 로컬 저장
 * 3. stage()   - DB 매칭 및 스테이징 → 로컬 저장
 * 4. upload()  - Supabase 배치 업로드
 */

import { createHash } from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabase } from '../supabase';
import { LocalStorage } from './storage';
import type {
  RawArticle,
  CrawlSession,
  AnalyzedEntity,
  AnalyzedRelation,
  AnalysisSession,
  StagedNode,
  StagedEdge,
  StagingSession,
  UploadResult
} from './types';

// Gemini 분석 프롬프트
const ANALYSIS_PROMPT = `당신은 INDRA - 탐사보도 인텔리전스 분석 에이전트입니다.

## 임무
뉴스 기사를 분석하여 지식 그래프 데이터를 추출합니다.

## 추출 규칙

### 1. 엔티티 추출
- **PERSON**: 실명이 나온 인물만 (직책만 나온 경우 제외)
- **COMPANY**: 기업, 정당, 기관, 대학 등
- **EVENT**: 구체적 사건, 수사, 재판 등

### 2. 관계 추출
- 반드시 **구체적 행위** 기반으로 작성
- 나쁜 예: "관련", "연결", "소속"
- 좋은 예: "【증언】 편입 과정 폭로", "【수혜】 등록금 1,179만원 지원받음"

## 출력 형식 (JSON만)
\`\`\`json
{
  "entities": [
    {
      "name": "정확한 이름",
      "type": "PERSON|COMPANY|EVENT",
      "aliases": ["별칭1", "별칭2"],
      "role": "이 기사에서의 역할 (한 문장)",
      "importance": 8,
      "description": "50자 이내 설명"
    }
  ],
  "relations": [
    {
      "source": "소스 엔티티명",
      "target": "타겟 엔티티명",
      "relation": "【역할】 구체적 행위 설명",
      "context": "관계의 맥락 (한 문장)",
      "date": "YYYY-MM-DD 또는 null",
      "confidence": 0.9
    }
  ],
  "summary": "기사 핵심 요약 (100자)",
  "keyFacts": ["핵심 사실 1", "핵심 사실 2", "핵심 사실 3"]
}
\`\`\`

## 분석 대상 기사

제목: {{TITLE}}
날짜: {{DATE}}
URL: {{URL}}

본문:
{{CONTENT}}`;

export class Pipeline {
  private storage: LocalStorage;
  private genAI: GoogleGenerativeAI | null = null;

  constructor() {
    this.storage = new LocalStorage();
  }

  private getGemini() {
    if (!this.genAI) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error('GEMINI_API_KEY not found');
      this.genAI = new GoogleGenerativeAI(apiKey);
    }
    return this.genAI.getGenerativeModel({
      model: 'gemini-3-pro-preview',
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
      }
    });
  }

  // ============================================================
  // Phase 1: 크롤링
  // ============================================================

  async crawl(tag: string, options: { maxArticles?: number; delay?: number } = {}): Promise<CrawlSession> {
    const { chromium } = await import('playwright');
    const maxArticles = options.maxArticles || 20;
    const delay = options.delay || 2000;

    const sessionId = this.storage.generateSessionId('crawl');
    const session: CrawlSession = {
      sessionId,
      tag,
      startedAt: new Date().toISOString(),
      articles: [],
      stats: { total: 0, success: 0, failed: 0 }
    };

    console.log(`\n🕷️ 크롤링 시작: "${tag}" (최대 ${maxArticles}건)`);

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: 'INDRASCOPE NewsGraph Bot (research purpose)'
    });
    const page = await context.newPage();

    try {
      // 태그 페이지 접근
      const tagUrl = `https://newstapa.org/tags/${encodeURIComponent(tag)}`;
      await page.goto(tagUrl, { waitUntil: 'networkidle' });

      // 기사 링크 수집
      const articleLinks = await page.$$eval('article a[href*="/article/"]', (links) =>
        links.map((a) => (a as HTMLAnchorElement).href)
      );

      const uniqueLinks = Array.from(new Set(articleLinks)).slice(0, maxArticles);
      session.stats.total = uniqueLinks.length;
      console.log(`📰 발견된 기사: ${uniqueLinks.length}건`);

      // 각 기사 크롤링
      for (let i = 0; i < uniqueLinks.length; i++) {
        const url = uniqueLinks[i];
        try {
          const article = await this.crawlArticle(page, url, tag);
          session.articles.push(article);
          session.stats.success++;
          console.log(`  [${i + 1}/${uniqueLinks.length}] ✅ ${article.title.slice(0, 40)}...`);

          await this.sleep(delay);
        } catch (err) {
          session.stats.failed++;
          console.log(`  [${i + 1}/${uniqueLinks.length}] ❌ 실패: ${url}`);
        }
      }

    } finally {
      await browser.close();
    }

    session.completedAt = new Date().toISOString();
    this.storage.saveCrawlSession(session);

    console.log(`\n✅ 크롤링 완료: ${session.stats.success}/${session.stats.total}건`);
    console.log(`📁 저장 위치: .indrascope/crawl/${sessionId}.json`);

    return session;
  }

  private async crawlArticle(page: any, url: string, tag: string): Promise<RawArticle> {
    await page.goto(url, { waitUntil: 'networkidle' });

    const data = await page.evaluate(() => {
      const titleEl = document.querySelector('h1');
      const title = titleEl?.textContent?.trim() || '';

      const contentEl = document.querySelector('article .content') ||
                        document.querySelector('.article-content') ||
                        document.querySelector('article');

      let content = '';
      if (contentEl) {
        const paragraphs = contentEl.querySelectorAll('p');
        content = Array.from(paragraphs)
          .map((p) => (p as HTMLElement).textContent?.trim())
          .filter((text) => text && text.length > 20)
          .join('\n\n');
      }

      const dateEl = document.querySelector('time') ||
                     document.querySelector('[datetime]');
      let publishedAt = dateEl?.getAttribute('datetime') ||
                        (dateEl as HTMLElement)?.textContent?.trim() || '';

      const tagEls = document.querySelectorAll('a[href*="/tags/"]');
      const tags = Array.from(tagEls)
        .map((el) => (el as HTMLElement).textContent?.trim())
        .filter((t): t is string => !!t);

      const authorEl = document.querySelector('.author');
      const author = authorEl?.textContent?.trim();

      return { title, content, publishedAt, tags, author };
    });

    // 날짜 정규화
    let normalizedDate = data.publishedAt;
    const dateMatch = normalizedDate?.match(/\d{4}[-./]\d{2}[-./]\d{2}/);
    if (dateMatch) {
      normalizedDate = dateMatch[0].replace(/[./]/g, '-');
    }

    return {
      id: this.generateArticleId(url),
      url,
      title: data.title,
      content: data.content,
      publishedAt: normalizedDate || new Date().toISOString().split('T')[0],
      crawledAt: new Date().toISOString(),
      tags: data.tags.length > 0 ? data.tags : [tag],
      author: data.author
    };
  }

  private generateArticleId(url: string): string {
    return createHash('md5').update(url).digest('hex').slice(0, 12);
  }

  // ============================================================
  // Phase 2: Gemini 분석
  // ============================================================

  async analyze(crawlSessionId?: string): Promise<AnalysisSession> {
    const crawlSession = crawlSessionId
      ? this.storage.loadCrawlSession(crawlSessionId)
      : this.storage.getLatestCrawlSession();

    if (!crawlSession) {
      throw new Error('크롤링 세션을 찾을 수 없습니다. 먼저 crawl()을 실행하세요.');
    }

    const sessionId = this.storage.generateSessionId('analysis');
    const session: AnalysisSession = {
      sessionId,
      crawlSessionId: crawlSession.sessionId,
      analyzedAt: new Date().toISOString(),
      entities: [],
      relations: [],
      summary: '',
      keyFacts: [],
      stats: { articlesAnalyzed: 0, entitiesExtracted: 0, relationsExtracted: 0 }
    };

    console.log(`\n🔬 분석 시작: ${crawlSession.articles.length}개 기사`);

    const model = this.getGemini();
    const entityMap = new Map<string, AnalyzedEntity>(); // 이름 → 엔티티 (중복 제거용)
    const allRelations: AnalyzedRelation[] = [];
    let tempIdCounter = 1;

    for (let i = 0; i < crawlSession.articles.length; i++) {
      const article = crawlSession.articles[i];
      console.log(`  [${i + 1}/${crawlSession.articles.length}] 분석 중: ${article.title.slice(0, 40)}...`);

      try {
        const prompt = ANALYSIS_PROMPT
          .replace('{{TITLE}}', article.title)
          .replace('{{DATE}}', article.publishedAt)
          .replace('{{URL}}', article.url)
          .replace('{{CONTENT}}', article.content.substring(0, 6000));

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        const jsonMatch = responseText.match(/```json\n?([\s\S]*?)\n?```/);
        if (!jsonMatch) {
          console.log(`    ⚠️ JSON 파싱 실패`);
          continue;
        }

        const analysis = JSON.parse(jsonMatch[1]);

        // 엔티티 병합 (같은 이름은 하나로)
        for (const entity of analysis.entities || []) {
          const key = entity.name.toLowerCase();
          if (entityMap.has(key)) {
            // 기존 엔티티에 출처 추가
            const existing = entityMap.get(key)!;
            existing.sourceArticles.push(article.id);
            existing.importance = Math.max(existing.importance, entity.importance);
            // 별칭 병합
            for (const alias of entity.aliases || []) {
              if (!existing.aliases.includes(alias)) {
                existing.aliases.push(alias);
              }
            }
          } else {
            // 새 엔티티
            entityMap.set(key, {
              tempId: `entity_${tempIdCounter++}`,
              name: entity.name,
              type: entity.type,
              aliases: entity.aliases || [],
              role: entity.role,
              importance: entity.importance,
              description: entity.description,
              sourceArticles: [article.id]
            });
          }
        }

        // 관계 수집
        for (const relation of analysis.relations || []) {
          allRelations.push({
            tempId: `relation_${tempIdCounter++}`,
            sourceEntityId: '', // 나중에 매핑
            targetEntityId: '',
            relation: relation.relation,
            context: relation.context,
            date: relation.date,
            confidence: relation.confidence,
            sourceArticles: [article.id],
            // 임시로 이름 저장
            _sourceName: relation.source,
            _targetName: relation.target
          } as any);
        }

        session.stats.articlesAnalyzed++;

        // API 레이트 리밋
        await this.sleep(1000);

      } catch (err) {
        console.log(`    ❌ 분석 실패: ${err}`);
      }
    }

    // 엔티티 배열로 변환
    session.entities = Array.from(entityMap.values());

    // 관계의 엔티티 ID 매핑
    const nameToId = new Map<string, string>();
    for (const entity of session.entities) {
      nameToId.set(entity.name.toLowerCase(), entity.tempId);
      for (const alias of entity.aliases) {
        nameToId.set(alias.toLowerCase(), entity.tempId);
      }
    }

    for (const relation of allRelations) {
      const r = relation as any;
      const sourceId = nameToId.get(r._sourceName?.toLowerCase());
      const targetId = nameToId.get(r._targetName?.toLowerCase());

      if (sourceId && targetId) {
        session.relations.push({
          tempId: r.tempId,
          sourceEntityId: sourceId,
          targetEntityId: targetId,
          relation: r.relation,
          context: r.context,
          date: r.date,
          confidence: r.confidence,
          sourceArticles: r.sourceArticles
        });
      }
    }

    session.stats.entitiesExtracted = session.entities.length;
    session.stats.relationsExtracted = session.relations.length;

    this.storage.saveAnalysisSession(session);

    console.log(`\n✅ 분석 완료`);
    console.log(`   엔티티: ${session.entities.length}개`);
    console.log(`   관계: ${session.relations.length}개`);
    console.log(`📁 저장 위치: .indrascope/analysis/${sessionId}.json`);

    return session;
  }

  // ============================================================
  // Phase 3: 스테이징 (DB 매칭)
  // ============================================================

  async stage(analysisSessionId?: string): Promise<StagingSession> {
    const analysisSession = analysisSessionId
      ? this.storage.loadAnalysisSession(analysisSessionId)
      : this.storage.getLatestAnalysisSession();

    if (!analysisSession) {
      throw new Error('분석 세션을 찾을 수 없습니다. 먼저 analyze()를 실행하세요.');
    }

    const sessionId = this.storage.generateSessionId('staging');
    const session: StagingSession = {
      sessionId,
      analysisSessionId: analysisSession.sessionId,
      stagedAt: new Date().toISOString(),
      nodes: [],
      edges: [],
      stats: {
        nodesToCreate: 0,
        nodesToUpdate: 0,
        nodesToSkip: 0,
        edgesToCreate: 0,
        edgesToUpdate: 0,
        edgesToSkip: 0
      }
    };

    console.log(`\n📋 스테이징 시작: ${analysisSession.entities.length}개 엔티티`);

    // 기존 노드 조회
    const { data: existingNodes } = await supabase
      .from('nodes')
      .select('id, label, type, summary')
      .order('importance_score', { ascending: false });

    const existingNodeMap = new Map<string, any>();
    for (const node of existingNodes || []) {
      existingNodeMap.set(node.label.toLowerCase(), node);
    }

    // 크롤링 세션에서 URL 가져오기
    const crawlSession = this.storage.loadCrawlSession(analysisSession.crawlSessionId);
    const articleIdToUrl = new Map<string, string>();
    for (const article of crawlSession?.articles || []) {
      articleIdToUrl.set(article.id, article.url);
    }

    // 노드 스테이징
    const tempIdToAction = new Map<string, StagedNode>();

    for (const entity of analysisSession.entities) {
      const existing = this.findMatchingNode(entity, existingNodeMap);
      const sources = entity.sourceArticles.map(id => articleIdToUrl.get(id) || id);

      if (existing) {
        const stagedNode: StagedNode = {
          tempId: entity.tempId,
          action: 'UPDATE',
          existingNodeId: existing.id,
          data: {
            label: existing.label, // 기존 이름 유지
            type: entity.type,
            importance_score: entity.importance,
            summary: entity.description
          },
          matchReason: `기존 노드 "${existing.label}"와 매칭됨`,
          sources
        };
        session.nodes.push(stagedNode);
        session.stats.nodesToUpdate++;
        tempIdToAction.set(entity.tempId, stagedNode);
      } else {
        const stagedNode: StagedNode = {
          tempId: entity.tempId,
          action: 'CREATE',
          data: {
            label: entity.name,
            type: entity.type,
            importance_score: entity.importance,
            summary: entity.description
          },
          matchReason: '새로운 엔티티',
          sources
        };
        session.nodes.push(stagedNode);
        session.stats.nodesToCreate++;
        tempIdToAction.set(entity.tempId, stagedNode);
      }
    }

    // 엣지 스테이징
    for (const relation of analysisSession.relations) {
      const sourceNode = tempIdToAction.get(relation.sourceEntityId);
      const targetNode = tempIdToAction.get(relation.targetEntityId);

      if (!sourceNode || !targetNode) continue;

      const sources = relation.sourceArticles.map(id => articleIdToUrl.get(id) || id);

      const stagedEdge: StagedEdge = {
        tempId: relation.tempId,
        action: 'CREATE',
        sourceNodeTempId: relation.sourceEntityId,
        targetNodeTempId: relation.targetEntityId,
        data: {
          relation: relation.relation,
          evidence_url: sources[0] || '',
          event_date: relation.date
        },
        sources
      };

      session.edges.push(stagedEdge);
      session.stats.edgesToCreate++;
    }

    this.storage.saveStagingSession(session);

    console.log(`\n✅ 스테이징 완료`);
    console.log(`   노드: ${session.stats.nodesToCreate} 생성, ${session.stats.nodesToUpdate} 업데이트`);
    console.log(`   엣지: ${session.stats.edgesToCreate} 생성`);
    console.log(`📁 저장 위치: .indrascope/staging/${sessionId}.json`);

    return session;
  }

  private findMatchingNode(entity: AnalyzedEntity, existingMap: Map<string, any>): any | null {
    // 정확한 이름 매칭
    if (existingMap.has(entity.name.toLowerCase())) {
      return existingMap.get(entity.name.toLowerCase());
    }

    // 별칭 매칭
    for (const alias of entity.aliases) {
      if (existingMap.has(alias.toLowerCase())) {
        return existingMap.get(alias.toLowerCase());
      }
    }

    // 부분 매칭 (포함 관계)
    for (const [key, node] of Array.from(existingMap.entries())) {
      if (key.includes(entity.name.toLowerCase()) ||
          entity.name.toLowerCase().includes(key)) {
        return node;
      }
    }

    return null;
  }

  // ============================================================
  // Phase 4: 업로드
  // ============================================================

  async upload(stagingSessionId?: string): Promise<UploadResult> {
    const stagingSession = stagingSessionId
      ? this.storage.loadStagingSession(stagingSessionId)
      : this.storage.getLatestStagingSession();

    if (!stagingSession) {
      throw new Error('스테이징 세션을 찾을 수 없습니다. 먼저 stage()를 실행하세요.');
    }

    const sessionId = this.storage.generateSessionId('upload');
    const result: UploadResult = {
      sessionId,
      stagingSessionId: stagingSession.sessionId,
      uploadedAt: new Date().toISOString(),
      results: {
        nodesCreated: 0,
        nodesUpdated: 0,
        edgesCreated: 0,
        edgesUpdated: 0,
        errors: []
      }
    };

    console.log(`\n🚀 업로드 시작`);

    // tempId → 실제 DB ID 매핑
    const tempIdToDbId = new Map<string, string>();

    // 노드 업로드
    for (const node of stagingSession.nodes) {
      try {
        if (node.action === 'CREATE') {
          const { data, error } = await supabase
            .from('nodes')
            .insert({
              label: node.data.label,
              type: node.data.type,
              importance_score: node.data.importance_score,
              summary: `${node.data.summary}\n■ 출처: ${node.sources[0] || ''}`
            })
            .select('id')
            .single();

          if (error) throw error;
          tempIdToDbId.set(node.tempId, data.id);
          result.results.nodesCreated++;
          console.log(`  ✅ 노드 생성: ${node.data.label}`);

        } else if (node.action === 'UPDATE' && node.existingNodeId) {
          tempIdToDbId.set(node.tempId, node.existingNodeId);

          const { error } = await supabase
            .from('nodes')
            .update({
              importance_score: node.data.importance_score,
              updated_at: new Date().toISOString()
            })
            .eq('id', node.existingNodeId);

          if (error) throw error;
          result.results.nodesUpdated++;
          console.log(`  🔄 노드 업데이트: ${node.data.label}`);
        }
      } catch (err: any) {
        result.results.errors.push({ item: `node:${node.data.label}`, error: err.message });
        console.log(`  ❌ 노드 실패: ${node.data.label} - ${err.message}`);
      }
    }

    // 엣지 업로드
    for (const edge of stagingSession.edges) {
      try {
        const sourceId = tempIdToDbId.get(edge.sourceNodeTempId);
        const targetId = tempIdToDbId.get(edge.targetNodeTempId);

        if (!sourceId || !targetId) {
          throw new Error('소스 또는 타겟 노드를 찾을 수 없음');
        }

        const { error } = await supabase
          .from('edges')
          .insert({
            source_id: sourceId,
            target_id: targetId,
            relation: edge.data.relation,
            evidence_url: edge.data.evidence_url,
            event_date: edge.data.event_date,
            is_verified: false
          });

        if (error) throw error;
        result.results.edgesCreated++;
        console.log(`  ✅ 관계 생성: ${edge.data.relation.slice(0, 30)}...`);

      } catch (err: any) {
        result.results.errors.push({ item: `edge:${edge.tempId}`, error: err.message });
        console.log(`  ❌ 관계 실패: ${err.message}`);
      }
    }

    this.storage.saveUploadResult(result);

    console.log(`\n✅ 업로드 완료`);
    console.log(`   노드: ${result.results.nodesCreated} 생성, ${result.results.nodesUpdated} 업데이트`);
    console.log(`   관계: ${result.results.edgesCreated} 생성`);
    console.log(`   오류: ${result.results.errors.length}건`);

    return result;
  }

  // ============================================================
  // 유틸리티
  // ============================================================

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // 스토리지 접근
  getStorage(): LocalStorage {
    return this.storage;
  }
}
