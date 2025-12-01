# INDRASCOPE Changelog

## 2025-12-02 16:30 - [REFACTOR] 4단계 파이프라인 아키텍처

**Changed Files**:
- src/lib/pipeline/types.ts (New: 117 lines)
- src/lib/pipeline/storage.ts (New: 142 lines)
- src/lib/pipeline/pipeline.ts (New: 450 lines)
- src/lib/pipeline/index.ts (New: 15 lines)
- scripts/pipeline.ts (New: 180 lines)
- package.json (scripts 업데이트)
- .gitignore (/.indrascope/ 추가)

**Changes**:
- 4단계 분리 파이프라인:
  1. crawl: 크롤링 → 로컬 JSON 저장
  2. analyze: Gemini 분석 → 로컬 JSON 저장
  3. stage: DB 매칭 및 스테이징 → 로컬 JSON 저장
  4. upload: 검토 후 Supabase 배치 업로드
- 로컬 스토리지 매니저 (`.indrascope/` 폴더)
- 세션 체인 추적 (크롤링 → 분석 → 스테이징 연결)
- review 명령어로 업로드 전 검토 가능

**Reason**:
- 사용자 피드백: "매번 슈퍼베이스 sql을 실행하는건 이상하잔항"
- 즉시 DB 저장 방식의 문제점:
  - 검토 없이 바로 저장
  - 실수 시 롤백 어려움
  - 배치 처리 불가

**Impact**:
- 데이터 품질 검토 후 업로드 가능
- 중간 결과 로컬 저장으로 디버깅 용이
- 단계별 재실행 가능 (분석만 다시, 스테이징만 다시 등)

---

## 2025-12-02 15:30 - [ADD] Gemini AI 자동 그래프 강화 시스템

**Changed Files**:
- src/lib/analysis/graph-enhancer.ts (New: 467 lines)
- src/lib/crawler/newstapa-crawler.ts (New: 178 lines)
- src/app/api/enhance/route.ts (New: 66 lines)
- scripts/crawl-and-enhance.ts (New: 82 lines)
- package.json (Before: 37 lines → After: 42 lines)

**Changes**:
- GraphEnhancer 클래스 구현: Gemini API로 기사 분석 및 그래프 자동 강화
- NewstapaCrawler 클래스 구현: Playwright 기반 뉴스타파 크롤러
- /api/enhance API 엔드포인트 추가
- CLI 크롤링 스크립트 추가 (npm run crawl)
- playwright, tsx 의존성 추가

**Reason**:
- 사용자 요청: "제미나이 api로 데이터 수집이랑 노드 연결 업데이트 자동화"
- 수동 데이터 입력 대신 자동화된 기사 분석 및 그래프 강화 필요

**Impact**:
- 새 기사를 자동으로 분석하여 기존 그래프에 노드/관계 추가 가능
- 기존 노드와 매칭하여 중복 방지 및 정보 축적
- 크롤링 → 분석 → DB 업데이트 파이프라인 완성

---

## 2025-12-02 14:00 - [ADD] 김병기 테스트 데이터 v2 (이벤트 중심 구조)

**Changed Files**:
- supabase/seed_kimbyungki_v2.sql (New: ~300 lines)

**Changes**:
- 이벤트 중심 구조로 재설계
- 관계명에 【역할】 접두사 추가 (구체적 행위 기반)
- 노드 요약에 상세 설명 추가

**Reason**:
- 사용자 피드백: "전 보좌직원 B씨는 왜 여기 있는거지? 뭘 증언한거지?"
- 평면적 구조 → 사건 중심 입체적 구조 개선

**Tried But Failed Approaches**:
- v1 구조: 인물-인물 직접 연결 → 맥락 부족으로 실패

---

## 2025-12-02 13:00 - [ADD] 김병기 테스트 데이터 v1

**Changed Files**:
- supabase/seed_kimbyungki.sql (New: ~400 lines)

**Changes**:
- 뉴스타파 김병기 관련 기사 16건 분석
- 32개 노드 (PERSON 12, COMPANY 13, EVENT 7)
- 45개 관계 생성

**Reason**:
- 시스템 테스트용 실제 데이터 필요

**Tried But Failed Approaches**:
- 첫 시도: string ID 사용 ('kb-p001') → UUID 타입 에러
- 수정: UUID 형식으로 변경 ('a0000001-0001-0001-0001-000000000001')
