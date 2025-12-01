import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = process.env.GEMINI_API_KEY!;

if (!apiKey) {
  console.warn('Gemini API Key가 설정되지 않았습니다.');
}

const genAI = new GoogleGenerativeAI(apiKey);

// Gemini 3.0 Pro 모델 인스턴스 가져오기 (가칭, 현재는 gemini-pro 사용)
// 2025년 시점이므로 gemini-1.5-pro 또는 gemini-3.0-pro 등 사용 가능 가정
// 현재 시점(2024/2025)에서는 'gemini-pro'가 안정적
export const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

export async function analyzeNewsContext(text: string) {
  try {
    const prompt = `
      당신은 탐사보도 인텔리전스 에이전트 INDRA입니다.
      다음 뉴스 텍스트에서 [주체, 대상, 관계, 날짜]를 추출하고, 
      사건의 맥락을 분석하여 JSON 형태로 반환해 주세요.
      
      텍스트: ${text}
    `;
    
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  } catch (error) {
    console.error('Gemini Analysis Error:', error);
    throw error;
  }
}

