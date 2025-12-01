/**
 * INDRASCOPE Graph Enhancer
 *
 * Gemini AI를 사용하여 새 기사를 분석하고
 * 기존 지식 그래프를 자동으로 강화하는 시스템
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabase } from '../supabase';

// ============================================================
// 타입 정의
// ============================================================

interface ExtractedEntity {
  name: string;
  type: 'PERSON' | 'COMPANY' | 'EVENT';
  aliases: string[];
  role: string;           // 이 기사에서의 역할
  importance: number;     // 1-10
  description: string;
}

interface ExtractedRelation {
  source: string;         // 엔티티 이름
  target: string;         // 엔티티 이름
  relation: string;       // 구체적 관계 (행위 기반)
  context: string;        // 관계의 맥락
  date?: string;          // 사건 날짜
  confidence: number;     // 0.0-1.0
}

interface AnalysisResult {
  entities: ExtractedEntity[];
  relations: ExtractedRelation[];
  summary: string;
  keyFacts: string[];
}

interface ExistingNode {
  id: string;
  label: string;
  type: string;
  aliases?: string[];
  summary?: string;
}

// ============================================================
// Gemini 프롬프트
// ============================================================

const ANALYSIS_PROMPT = `당신은 INDRA - 탐사보도 인텔리전스 분석 에이전트입니다.

## 임무
뉴스 기사를 분석하여 지식 그래프 데이터를 추출합니다.

## 기존 노드 정보
다음은 이미 데이터베이스에 있는 인물/기관입니다. 동일한 대상이 기사에 나오면 이 이름을 그대로 사용하세요:
{{EXISTING_NODES}}

## 추출 규칙

### 1. 엔티티 추출
- **PERSON**: 실명이 나온 인물만 (직책만 나온 경우 제외)
- **COMPANY**: 기업, 정당, 기관, 대학 등
- **EVENT**: 구체적 사건, 수사, 재판 등

### 2. 관계 추출
- 반드시 **구체적 행위** 기반으로 작성
- 나쁜 예: "관련", "연결", "소속"
- 좋은 예: "【증언】 편입 과정 폭로", "【수혜】 등록금 1,179만원 지원받음"

### 3. 기존 노드 매칭
- "김 원내대표" → "김병기" (기존 노드명 사용)
- "숭실대" → "숭실대학교" (기존 노드명 사용)
- 새로운 인물/기관은 새 이름으로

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
{{CONTENT}}
`;

// ============================================================
// GraphEnhancer 클래스
// ============================================================

export class GraphEnhancer {
  private genAI: GoogleGenerativeAI;
  private model: any;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY not found');

    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({
      model: 'gemini-3-pro-preview',
      generationConfig: {
        temperature: 0.1,  // 일관된 출력
        maxOutputTokens: 8192,  // 3.0 Pro는 최대 65,536 지원
      }
    });
  }

  /**
   * 새 기사 분석 및 그래프 강화
   */
  async enhanceFromArticle(article: {
    title: string;
    content: string;
    url: string;
    publishedAt: string;
  }): Promise<{
    nodesAdded: number;
    nodesUpdated: number;
    edgesAdded: number;
    edgesUpdated: number;
  }> {
    console.log(`\n📰 분석 시작: ${article.title}`);

    // 1. 기존 노드 조회
    const existingNodes = await this.getExistingNodes();
    console.log(`📊 기존 노드 수: ${existingNodes.length}`);

    // 2. Gemini 분석
    const analysis = await this.analyzeArticle(article, existingNodes);
    console.log(`🔍 추출된 엔티티: ${analysis.entities.length}`);
    console.log(`🔗 추출된 관계: ${analysis.relations.length}`);

    // 3. 그래프 업데이트
    const result = await this.updateGraph(analysis, article, existingNodes);

    console.log(`✅ 완료: +${result.nodesAdded} 노드, +${result.edgesAdded} 관계`);
    return result;
  }

  /**
   * 기존 노드 조회
   */
  private async getExistingNodes(): Promise<ExistingNode[]> {
    const { data, error } = await supabase
      .from('nodes')
      .select('id, label, type, summary')
      .order('importance_score', { ascending: false })
      .limit(100);  // 상위 100개만

    if (error) throw error;
    return data || [];
  }

  /**
   * Gemini로 기사 분석
   */
  private async analyzeArticle(
    article: { title: string; content: string; url: string; publishedAt: string },
    existingNodes: ExistingNode[]
  ): Promise<AnalysisResult> {
    // 기존 노드 목록 생성
    const nodeList = existingNodes
      .map(n => `- ${n.label} (${n.type})`)
      .join('\n');

    // 프롬프트 생성
    const prompt = ANALYSIS_PROMPT
      .replace('{{EXISTING_NODES}}', nodeList || '(없음)')
      .replace('{{TITLE}}', article.title)
      .replace('{{DATE}}', article.publishedAt)
      .replace('{{URL}}', article.url)
      .replace('{{CONTENT}}', article.content.substring(0, 6000));

    // Gemini 호출
    const result = await this.model.generateContent(prompt);
    const responseText = result.response.text();

    // JSON 파싱
    const jsonMatch = responseText.match(/```json\n?([\s\S]*?)\n?```/);
    if (!jsonMatch) {
      console.error('JSON 파싱 실패:', responseText.substring(0, 500));
      throw new Error('Invalid JSON response from Gemini');
    }

    return JSON.parse(jsonMatch[1]) as AnalysisResult;
  }

  /**
   * 그래프 업데이트
   */
  private async updateGraph(
    analysis: AnalysisResult,
    article: { url: string; publishedAt: string },
    existingNodes: ExistingNode[]
  ): Promise<{
    nodesAdded: number;
    nodesUpdated: number;
    edgesAdded: number;
    edgesUpdated: number;
  }> {
    let nodesAdded = 0, nodesUpdated = 0, edgesAdded = 0, edgesUpdated = 0;

    // 엔티티명 → 노드ID 매핑
    const nameToId = new Map<string, string>();

    // 1. 엔티티 처리
    for (const entity of analysis.entities) {
      const existing = this.findMatchingNode(entity.name, entity.aliases, existingNodes);

      if (existing) {
        // 기존 노드 업데이트 (정보 추가)
        await this.updateExistingNode(existing.id, entity, article);
        nameToId.set(entity.name, existing.id);
        nodesUpdated++;
      } else {
        // 새 노드 생성
        const newId = await this.createNewNode(entity, article);
        nameToId.set(entity.name, newId);
        nodesAdded++;
      }

      // 별칭도 매핑
      for (const alias of entity.aliases) {
        nameToId.set(alias, nameToId.get(entity.name)!);
      }
    }

    // 2. 관계 처리
    for (const relation of analysis.relations) {
      const sourceId = nameToId.get(relation.source) ||
                       this.findNodeIdByName(relation.source, existingNodes);
      const targetId = nameToId.get(relation.target) ||
                       this.findNodeIdByName(relation.target, existingNodes);

      if (!sourceId || !targetId) {
        console.warn(`⚠️ 관계 스킵: ${relation.source} → ${relation.target} (노드 없음)`);
        continue;
      }

      const existingEdge = await this.findExistingEdge(sourceId, targetId, relation.relation);

      if (existingEdge) {
        // 기존 관계 강화 (증거 추가)
        await this.updateExistingEdge(existingEdge.id, relation, article);
        edgesUpdated++;
      } else {
        // 새 관계 생성
        await this.createNewEdge(sourceId, targetId, relation, article);
        edgesAdded++;
      }
    }

    return { nodesAdded, nodesUpdated, edgesAdded, edgesUpdated };
  }

  /**
   * 기존 노드 매칭 (이름 또는 별칭으로)
   */
  private findMatchingNode(
    name: string,
    aliases: string[],
    existingNodes: ExistingNode[]
  ): ExistingNode | null {
    const searchTerms = [name, ...aliases].map(s => s.toLowerCase());

    for (const node of existingNodes) {
      const nodeTerms = [
        node.label.toLowerCase(),
        ...(node.aliases || []).map(a => a.toLowerCase())
      ];

      for (const term of searchTerms) {
        if (nodeTerms.some(nt => nt.includes(term) || term.includes(nt))) {
          return node;
        }
      }
    }
    return null;
  }

  /**
   * 이름으로 노드 ID 찾기
   */
  private findNodeIdByName(name: string, existingNodes: ExistingNode[]): string | null {
    const node = existingNodes.find(n =>
      n.label.toLowerCase().includes(name.toLowerCase()) ||
      name.toLowerCase().includes(n.label.toLowerCase())
    );
    return node?.id || null;
  }

  /**
   * 기존 엣지 찾기
   */
  private async findExistingEdge(
    sourceId: string,
    targetId: string,
    relation: string
  ): Promise<{ id: string } | null> {
    const { data } = await supabase
      .from('edges')
      .select('id')
      .eq('source_id', sourceId)
      .eq('target_id', targetId)
      .single();

    return data;
  }

  /**
   * 기존 노드 업데이트
   */
  private async updateExistingNode(
    nodeId: string,
    entity: ExtractedEntity,
    article: { url: string }
  ): Promise<void> {
    // 현재 노드 조회
    const { data: current } = await supabase
      .from('nodes')
      .select('summary, importance_score')
      .eq('id', nodeId)
      .single();

    if (!current) return;

    // summary에 새 정보 추가
    const updatedSummary = current.summary
      ? `${current.summary}\n■ 추가 정보: ${entity.description} (출처: ${article.url})`
      : entity.description;

    await supabase
      .from('nodes')
      .update({
        summary: updatedSummary.substring(0, 2000),  // 길이 제한
        importance_score: Math.max(current.importance_score || 0, entity.importance),
        updated_at: new Date().toISOString()
      })
      .eq('id', nodeId);
  }

  /**
   * 새 노드 생성
   */
  private async createNewNode(
    entity: ExtractedEntity,
    article: { url: string; publishedAt: string }
  ): Promise<string> {
    const { data, error } = await supabase
      .from('nodes')
      .insert({
        label: entity.name,
        type: entity.type,
        importance_score: entity.importance,
        summary: `${entity.description}\n■ 출처: ${article.url}`,
        created_at: article.publishedAt
      })
      .select('id')
      .single();

    if (error) throw error;
    return data.id;
  }

  /**
   * 기존 엣지 업데이트 (증거 추가)
   */
  private async updateExistingEdge(
    edgeId: string,
    relation: ExtractedRelation,
    article: { url: string }
  ): Promise<void> {
    // 증거 URL이 다르면 추가 기록
    const { data: current } = await supabase
      .from('edges')
      .select('evidence_url, relation')
      .eq('id', edgeId)
      .single();

    if (!current) return;

    // 관계 설명 강화
    const enhancedRelation = current.relation.includes('【')
      ? current.relation
      : `${current.relation} + ${relation.relation}`;

    await supabase
      .from('edges')
      .update({
        relation: enhancedRelation.substring(0, 500),
        updated_at: new Date().toISOString()
      })
      .eq('id', edgeId);
  }

  /**
   * 새 엣지 생성
   */
  private async createNewEdge(
    sourceId: string,
    targetId: string,
    relation: ExtractedRelation,
    article: { url: string; publishedAt: string }
  ): Promise<void> {
    await supabase
      .from('edges')
      .insert({
        source_id: sourceId,
        target_id: targetId,
        relation: relation.relation,
        evidence_url: article.url,
        event_date: relation.date || article.publishedAt,
        is_verified: false,
        created_at: new Date().toISOString()
      });
  }
}

// ============================================================
// 사용 예시
// ============================================================

/*
const enhancer = new GraphEnhancer();

// 새 기사 분석 및 그래프 강화
const result = await enhancer.enhanceFromArticle({
  title: '김병기 의원, 새로운 의혹 제기',
  content: '김병기 더불어민주당 원내대표가...',
  url: 'https://newstapa.org/article/xxxxx',
  publishedAt: '2025-12-02'
});

console.log(result);
// { nodesAdded: 2, nodesUpdated: 3, edgesAdded: 5, edgesUpdated: 1 }
*/
