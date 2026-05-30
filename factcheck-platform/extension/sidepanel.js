// Default Supabase Connection Details (Linked to client's default project)
const DEFAULT_SUPABASE_URL = "https://vvvhrsslefzkhqdeupmt.supabase.co";
const DEFAULT_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ2dmhyc3NsZWZ6a2hxZGV1cG10Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3OTczNjIsImV4cCI6MjA5NTM3MzM2Mn0.Vm2epQLY-7Vc3JqQUiqhNUYOTmzdo1saqsHjoNvxx5E";

let supabaseUrl = DEFAULT_SUPABASE_URL;
let supabaseKey = DEFAULT_SUPABASE_KEY;
let geminiApiKey = "";

// DOM Elements
const btnConfig = document.getElementById("btn-config");
const btnConfigClose = document.getElementById("btn-config-close");
const configOverlay = document.getElementById("config-overlay");
const configDrawer = document.getElementById("config-drawer");
const btnSaveConfig = document.getElementById("btn-save-config");

const inputSupabaseUrl = document.getElementById("input-supabase-url");
const inputSupabaseKey = document.getElementById("input-supabase-key");
const inputGeminiKey = document.getElementById("input-gemini-key");

const stateNotNews = document.getElementById("state-not-news");
const stateLoading = document.getElementById("state-loading");
const stateResult = document.getElementById("state-result");

const lblFactRating = document.getElementById("lbl-fact-rating");
const lblSimilarityScore = document.getElementById("lbl-similarity-score");
const lblExplanation = document.getElementById("lbl-explanation");
const btnSourceLink = document.getElementById("btn-source-link");

const lblOriginalTitle = document.getElementById("lbl-original-title");
const lblCleansedTitle = document.getElementById("lbl-cleansed-title");
const btnCopyTitle = document.getElementById("btn-copy-title");

const lblSubjectivityScore = document.getElementById("lbl-subjectivity-score");
const barSubjectivityProgress = document.getElementById("bar-subjectivity-progress");
const lblSubjectivityDesc = document.getElementById("lbl-subjectivity-desc");

const lblSummaryList = document.getElementById("lbl-summary-list");
const timelineContainer = document.getElementById("timeline-container");

const btnManualAnalyze = document.getElementById("btn-manual-analyze");
const btnGotoDashboard = document.getElementById("btn-goto-dashboard");
const btnReanalyze = document.getElementById("btn-reanalyze");

let currentAnalyzedUrl = "";

// Initialize App
document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  setupEventListeners();
  analyzeCurrentPage();
});

// Load Settings from chrome.storage
async function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["supabaseUrl", "supabaseKey", "geminiApiKey"], (items) => {
      supabaseUrl = items.supabaseUrl || DEFAULT_SUPABASE_URL;
      supabaseKey = items.supabaseKey || DEFAULT_SUPABASE_KEY;
      geminiApiKey = items.geminiApiKey || "";

      // Populate config fields
      inputSupabaseUrl.value = supabaseUrl;
      inputSupabaseKey.value = supabaseKey;
      inputGeminiKey.value = geminiApiKey;
      resolve();
    });
  });
}

