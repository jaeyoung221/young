import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY") || ""; // Optional for fallback mode

    // Create Supabase Client with service key to bypass RLS for reading/writing cache
    const supabase = createClient(supabaseUrl, supabaseServiceKey || supabaseAnonKey);

    const { url, originalTitle, content } = await req.json();

    if (!url) {
      return new Response(JSON.stringify({ error: "URL is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1. Check Cache
    const { data: cachedAnalysis, error: cacheError } = await supabase
      .from("news_analysis")
      .select("*, fact_check_db(*)")
      .eq("url", url)
      .maybeSingle();

    if (cachedAnalysis) {
      // Fetch timeline events for this analysis
      const { data: timeline } = await supabase
        .from("timeline_events")
        .select("*")
        .eq("analysis_id", cachedAnalysis.id)
        .order("event_date", { ascending: true });

      return new Response(
        JSON.stringify({
          analysis: cachedAnalysis,
          timeline: timeline || [],
          source: "cache",
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 2. Perform AI Analysis (or Fallback if no Gemini Key)
    let cleanedTitle = "";
    let summary3Lines: string[] = [];
    let subjectivityScore = 50;
    let mainClaim = "";

    const titleToClean = originalTitle || "의심스러운 뉴스 기사";
    const bodyToClean = content || "뉴스 본문 텍스트가 제공되지 않았습니다. 링크 주소를 확인해 주세요.";

    if (geminiApiKey) {
      try {
        // Run Gemini 1.5 Flash to sanitize title, summarize, and extract claim
        const systemPrompt = `당신은 언론 미디어 분석 전문가이자 사실 검증(Fact-checker) 인공지능입니다.
제시된 뉴스 기사의 제목과 본문을 분석하여 다음 JSON 양식으로 답변하십시오:
{
  "cleaned_title": "낚시성/선동성/자극적인 표현('충격', '경악', '속보', '알고보니', 감탄사 등)을 완전히 제거하고, 철저히 사실에 기반한 중립적이고 건조한 뉴스 제목으로 수정한 결과",
  "summary_3_lines": ["기사 핵심 팩트 요약 1", "기사 핵심 팩트 요약 2", "기사 핵심 팩트 요약 3"],
  "subjectivity_score": 0(완전히 객관적이고 건조함)에서 100(지나치게 선동적, 감정적, 확증편향적임) 사이의 정수 점수,
  "main_claim": "기사 본문이 주장하고 있는 가장 핵심적인 단일 주장 또는 요지 (시맨틱 유사도 검색용으로, 1~2문장의 간결한 사실 주장이어야 함)"
}
반드시 마크다운 코드 블록이나 설명 없이 오직 유효한 JSON 형식으로만 답변하십시오.`;

        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`;
        const aiResponse = await fetch(geminiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: `${systemPrompt}\n\n제목: ${titleToClean}\n\n본문: ${bodyToClean}` }
                ]
              }
            ],
            generationConfig: {
              responseMimeType: "application/json"
            }
          })
        });

        const aiResult = await aiResponse.json();
        const jsonText = aiResult.candidates[0].content.parts[0].text;
        const parsed = JSON.parse(jsonText.trim());

        cleanedTitle = parsed.cleaned_title;
        summary3Lines = parsed.summary_3_lines;
        subjectivityScore = parsed.subjectivity_score;
        mainClaim = parsed.main_claim || cleanedTitle;
      } catch (err) {
        console.error("Gemini Content Generation failed, running fallback:", err);
        runFallbackAnalysis();
      }
    } else {
      runFallbackAnalysis();
    }

    function runFallbackAnalysis() {
      // Clickbait keyword cleansing fallback
      let title = titleToClean;
      const clickbaitWords = [
        "충격", "경악", "알고보니", "발칵", "분통", "눈물", "속보", "폭발",
        "소름", "단독", "결국", "의혹", "화제", "대박", "멘붕", "기절"
      ];
      for (const word of clickbaitWords) {
        const regex = new RegExp(`\\[${word}\\]|【${word}】|${word}:|${word}!|${word} `, "g");
        title = title.replace(regex, "");
      }
      cleanedTitle = title.trim();
      
      // Basic split summary fallback
      summary3Lines = [
        "본문 내용을 바탕으로 분석을 시작합니다.",
        "기사의 감정적이고 주관적인 어조를 감지하여 신뢰도를 평가합니다.",
        "기존 팩트체크 데이터베이스와 기사의 주장 내용을 대조합니다."
      ];

      // Calculate simple mock subjectivity score
      let score = 30;
      for (const word of clickbaitWords) {
        if (titleToClean.includes(word) || bodyToClean.includes(word)) {
          score += 15;
        }
      }
      subjectivityScore = Math.min(score, 95);
      mainClaim = cleanedTitle;
    }

    // 3. Generate Embedding for mainClaim
    let embeddingVector: number[] | null = null;
    if (geminiApiKey && mainClaim) {
      try {
        const embedUrl = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${geminiApiKey}`;
        const embedResponse = await fetch(embedUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "models/text-embedding-004",
            content: {
              parts: [{ text: mainClaim }]
            }
          })
        });
        const embedResult = await embedResponse.json();
        embeddingVector = embedResult.embedding.values;
      } catch (err) {
        console.error("Gemini Embedding generation failed:", err);
      }
    }

    // 4. Query pgvector matching
    // If no embedding is generated, pass a dummy zero array
    const dummyEmbedding = new Array(768).fill(0);
    const { data: matchedFacts, error: dbMatchError } = await supabase.rpc(
      "match_fact_checks",
      {
        query_embedding: embeddingVector || dummyEmbedding,
        query_text: mainClaim || cleanedTitle,
        match_threshold: 0.3,
        match_count: 1
      }
    );

    let matchedFactId: number | null = null;
    let similarityScore: number | null = null;

    if (matchedFacts && matchedFacts.length > 0) {
      matchedFactId = matchedFacts[0].id;
      similarityScore = matchedFacts[0].similarity;
    }

    // 5. Save Analysis to news_analysis Cache
    const { data: savedAnalysis, error: saveError } = await supabase
      .from("news_analysis")
      .insert({
        url,
        original_title: titleToClean,
        cleaned_title: cleanedTitle,
        summary_3_lines: summary3Lines,
        subjectivity_score: subjectivityScore,
        fact_score_id: matchedFactId,
        similarity_score: similarityScore
      })
      .select()
      .single();

    if (saveError) {
      throw saveError;
    }

    // 6. Generate Mock Timeline Events if fact matches, or general timeline
    const timelineEvents = [];
    const baseDate = new Date();
    
    if (matchedFactId && matchedFacts && matchedFacts.length > 0) {
      const fact = matchedFacts[0];
      // Generate realistic timeline leading to this fact rating
      timelineEvents.push(
        {
          analysis_id: savedAnalysis.id,
          event_date: new Date(baseDate.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          title: `의혹 보도 시작 및 가짜뉴스 소셜미디어 확산`,
          media_name: `SNS 및 온라인 커뮤니티`,
          link_url: url,
          event_type: `보도`
        },
        {
          analysis_id: savedAnalysis.id,
          event_date: new Date(baseDate.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          title: `관계 부처 및 전문가 반박 반론 기사 게재`,
          media_name: `대한팩트뉴스`,
          link_url: fact.source_url,
          event_type: `반박`
        },
        {
          analysis_id: savedAnalysis.id,
          event_date: new Date(baseDate.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          title: `공식 검증 완료 및 해명 판정 발표: [${fact.fact_rating}]`,
          media_name: `한국팩트체크센터`,
          link_url: fact.source_url,
          event_type: `해명자료`
        }
      );
    } else {
      // General timeline events
      timelineEvents.push({
        analysis_id: savedAnalysis.id,
        event_date: baseDate.toISOString().split('T')[0],
        title: `기사 분석 요청 및 신규 팩트체크 인덱싱`,
        media_name: `FactCheck Platform`,
        link_url: url,
        event_type: `보도`
      });
    }

    // Write timeline events
    await supabase.from("timeline_events").insert(timelineEvents);

    // Fetch the fully populated analysis (including relation)
    const { data: finalAnalysis } = await supabase
      .from("news_analysis")
      .select("*, fact_check_db(*)")
      .eq("id", savedAnalysis.id)
      .single();

    return new Response(
      JSON.stringify({
        analysis: finalAnalysis,
        timeline: timelineEvents,
        source: "new",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );

  } catch (error) {
    console.error("Function error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
