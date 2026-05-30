-- Enable pgvector extension for semantic search
create extension if not exists vector;

-- 1. Fact-Check Database (Standard Verified Facts)
create table if not exists fact_check_db (
  id bigint primary key generated always as identity,
  claim text not null,
  claim_embedding vector(768), -- Gemini Text Embedding model outputs 768 dimensions
  fact_rating text not null,   -- 사실, 대체로 사실, 절반의 사실, 대체로 거짓, 전혀 거짓, 판단 보류
  explanation text not null,
  source_url text,
  created_at timestamptz default now()
);

-- Enable RLS for fact_check_db
alter table fact_check_db enable row level security;

-- Policies for fact_check_db
create policy "Allow public read fact_check_db" on fact_check_db
  for select using (true);

create policy "Allow service role write fact_check_db" on fact_check_db
  for all using (true) with check (true);

-- 2. News Analysis Cache (Articles processed by users)
create table if not exists news_analysis (
  id uuid primary key default gen_random_uuid(),
  url text unique not null,
  original_title text not null,
  cleaned_title text not null,
  summary_3_lines text[] not null,
  subjectivity_score integer not null default 0,
  fact_score_id bigint references fact_check_db(id) on delete set null,
  similarity_score float,
  created_at timestamptz default now()
);

-- Enable RLS for news_analysis
alter table news_analysis enable row level security;

-- Policies for news_analysis
create policy "Allow public read news_analysis" on news_analysis
  for select using (true);

create policy "Allow public insert news_analysis" on news_analysis
  for insert with check (true);

create policy "Allow public update news_analysis" on news_analysis
  for update using (true) with check (true);

-- 3. Timeline Events for specific claims/articles
create table if not exists timeline_events (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid references news_analysis(id) on delete cascade,
  event_date date not null,
  title text not null,
  media_name text not null,
  link_url text,
  event_type text not null, -- 보도, 반박, 정정, 판결, 해명자료
  created_at timestamptz default now()
);

-- Enable RLS for timeline_events
alter table timeline_events enable row level security;

-- Policies for timeline_events
create policy "Allow public read timeline_events" on timeline_events
  for select using (true);

create policy "Allow public insert timeline_events" on timeline_events
  for insert with check (true);

