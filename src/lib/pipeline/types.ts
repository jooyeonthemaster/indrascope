/**
 * INDRASCOPE 파이프라인 타입 정의
 */

// ============================================================
// Phase 1: 크롤링 결과 (Raw)
// ============================================================

export interface RawArticle {
  id: string;                    // 고유 ID (URL 해시)
  url: string;
  title: string;
  content: string;
  publishedAt: string;
  crawledAt: string;
  tags: string[];
  author?: string;
}

export interface CrawlSession {
  sessionId: string;
  tag: string;
  startedAt: string;
  completedAt?: string;
  articles: RawArticle[];
  stats: {
    total: number;
    success: number;
    failed: number;
  };
}

// ============================================================
// Phase 2: Gemini 분석 결과 (Analyzed)
// ============================================================

export interface AnalyzedEntity {
  tempId: string;                // 임시 ID (나중에 UUID로 변환)
  name: string;
  type: 'PERSON' | 'COMPANY' | 'EVENT';
  aliases: string[];
  role: string;
  importance: number;            // 1-10
  description: string;
  sourceArticles: string[];      // 출처 기사 ID 목록
}

export interface AnalyzedRelation {
  tempId: string;
  sourceEntityId: string;        // 임시 엔티티 ID
  targetEntityId: string;
  relation: string;
  context: string;
  date?: string;
  confidence: number;            // 0.0-1.0
  sourceArticles: string[];
}

export interface AnalysisSession {
  sessionId: string;
  crawlSessionId: string;
  analyzedAt: string;
  entities: AnalyzedEntity[];
  relations: AnalyzedRelation[];
  summary: string;
  keyFacts: string[];
  stats: {
    articlesAnalyzed: number;
    entitiesExtracted: number;
    relationsExtracted: number;
  };
}

// ============================================================
// Phase 3: 스테이징 (검토용)
// ============================================================

export interface StagedNode {
  tempId: string;
  action: 'CREATE' | 'UPDATE' | 'SKIP';
  existingNodeId?: string;       // UPDATE인 경우 기존 노드 ID
  data: {
    label: string;
    type: 'PERSON' | 'COMPANY' | 'EVENT';
    importance_score: number;
    summary: string;
  };
  matchReason?: string;          // 왜 매칭되었는지 또는 왜 새로 생성하는지
  sources: string[];             // 출처 URL 목록
}

export interface StagedEdge {
  tempId: string;
  action: 'CREATE' | 'UPDATE' | 'SKIP';
  existingEdgeId?: string;
  sourceNodeTempId: string;
  targetNodeTempId: string;
  data: {
    relation: string;
    evidence_url: string;
    event_date?: string;
  };
  sources: string[];
}

export interface StagingSession {
  sessionId: string;
  analysisSessionId: string;
  stagedAt: string;
  nodes: StagedNode[];
  edges: StagedEdge[];
  stats: {
    nodesToCreate: number;
    nodesToUpdate: number;
    nodesToSkip: number;
    edgesToCreate: number;
    edgesToUpdate: number;
    edgesToSkip: number;
  };
}

// ============================================================
// Phase 4: 업로드 결과
// ============================================================

export interface UploadResult {
  sessionId: string;
  stagingSessionId: string;
  uploadedAt: string;
  results: {
    nodesCreated: number;
    nodesUpdated: number;
    edgesCreated: number;
    edgesUpdated: number;
    errors: Array<{ item: string; error: string }>;
  };
}