// Setup Event Listeners
function setupEventListeners() {
  // Config Drawer
  btnConfig.addEventListener("click", () => {
    configDrawer.classList.add("active");
    configOverlay.classList.add("active");
  });

  const closeConfig = () => {
    configDrawer.classList.remove("active");
    configOverlay.classList.remove("active");
  };

  btnConfigClose.addEventListener("click", closeConfig);
  configOverlay.addEventListener("click", closeConfig);

  btnSaveConfig.addEventListener("click", () => {
    const sUrl = inputSupabaseUrl.value.trim() || DEFAULT_SUPABASE_URL;
    const sKey = inputSupabaseKey.value.trim() || DEFAULT_SUPABASE_KEY;
    const gKey = inputGeminiKey.value.trim();

    chrome.storage.local.set({
      supabaseUrl: sUrl,
      supabaseKey: sKey,
      geminiApiKey: gKey
    }, () => {
      supabaseUrl = sUrl;
      supabaseKey = sKey;
      geminiApiKey = gKey;
      alert("환경 설정이 안전하게 저장되었습니다.");
      closeConfig();
      analyzeCurrentPage(); // re-analyze with new configs
    });
  });

  // Action Buttons
  btnManualAnalyze.addEventListener("click", analyzeCurrentPage);
  btnReanalyze.addEventListener("click", analyzeCurrentPage);

  btnCopyTitle.addEventListener("click", () => {
    const text = lblCleansedTitle.innerText;
    navigator.clipboard.writeText(text).then(() => {
      alert("정화된 제목이 클립보드에 복사되었습니다.");
    });
  });

  btnGotoDashboard.addEventListener("click", () => {
    // Open the web dashboard
    const dashboardUrl = `http://localhost:5173/?analyze=${encodeURIComponent(currentAnalyzedUrl)}`;
    chrome.tabs.create({ url: dashboardUrl });
  });
}

// Extract content from current page and execute Edge Function analysis
async function analyzeCurrentPage() {
  showState("loading");

  const pageData = await getActiveTabContent();
  if (!pageData) {
    showState("not-news");
    return;
  }

  currentAnalyzedUrl = pageData.url;

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/analyze-news`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${supabaseKey}`,
        "apikey": supabaseKey
      },
      body: JSON.stringify({
        url: pageData.url,
        originalTitle: pageData.originalTitle,
        content: pageData.content,
        // Pass local geminiApiKey in headers or body if available
        geminiApiKey: geminiApiKey // Deno edge function handles this
      })
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    renderAnalysisResult(data);
    showState("result");
  } catch (error) {
    console.error("Analysis request failed:", error);
    alert(`분석 오류가 발생했습니다: ${error.message}\n설정 창을 확인해 주세요.`);
    showState("not-news");
  }
}

// Extract active tab content helper
async function getActiveTabContent() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return null;

    // Skip internal browser pages
    if (
      tab.url.startsWith("chrome://") ||
      tab.url.startsWith("chrome-extension://") ||
      tab.url.startsWith("about:") ||
      tab.url.startsWith("edge://")
    ) {
      return null;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const title = document.title || "";
        let content = "";
        
        // Grab news selectors
        const articleSelectors = [
          "article", "#articleBody", "#articleBodyContents", ".article_body", 
          ".news_body", "#newsEndContents", ".content", "#content", "main", ".post-content"
        ];
        
        for (const selector of articleSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            content = el.innerText;
            break;
          }
        }
        
        if (!content) {
          const paragraphs = Array.from(document.querySelectorAll("p"))
            .map(p => p.innerText.trim())
            .filter(t => t.length > 20);
          content = paragraphs.slice(0, 10).join("\n");
        }
        
        return { title, content: content.slice(0, 2000) };
      }
    });

    return {
      url: tab.url,
      originalTitle: results[0]?.result?.title || tab.title,
      content: results[0]?.result?.content || ""
    };
  } catch (err) {
    console.warn("Script injection failed, extracting tab metadata only:", err);
    // Return basic tab title/url as fallback
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      return {
        url: tab.url,
        originalTitle: tab.title || "뉴스 기사",
        content: ""
      };
    }
    return null;
  }
}

// Show UI States
function showState(state) {
  stateNotNews.style.display = state === "not-news" ? "flex" : "none";
  stateLoading.style.display = state === "loading" ? "flex" : "none";
  stateResult.style.display = state === "result" ? "block" : "none";
}

