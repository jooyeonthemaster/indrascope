/**
 * INDRASCOPE 로컬 스토리지 매니저
 *
 * 파이프라인 각 단계의 결과를 로컬 JSON 파일로 저장/관리
 */

import * as fs from 'fs';
import * as path from 'path';
import type {
  CrawlSession,
  AnalysisSession,
  StagingSession,
  UploadResult
} from './types';

// 데이터 저장 경로
const DATA_DIR = path.join(process.cwd(), '.indrascope');
const CRAWL_DIR = path.join(DATA_DIR, 'crawl');
const ANALYSIS_DIR = path.join(DATA_DIR, 'analysis');
const STAGING_DIR = path.join(DATA_DIR, 'staging');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

export class LocalStorage {
  constructor() {
    // 디렉토리 생성
    [DATA_DIR, CRAWL_DIR, ANALYSIS_DIR, STAGING_DIR, UPLOAD_DIR].forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  // ============================================================
  // 세션 ID 생성
  // ============================================================

  generateSessionId(prefix: string): string {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const time = new Date().toISOString().slice(11, 19).replace(/:/g, '');
    const random = Math.random().toString(36).substring(2, 6);
    return `${prefix}_${date}_${time}_${random}`;
  }

  // ============================================================
  // Crawl Session 저장/로드
  // ============================================================

  saveCrawlSession(session: CrawlSession): string {
    const filePath = path.join(CRAWL_DIR, `${session.sessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(session, null, 2), 'utf-8');
    console.log(`💾 크롤링 세션 저장: ${filePath}`);
    return filePath;
  }

  loadCrawlSession(sessionId: string): CrawlSession | null {
    const filePath = path.join(CRAWL_DIR, `${sessionId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  listCrawlSessions(): string[] {
    return fs.readdirSync(CRAWL_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => f.replace('.json', ''))
      .sort()
      .reverse();
  }

  // ============================================================
  // Analysis Session 저장/로드
  // ============================================================

  saveAnalysisSession(session: AnalysisSession): string {
    const filePath = path.join(ANALYSIS_DIR, `${session.sessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(session, null, 2), 'utf-8');
    console.log(`💾 분석 세션 저장: ${filePath}`);
    return filePath;
  }

  loadAnalysisSession(sessionId: string): AnalysisSession | null {
    const filePath = path.join(ANALYSIS_DIR, `${sessionId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  listAnalysisSessions(): string[] {
    return fs.readdirSync(ANALYSIS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => f.replace('.json', ''))
      .sort()
      .reverse();
  }

  // ============================================================
  // Staging Session 저장/로드
  // ============================================================

  saveStagingSession(session: StagingSession): string {
    const filePath = path.join(STAGING_DIR, `${session.sessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(session, null, 2), 'utf-8');
    console.log(`💾 스테이징 세션 저장: ${filePath}`);
    return filePath;
  }

  loadStagingSession(sessionId: string): StagingSession | null {
    const filePath = path.join(STAGING_DIR, `${sessionId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  listStagingSessions(): string[] {
    return fs.readdirSync(STAGING_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => f.replace('.json', ''))
      .sort()
      .reverse();
  }

  // ============================================================
  // Upload Result 저장/로드
  // ============================================================

  saveUploadResult(result: UploadResult): string {
    const filePath = path.join(UPLOAD_DIR, `${result.sessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(result, null, 2), 'utf-8');
    console.log(`💾 업로드 결과 저장: ${filePath}`);
    return filePath;
  }

  loadUploadResult(sessionId: string): UploadResult | null {
    const filePath = path.join(UPLOAD_DIR, `${sessionId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  // ============================================================
  // 유틸리티
  // ============================================================

  getLatestCrawlSession(): CrawlSession | null {
    const sessions = this.listCrawlSessions();
    if (sessions.length === 0) return null;
    return this.loadCrawlSession(sessions[0]);
  }

  getLatestAnalysisSession(): AnalysisSession | null {
    const sessions = this.listAnalysisSessions();
    if (sessions.length === 0) return null;
    return this.loadAnalysisSession(sessions[0]);
  }

  getLatestStagingSession(): StagingSession | null {
    const sessions = this.listStagingSessions();
    if (sessions.length === 0) return null;
    return this.loadStagingSession(sessions[0]);
  }

  // 세션 체인 확인 (크롤링 → 분석 → 스테이징 연결)
  getSessionChain(stagingSessionId: string): {
    staging: StagingSession | null;
    analysis: AnalysisSession | null;
    crawl: CrawlSession | null;
  } {
    const staging = this.loadStagingSession(stagingSessionId);
    if (!staging) return { staging: null, analysis: null, crawl: null };

    const analysis = this.loadAnalysisSession(staging.analysisSessionId);
    if (!analysis) return { staging, analysis: null, crawl: null };

    const crawl = this.loadCrawlSession(analysis.crawlSessionId);
    return { staging, analysis, crawl };
  }

  // 데이터 폴더 경로 반환
  getDataDir(): string {
    return DATA_DIR;
  }
}
