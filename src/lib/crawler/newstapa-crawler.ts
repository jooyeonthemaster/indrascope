/**
 * INDRASCOPE 뉴스타파 크롤러
 *
 * Playwright를 사용하여 뉴스타파 기사를 크롤링
 * 태그별, 날짜별 크롤링 지원
 */

// Note: Playwright는 서버사이드에서만 실행 가능
// npm install playwright 필요

interface CrawledArticle {
  title: string;
  content: string;
  url: string;
  publishedAt: string;
  tags: string[];
  author?: string;
}

interface CrawlOptions {
  tag?: string;           // 특정 태그만 크롤링
  startDate?: string;     // 시작 날짜 (YYYY-MM-DD)
  endDate?: string;       // 종료 날짜 (YYYY-MM-DD)
  maxArticles?: number;   // 최대 크롤링 수
  delay?: number;         // 요청 간 딜레이 (ms)
}

export class NewstapaCrawler {
  private baseUrl = 'https://newstapa.org';
  private delay: number;

  constructor(delay: number = 2000) {
    this.delay = delay;  // 기본 2초 딜레이 (예의 바른 크롤링)
  }

  /**
   * 태그별 기사 목록 크롤링
   */
  async crawlByTag(tag: string, options: CrawlOptions = {}): Promise<CrawledArticle[]> {
    // Dynamic import for server-side only
    const { chromium } = await import('playwright');

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: 'INDRASCOPE NewsGraph Bot (research purpose)'
    });
    const page = await context.newPage();

    const articles: CrawledArticle[] = [];
    const maxArticles = options.maxArticles || 50;

    try {
      // 태그 페이지 접근
      const tagUrl = `${this.baseUrl}/tags/${encodeURIComponent(tag)}`;
      console.log(`🔍 크롤링 시작: ${tagUrl}`);

      await page.goto(tagUrl, { waitUntil: 'networkidle' });

      // 기사 링크 수집
      const articleLinks = await page.$$eval('article a[href*="/article/"]', (links) =>
        links.map((a) => (a as HTMLAnchorElement).href)
      );

      const uniqueLinks = Array.from(new Set(articleLinks)).slice(0, maxArticles);
      console.log(`📰 발견된 기사: ${uniqueLinks.length}건`);

      // 각 기사 크롤링
      for (const articleUrl of uniqueLinks) {
        try {
          const article = await this.crawlArticle(page, articleUrl);
          if (article) {
            articles.push(article);
            console.log(`✅ 크롤링 완료: ${article.title}`);
          }

          // 예의 바른 크롤링을 위한 딜레이
          await this.sleep(this.delay);
        } catch (err) {
          console.error(`❌ 기사 크롤링 실패: ${articleUrl}`, err);
        }
      }

    } finally {
      await browser.close();
    }

    return articles;
  }

  /**
   * 단일 기사 크롤링
   */
  private async crawlArticle(page: any, url: string): Promise<CrawledArticle | null> {
    await page.goto(url, { waitUntil: 'networkidle' });

    // 기사 정보 추출
    const data = await page.evaluate(() => {
      // 제목
      const titleEl = document.querySelector('h1');
      const title = titleEl?.textContent?.trim() || '';

      // 본문 (여러 가능한 셀렉터 시도)
      const contentEl = document.querySelector('article .content') ||
                        document.querySelector('.article-content') ||
                        document.querySelector('article');

      let content = '';
      if (contentEl) {
        // 본문 텍스트만 추출 (광고, 관련기사 제외)
        const paragraphs = contentEl.querySelectorAll('p');
        content = Array.from(paragraphs)
          .map((p) => (p as HTMLElement).textContent?.trim())
          .filter((text) => text && text.length > 20)
          .join('\n\n');
      }

      // 날짜
      const dateEl = document.querySelector('time') ||
                     document.querySelector('[datetime]') ||
                     document.querySelector('.date');
      let publishedAt = '';
      if (dateEl) {
        publishedAt = dateEl.getAttribute('datetime') ||
                      (dateEl as HTMLElement).textContent?.trim() || '';
      }

      // 태그
      const tagEls = document.querySelectorAll('a[href*="/tags/"]');
      const tags = Array.from(tagEls)
        .map((el) => (el as HTMLElement).textContent?.trim())
        .filter((t): t is string => !!t);

      // 저자
      const authorEl = document.querySelector('.author') ||
                       document.querySelector('[rel="author"]');
      const author = authorEl?.textContent?.trim();

      return { title, content, publishedAt, tags, author };
    });

    if (!data.title || !data.content) {
      return null;
    }

    // 날짜 포맷 정규화
    let normalizedDate = data.publishedAt;
    if (normalizedDate) {
      // 다양한 날짜 형식 처리
      const dateMatch = normalizedDate.match(/\d{4}[-./]\d{2}[-./]\d{2}/);
      if (dateMatch) {
        normalizedDate = dateMatch[0].replace(/[./]/g, '-');
      }
    }

    return {
      title: data.title,
      content: data.content,
      url: url,
      publishedAt: normalizedDate || new Date().toISOString().split('T')[0],
      tags: data.tags,
      author: data.author
    };
  }

  /**
   * 전체 파이프라인: 크롤링 → 분석 → 그래프 강화
   */
  async crawlAndEnhance(tag: string, options: CrawlOptions = {}): Promise<{
    crawled: number;
    enhanced: number;
    nodesAdded: number;
    edgesAdded: number;
  }> {
    // 크롤링
    const articles = await this.crawlByTag(tag, options);
    console.log(`\n📊 크롤링 완료: ${articles.length}건`);

    // GraphEnhancer import
    const { GraphEnhancer } = await import('../analysis/graph-enhancer');
    const enhancer = new GraphEnhancer();

    let enhanced = 0;
    let totalNodesAdded = 0;
    let totalEdgesAdded = 0;

    // 각 기사 분석 및 그래프 강화
    for (const article of articles) {
      try {
        const result = await enhancer.enhanceFromArticle(article);
        enhanced++;
        totalNodesAdded += result.nodesAdded;
        totalEdgesAdded += result.edgesAdded;

        console.log(`🔄 강화 완료 [${enhanced}/${articles.length}]: +${result.nodesAdded} 노드, +${result.edgesAdded} 관계`);

        // API 레이트 리밋 고려
        await this.sleep(1000);
      } catch (err) {
        console.error(`❌ 분석 실패: ${article.title}`, err);
      }
    }

    return {
      crawled: articles.length,
      enhanced,
      nodesAdded: totalNodesAdded,
      edgesAdded: totalEdgesAdded
    };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ============================================================
// CLI 사용 예시 (scripts/crawl.ts 에서 사용)
// ============================================================

/*
import { NewstapaCrawler } from '@/lib/crawler/newstapa-crawler';

const crawler = new NewstapaCrawler();

// 특정 태그 크롤링 및 그래프 강화
const result = await crawler.crawlAndEnhance('김병기', {
  maxArticles: 20,
  delay: 3000  // 3초 딜레이
});

console.log(`
====================================
크롤링 & 강화 완료
------------------------------------
크롤링된 기사: ${result.crawled}건
분석 완료: ${result.enhanced}건
추가된 노드: ${result.nodesAdded}개
추가된 관계: ${result.edgesAdded}개
====================================
`);
*/
