import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase 환경 변수가 설정되지 않았습니다. @env.txt를 확인해주세요.');
}

// Supabase 클라이언트 싱글톤 생성
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