// Bind Analysis Results to UI
function renderAnalysisResult(data) {
  const { analysis, timeline } = data;
  const factDb = analysis.fact_check_db;

  // 1. Fact Rating Badge & Explanation
  if (factDb) {
    lblFactRating.innerText = factDb.fact_rating;
    
    // Reset rating classes
    lblFactRating.className = "rating-badge";
    const ratingClass = getRatingClass(factDb.fact_rating);
    lblFactRating.classList.add(ratingClass);

    // Similarity score
    const simScorePercent = Math.round((analysis.similarity_score || 0) * 100);
    lblSimilarityScore.innerText = `${simScorePercent}%`;
    lblExplanation.innerText = factDb.explanation;

    if (factDb.source_url) {
      btnSourceLink.href = factDb.source_url;
      btnSourceLink.style.display = "inline-flex";
    } else {
      btnSourceLink.style.display = "none";
    }
  } else {
    lblFactRating.innerText = "판단 보류";
    lblFactRating.className = "rating-badge rating-unverified";
    lblSimilarityScore.innerText = "0%";
    lblExplanation.innerText = "이 기사의 핵심적 주장과 직접적으로 일치하는 공인 팩트체크 기사가 데이터베이스에 아직 등록되지 않았습니다.";
    btnSourceLink.style.display = "none";
  }

  // 2. Titles Cleanser
  lblOriginalTitle.innerText = analysis.original_title || "뉴스 기사 제목";
  lblCleansedTitle.innerText = analysis.cleaned_title || "순화된 기사 제목";

  // 3. Subjectivity Score
  const score = analysis.subjectivity_score || 0;
  lblSubjectivityScore.innerText = `${score}%`;
  barSubjectivityProgress.style.width = `${score}%`;

  // Dynamic description for score
  let scoreDesc = "이 기사는 객관적인 어조로 작성되었습니다.";
  if (score > 80) {
    scoreDesc = "주의: 극히 선동적이며 확증편향을 일으키는 감정적 표현이 과다 포함되어 있습니다.";
    barSubjectivityProgress.style.background = "#f43f5e";
  } else if (score > 50) {
    scoreDesc = "주의: 다소 자극적이거나 주관적인 수식어가 일부 포함되어 있습니다.";
    barSubjectivityProgress.style.background = "#fb923c";
  } else {
    barSubjectivityProgress.style.background = "linear-gradient(90deg, #6366f1 0%, #10b981 100%)";
  }
  lblSubjectivityDesc.innerText = scoreDesc;

  // 4. Summaries
  lblSummaryList.innerHTML = "";
  if (analysis.summary_3_lines && analysis.summary_3_lines.length > 0) {
    analysis.summary_3_lines.forEach((line) => {
      const li = document.createElement("li");
      li.innerText = line;
      lblSummaryList.appendChild(li);
    });
  } else {
    lblSummaryList.innerHTML = "<li>본문 요약을 생성하지 못했습니다.</li>";
  }

  // 5. Timeline Events
  timelineContainer.innerHTML = "";
  if (timeline && timeline.length > 0) {
    timeline.forEach((event) => {
      const item = document.createElement("div");
      item.className = "timeline-item";

      const dotClass = getTimelineDotClass(event.event_type);

      item.innerHTML = `
        <div class="timeline-dot ${dotClass}"></div>
        <div class="timeline-header">
          <span class="timeline-date">${event.event_date}</span>
          <span class="timeline-media">${event.media_name}</span>
        </div>
        <div class="timeline-title">${event.title}</div>
      `;
      timelineContainer.appendChild(item);
    });
  } else {
    timelineContainer.innerHTML = "<p class='help-text'>타임라인 이벤트 내역이 아직 등록되지 않았습니다.</p>";
  }
}

// Helpers
function getRatingClass(rating) {
  if (rating === "사실" || rating === "대체로 사실") return "rating-true";
  if (rating === "전혀 거짓" || rating === "대체로 거짓") return "rating-false";
  if (rating === "절반의 사실" || rating === "판단 보류") return "rating-warn";
  return "rating-unverified";
}

function getTimelineDotClass(type) {
  if (type === "보도") return "dot-report";
  if (type === "반박") return "dot-dispute";
  if (type === "정정" || type === "해명자료" || type === "판결") return "dot-correction";
  return "";
}