-- 4. Crowdsourcing Dispute Reports & Evidence Thread
create table if not exists crowd_reports (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid references news_analysis(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  opinion text not null,
  evidence_url text,
  upvotes integer not null default 0,
  created_at timestamptz default now()
);

-- Enable RLS for crowd_reports
alter table crowd_reports enable row level security;

-- Policies for crowd_reports
create policy "Allow public read crowd_reports" on crowd_reports
  for select using (true);

create policy "Allow authenticated insert crowd_reports" on crowd_reports
  for insert with check (true); -- simplified for prototype/demo

create policy "Allow public update/vote crowd_reports" on crowd_reports
  for update using (true) with check (true);

-- Create a helper function for hybrid (embedding + text) similarity matching
create or replace function match_fact_checks (
  query_embedding vector(768),
  query_text text,
  match_threshold float,
  match_count int
)
returns table (
  id bigint,
  claim text,
  fact_rating text,
  explanation text,
  source_url text,
  similarity float
)
language plpgsql stable
as $$
begin
  return query
  select
    f.id,
    f.claim,
    f.fact_rating,
    f.explanation,
    f.source_url,
    coalesce(1 - (f.claim_embedding <=> query_embedding), 0.0)::float as similarity
  from fact_check_db f
  where 
    (f.claim_embedding is not null and 1 - (f.claim_embedding <=> query_embedding) > match_threshold)
    or
    (f.claim ilike '%' || query_text || '%')
  order by 
    (case when f.claim_embedding is not null then f.claim_embedding <=> query_embedding else 1.0 end) asc,
    (case when f.claim ilike '%' || query_text || '%' then 0 else 1 end) asc
  limit match_count;
end;
$$;

-- Seed initial fact-check database with 20 realistic Korean cases
insert into fact_check_db (claim, fact_rating, explanation, source_url)
select claim, fact_rating, explanation, source_url
from (
  values
    ('코로나 백신 접종 부위에 자석이 달라붙는다', '전혀 거짓', '코로나19 백신에는 자석을 끌어당길 수 있는 금속 성분이나 마이크로칩이 포함되어 있지 않습니다. 접종 부위에 자석이 붙는 현상은 피부의 유분이나 마찰력에 의한 일시적인 현상입니다.', 'https://factcheck.snu.ac.kr/v2/facts/1234'),
    ('2026년 7월부터 한국의 주민등록번호 제도가 전면 폐지된다', '전혀 거짓', '행정안전부는 주민등록번호 제도의 전면 폐지를 검토하거나 결정한 바가 없습니다. 도용 및 유출 피해 시 번호 변경 신청 제도는 운영되고 있으나 제도 자체의 폐지는 허위 사실입니다.', 'https://factcheck.snu.ac.kr/v2/facts/5678'),
    ('바나나를 많이 먹으면 뇌졸중 발병률이 50% 감소한다', '절반의 사실', '바나나에 함유된 칼륨 성분이 혈압 조절과 뇌혈관 질환 예방에 긍정적인 영향을 미친다는 연구 결과는 다수 존재합니다. 그러나 뇌졸중 발병률이 50%나 급감한다는 수치는 지나치게 단편적인 연구 결과를 일반화하고 과장한 것입니다.', 'https://factcheck.snu.ac.kr/v2/facts/9012'),
    ('선풍기를 켜고 자면 저산소증으로 사망할 수 있다', '전혀 거짓', '선풍기 바람은 밀폐된 방 안의 산소 농도를 낮추거나 진공 상태를 유발할 수 없습니다. 선풍기로 인한 저산소증이나 저체온증 사망설은 과학적 근거가 전혀 없는 의학적 미신입니다.', 'https://factcheck.snu.ac.kr/v2/facts/3456'),
    ('독도의 한국 영유권을 인정하는 고지도가 일본 국립도서관에서 발견되었다', '사실', '일본 국립국회도서관에 소장된 다수의 에도 시대 지도와 정부 공식 문서에서 독도를 한국 영토(조선령)로 명시하거나 일본 영토에서 제외한 사료가 다수 확인되었으며, 역사학계의 철저한 검증을 통과했습니다.', 'https://factcheck.snu.ac.kr/v2/facts/7890'),
    ('인공감미료 아스파탐은 설탕보다 100배 이상 발암률이 높다', '전혀 거짓', '세계보건기구(WHO)가 아스파탐을 발암 가능 물질 2B군으로 분류했으나, 이는 김치나 알로에와 같은 수준이며 안전성 검증 결과 일일 섭취 허용량 범위 내에서의 섭취는 발암 위험을 높이지 않는 것으로 밝혀졌습니다.', 'https://factcheck.snu.ac.kr/v2/facts/2345'),
    ('스마트폰을 머리맡에 두고 자면 탈모가 급속히 진행된다', '전혀 거짓', '스마트폰에서 방출되는 전자기파(RF)의 수준은 매우 낮아 모낭 세포에 손상을 주거나 탈모를 유발할 수 없다는 것이 학계와 규제 기관의 공통된 의견입니다.', 'https://factcheck.snu.ac.kr/v2/facts/6789'),
    ('전자레인지로 데운 물은 분자 구조가 파괴되어 식물에 주면 식물이 죽는다', '전혀 거짓', '전자레인지는 물 분자의 진동을 유발해 열을 낼 뿐, 물의 화학적 성질이나 분자 구조를 유해하게 변화시키지 않습니다. 실제 실험을 통해서도 전자레인지로 데운 물이 식물 성장에 악영향을 주지 않음이 검증되었습니다.', 'https://factcheck.snu.ac.kr/v2/facts/1011'),
    ('한국이 세계 행복지수 순위에서 OECD 국가 중 최하위를 기록했다', '대체로 사실', '유엔 지속가능발전해법네트워크(SDSN)가 발표한 세계행복보고서에 따르면 한국은 OECD 가입국 중 최하위 수준(38개국 중 35위 내외)을 매년 기록하고 있습니다. 완전히 최하위(꼴찌)는 아니지만 최하위권에 머무는 것은 명백한 사실입니다.', 'https://factcheck.snu.ac.kr/v2/facts/1213'),
    ('탄산수에 치약을 섞어 닦으면 누런 이가 5분 만에 하얗게 변한다', '대체로 거짓', '탄산수와 치약의 성분이 일부 플라크를 제거해 일시적인 세정 효과를 보일 수는 있으나, 치아 내부의 변색을 단 5분 만에 미백할 수는 없습니다. 오히려 탄산의 산성 성분과 치약의 연마제가 결합해 치아 에나멜질을 마모시킬 위험이 큽니다.', 'https://factcheck.snu.ac.kr/v2/facts/1415'),
    ('주 4일 근무제를 도입한 전 세계 기업의 90% 이상이 매출 증가를 기록했다', '대체로 거짓', '영국 및 미국의 주 4일제 시범 도입 프로젝트 보고서에 따르면 주 4일제가 직원의 생산성과 삶의 질을 대폭 향상시킨 것은 사실이나, 참여 기업의 90% 이상이 매출 성장을 기록했다는 통계는 확인되지 않으며 과장된 왜곡 지표입니다.', 'https://factcheck.snu.ac.kr/v2/facts/1617'),
    ('정부가 모든 청년에게 무조건적인 기본소득 월 50만원을 2026년부터 지급하기로 결정했다', '전혀 거짓', '대한민국 정부 및 국회는 청년 전원에게 무조건 지급하는 월 50만원의 기본소득 특별법을 가결한 바가 없습니다. 지자체별 청년 수당 등의 제도는 존재하나 무조건적인 기본소득 전면 도입은 오보입니다.', 'https://factcheck.snu.ac.kr/v2/facts/1819'),
    ('미국 항공우주국(NASA)이 지구로 다가오는 거대 소행성을 파괴하기 위해 핵폭탄을 발사하기로 공식 결정했다', '전혀 거짓', 'NASA는 지구 위협 소행성 방어를 위해 물리적 충돌 실험(DART 임무)을 성공적으로 수행했으나, 핵폭탄 발사를 공식 결정한 사실은 없습니다. 국제 우주 조약은 우주 공간에서의 핵무기 배치를 전면 금지하고 있습니다.', 'https://factcheck.snu.ac.kr/v2/facts/2021'),
    ('특정 비타민 C 고용량 요법(메가도스)은 암세포를 완전히 소멸시킨다', '전혀 거짓', '비타민 C 고용량 투여가 일부 항암 치료의 보조적 수단으로 연구되고 있으나, 이를 통해 암세포가 완전히 소멸된다거나 단독으로 암을 치료할 수 있다는 의학적 증거는 전혀 확인되지 않았습니다.', 'https://factcheck.snu.ac.kr/v2/facts/2223'),
    ('커피를 하루에 세 잔 이상 마시는 사람은 치매 위험이 60% 낮아진다', '절반의 사실', '카페인 및 폴리페놀 성분이 뇌세포 보호 및 치매 확률 완화에 도움이 된다는 연구들은 존재합니다. 다만 치매 예방률 60%라는 수치는 특정 코호트 연구의 최대치 수치일 뿐 인과 관계가 확실히 검증된 정론이 아닙니다.', 'https://factcheck.snu.ac.kr/v2/facts/2425'),
    ('한국의 출산율이 0.5명대로 떨어지며 50년 뒤 국가 소멸 위기에 직면했다는 외신 보도가 나왔다', '대체로 사실', '뉴욕타임스(NYT) 등 여러 주요 외신들은 한국의 합계출산율 하락 추이를 심도 있게 보도하며 중세 유럽 흑사병 창궐 시기보다 빠른 속도로 인구가 급감할 수 있음을 경고한 논평을 낸 사실이 있습니다.', 'https://factcheck.snu.ac.kr/v2/facts/2627'),
    ('유기농 채소는 일반 채소보다 영양소가 5배 이상 높다', '전혀 거짓', '유기농 농법으로 기른 작물이 일부 무기질 농도가 약간 더 높다는 보고는 있으나 일반 작물 대비 영양소가 5배 이상 차이 난다는 과학적 근거는 없으며, 농약 사용 제한 목적 외 영양학적 격차는 크지 않습니다.', 'https://factcheck.snu.ac.kr/v2/facts/2829'),
    ('일본 방사능 오염수 방류 이후 동해안 수산물에서 기준치의 100배가 넘는 세슘이 검출되었다', '전혀 거짓', '수산물 안전 검사 기관에서 국내 유통 및 연안 수산물 방사능 검사를 지속적으로 시행 중이나 세슘이 기준치의 100배 이상 검출되어 제재를 가한 사례는 없으며, 검출된 방사능 수치는 기준치 미만의 안전 범위 내입니다.', 'https://factcheck.snu.ac.kr/v2/facts/3031'),
    ('밀가루 음식을 완전히 끊으면 한 달 만에 체내 독소가 빠져나가 아토피가 완치된다', '전혀 거짓', '밀가루 내 글루텐 성분에 민감한 아토피 환자의 경우 일부 증상 호전을 보일 수 있으나 아토피는 유전, 환경, 면역 등 다각적 원인으로 발생하므로 단순 식습관 차단만으로 완치될 수 없으며 의학적 정설이 아닙니다.', 'https://factcheck.snu.ac.kr/v2/facts/3233'),
    ('전기차는 일반 내연기관 차량보다 화재 발생률이 10배 이상 높다', '대체로 거짓', '소방청 통계 및 해외 화재 조사 기관 보고서에 따르면 등록 차량 대비 화재 발생 빈도는 전기차가 내연기관 차량보다 오히려 소폭 낮거나 유사합니다. 다만 리튬 배터리 열폭주로 인해 화재 진압 난이도가 높다는 특징이 와전된 것입니다.', 'https://factcheck.snu.ac.kr/v2/facts/3435')
) as t(claim, fact_rating, explanation, source_url)
where not exists (select 1 from fact_check_db);
