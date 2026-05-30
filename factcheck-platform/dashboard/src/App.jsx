import React, { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import { 
  Shield, AlertTriangle, CheckCircle2, XCircle, HelpCircle, 
  Search, Wand2, FileText, Clock, Settings, MessageSquare, 
  LogOut, Copy, Send, Plus, ArrowUpRight, ShieldAlert, Sparkles, BookOpen, ThumbsUp, LogIn
} from 'lucide-react';
import './App.css';

// Default Supabase configuration
const DEFAULT_SUPABASE_URL = "https://vvvhrsslefzkhqdeupmt.supabase.co";
const DEFAULT_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ2dmhyc3NsZWZ6a2hxZGV1cG10Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3OTczNjIsImV4cCI6MjA5NTM3MzM2Mn0.Vm2epQLY-7Vc3JqQUiqhNUYOTmzdo1saqsHjoNvxx5E";

function App() {
  // Configs stored in localStorage
  const [supabaseUrl, setSupabaseUrl] = useState(localStorage.getItem("factcheck_supabase_url") || DEFAULT_SUPABASE_URL);
  const [supabaseKey, setSupabaseKey] = useState(localStorage.getItem("factcheck_supabase_key") || DEFAULT_SUPABASE_KEY);
  const [geminiApiKey, setGeminiApiKey] = useState(localStorage.getItem("factcheck_gemini_key") || "");

  // Supabase Client instance
  const [client, setClient] = useState(() => createClient(supabaseUrl, supabaseKey));

  // User Auth State
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState("");

  // Navigation State: 'dashboard' | 'catalog' | 'auth'
  const [currentView, setCurrentView] = useState('dashboard');
  const [showConfig, setShowConfig] = useState(false);

  // Analysis State
  const [urlInput, setUrlInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [timelineData, setTimelineData] = useState([]);

  // Crowdsourced comments state
  const [disputes, setDisputes] = useState([]);
  const [newOpinion, setNewOpinion] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [submittingDispute, setSubmittingDispute] = useState(false);

  // Catalog State
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogFacts, setCatalogFacts] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Rebuild Supabase Client on credentials update
  const updateConfig = (url, key, gKey) => {
    localStorage.setItem("factcheck_supabase_url", url);
    localStorage.setItem("factcheck_supabase_key", key);
    localStorage.setItem("factcheck_gemini_key", gKey);
    setSupabaseUrl(url);
    setSupabaseKey(key);
    setGeminiApiKey(gKey);
    setClient(createClient(url, key));
    setShowConfig(false);
    alert("환경 설정이 저장되었습니다!");
  };

  // Auth Listener
  useEffect(() => {
    client.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user || null);
    });

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });

    return () => subscription.unsubscribe();
  }, [client]);

  // Load database catalog on view change or search
  useEffect(() => {
    if (currentView === 'catalog') {
      fetchCatalog();
    }
  }, [currentView, catalogQuery]);

  // Read URL query parameter for extension redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const analyzeUrl = params.get('analyze');
    if (analyzeUrl) {
      setUrlInput(analyzeUrl);
      triggerAnalysis(analyzeUrl);
    }
  }, []);

  // Fetch disputes when analysis result changes
  useEffect(() => {
    if (analysisResult?.id) {
      fetchDisputes(analysisResult.id);
    }
  }, [analysisResult]);

  // Auth Functions
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError("");
    try {
      if (isSignUp) {
        const { error } = await client.auth.signUp({ email, password });
        if (error) throw error;
        alert("회원가입이 완료되었습니다! 이메일 인증을 확인하시거나 로그인해 주세요.");
        setIsSignUp(false);
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleDemoLogin = async () => {
    setAuthError("");
    const demoEmail = "demo-user@factchecker.ai";
    const demoPassword = "demopassword123";

    try {
      // Try to sign in
      const { data, error } = await client.auth.signInWithPassword({
        email: demoEmail,
        password: demoPassword
      });

      if (error) {
        // If user doesn't exist, register
        const { error: signUpError } = await client.auth.signUp({
          email: demoEmail,
          password: demoPassword
        });

        if (signUpError) {
          // Fallback to guest simulation session if Supabase Auth fails
          console.warn("Auth signup failed, entering guest simulation mode:", signUpError);
          const guestSession = {
            id: "guest-uuid-12345678",
            email: "guest@factchecker.ai",
            user_metadata: { name: "Guest" }
          };
          setUser(guestSession);
          setCurrentView('dashboard');
          return;
        }

        // Try sign in again after sign up
        const { error: signInAgainError } = await client.auth.signInWithPassword({
          email: demoEmail,
          password: demoPassword
        });
        if (signInAgainError) throw signInAgainError;
      }
      setCurrentView('dashboard');
    } catch (err) {
      console.warn("Demo login failed, falling back to guest mode:", err);
      // Fallback guest session
      setUser({
        id: "guest-uuid-12345678",
        email: "guest@factchecker.ai"
      });
      setCurrentView('dashboard');
    }
  };

  const handleSignOut = async () => {
    if (user?.id === "guest-uuid-12345678") {
      setUser(null);
    } else {
      await client.auth.signOut();
    }
    setCurrentView('dashboard');
  };

  // URL News Analyzer
  const triggerAnalysis = async (targetUrl) => {
    const urlToUse = targetUrl || urlInput;
    if (!urlToUse) return;

    setAnalyzing(true);
    setAnalysisResult(null);
    setTimelineData([]);
    setDisputes([]);

    try {
      const response = await fetch(`${supabaseUrl}/functions/v1/analyze-news`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${supabaseKey}`,
          "apikey": supabaseKey
        },
        body: JSON.stringify({
          url: urlToUse,
          originalTitle: "검증을 요청한 뉴스 기사 링크",
          content: "",
          geminiApiKey: geminiApiKey // Sent to Edge Function
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${response.status}`);
      }

      const data = await response.json();
      setAnalysisResult(data.analysis);
      setTimelineData(data.timeline || []);
    } catch (error) {
      console.error("Analysis failed:", error);
      alert(`기사 분석 중 요류가 발생했습니다: ${error.message}`);
    } finally {
      setAnalyzing(false);
    }
  };

  // Load Disputes (Comments) from DB
  const fetchDisputes = async (analysisId) => {
    try {
      const { data, error } = await client
        .from('crowd_reports')
        .select('*')
        .eq('analysis_id', analysisId)
        .order('upvotes', { ascending: false });

      if (error) throw error;
      setDisputes(data || []);
    } catch (err) {
      console.error("Error loading disputes:", err);
    }
  };

  // Post New Dispute
  const handlePostDispute = async (e) => {
    e.preventDefault();
    if (!user) {
      alert("토론에 참여하려면 로그인이 필요합니다.");
      setCurrentView('auth');
      return;
    }
    if (!newOpinion.trim() || !analysisResult) return;

    setSubmittingDispute(true);
    try {
      const payload = {
        analysis_id: analysisResult.id,
        user_id: user.id !== "guest-uuid-12345678" ? user.id : null,
        user_email: user.email,
        opinion: newOpinion.trim(),
        evidence_url: evidenceUrl.trim() || null,
        upvotes: 0
      };

      const { data, error } = await client
        .from('crowd_reports')
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setDisputes(prev => [data, ...prev]);
        setNewOpinion("");
        setEvidenceUrl("");
        alert("토론 의견이 게시되었습니다!");
      }
    } catch (err) {
      console.error("Failed to post dispute:", err);
      alert(`게시 오류: ${err.message}`);
    } finally {
      setSubmittingDispute(false);
    }
  };

  // Upvote Dispute
  const handleUpvote = async (disputeId) => {
    const hasVoted = localStorage.getItem(`voted_${disputeId}`);
    if (hasVoted) {
      alert("이미 추천한 의견입니다.");
      return;
    }

    try {
      const dispute = disputes.find(d => d.id === disputeId);
      const newVotes = (dispute?.upvotes || 0) + 1;

      const { error } = await client
        .from('crowd_reports')
        .update({ upvotes: newVotes })
        .eq('id', disputeId);

      if (error) throw error;

      setDisputes(prev => prev.map(d => d.id === disputeId ? { ...d, upvotes: newVotes } : d));
      localStorage.setItem(`voted_${disputeId}`, "true");
    } catch (err) {
      console.error("Upvote failed:", err);
    }
  };

  // Browse Catalog Claims
  const fetchCatalog = async () => {
    setLoadingCatalog(true);
    try {
      let query = client.from('fact_check_db').select('*');
      if (catalogQuery.trim()) {
        query = query.ilike('claim', `%${catalogQuery}%`);
      }
      const { data, error } = await query.order('id', { ascending: false });
      if (error) throw error;
      setCatalogFacts(data || []);
    } catch (err) {
      console.error("Failed to load catalog:", err);
    } finally {
      setLoadingCatalog(false);
    }
  };

  // Utility rating functions
  const getRatingBadge = (rating) => {
    switch (rating) {
      case '사실':
      case '대체로 사실':
        return <span className="catalog-badge true"><CheckCircle2 className="inline w-3 h-3 mr-1" /> {rating}</span>;
      case '전혀 거짓':
      case '대체로 거짓':
        return <span className="catalog-badge false"><XCircle className="inline w-3 h-3 mr-1" /> {rating}</span>;
      case '절반의 사실':
      case '판단 보류':
        return <span className="catalog-badge warn"><AlertTriangle className="inline w-3 h-3 mr-1" /> {rating}</span>;
      default:
        return <span className="catalog-badge unverified"><HelpCircle className="inline w-3 h-3 mr-1" /> {rating || '판단 보류'}</span>;
    }
  };

  const getTimelineDotClass = (type) => {
    if (type === '보도') return 'type-report';
    if (type === '반박') return 'type-dispute';
    return 'type-correction';
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="main-header">
        <a href="#" className="logo" onClick={() => setCurrentView('dashboard')}>
          <Shield className="logo-icon w-6 h-6" />
          <span>FactChecker<mark class="accent">AI</mark></span>
        </a>
        <div className="nav-actions">
          <nav className="nav-menu">
            <button 
              className={`nav-btn ${currentView === 'dashboard' ? 'active' : ''}`}
              onClick={() => setCurrentView('dashboard')}
            >
              <Sparkles className="w-4 h-4" /> 분석 대시보드
            </button>
            <button 
              className={`nav-btn ${currentView === 'catalog' ? 'active' : ''}`}
              onClick={() => setCurrentView('catalog')}
            >
              <BookOpen className="w-4 h-4" /> 팩트체크 보관소
            </button>
          </nav>

          <button className="btn-header-config" onClick={() => setShowConfig(true)}>
            <Settings className="w-4 h-4" />
          </button>

          {user ? (
            <div className="user-profile">
              <span className="user-email">{user.email}</span>
              <button className="btn-signout" onClick={handleSignOut}><LogOut className="w-4 h-4" /></button>
            </div>
          ) : (
            <button className="btn btn-secondary btn-sm" onClick={() => setCurrentView('auth')}>
              <LogIn className="w-4 h-4" /> 로그인
            </button>
          )}
        </div>
      </header>

      {/* Config Settings Modal */}
      {showConfig && (
        <div className="modal-overlay">
          <div className="modal-box">
            <h3 className="modal-title"><Settings className="w-5 h-5" /> 연동 환경 설정</h3>
            <button className="modal-close-btn" onClick={() => setShowConfig(false)}>&times;</button>
            
            <div className="form-group">
              <label>Supabase URL</label>
              <input 
                type="text" 
                className="url-input" 
                defaultValue={supabaseUrl} 
                id="modal-s-url" 
              />
            </div>
            <div className="form-group">
              <label>Supabase Anon Key</label>
              <input 
                type="password" 
                className="url-input" 
                defaultValue={supabaseKey} 
                id="modal-s-key" 
              />
            </div>
            <div className="form-group">
              <label>Gemini API Key</label>
              <input 
                type="password" 
                className="url-input" 
                defaultValue={geminiApiKey} 
                id="modal-g-key" 
                placeholder="AI 정화 및 임베딩 활성화용 키"
              />
            </div>
            
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowConfig(false)}>취소</button>
              <button 
                className="btn btn-primary" 
                onClick={() => {
                  const url = document.getElementById("modal-s-url").value;
                  const key = document.getElementById("modal-s-key").value;
                  const gkey = document.getElementById("modal-g-key").value;
                  updateConfig(url, key, gkey);
                }}
              >
                저장하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Screen */}
      {currentView === 'auth' && (
        <div className="auth-container">
          <div className="auth-card">
            <h2 className="auth-title">{isSignUp ? '회원가입' : '반갑습니다'}</h2>
            <p className="auth-subtitle">팩트체커 크라우드 토론 및 분석 대시보드를 시작하세요</p>
            
            {authError && <div className="text-red-500 text-xs mb-4 text-center">{authError}</div>}
            
            <form className="auth-form" onSubmit={handleAuth}>
              <div className="form-group">
                <label>이메일</label>
                <input 
                  type="email" 
                  className="url-input" 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)} 
                  required 
                />
              </div>
              <div className="form-group">
                <label>비밀번호</label>
                <input 
                  type="password" 
                  className="url-input" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  required 
                />
              </div>
              <button type="submit" className="btn btn-primary auth-submit-btn">
                {isSignUp ? '계정 만들기' : '이메일 로그인'}
              </button>
            </form>
            
            <div className="auth-divider">또는</div>
            
            <button className="btn btn-demo-login" onClick={handleDemoLogin}>
              체험용 데모 계정으로 입장 <Sparkles className="w-4 h-4" />
            </button>
            
            <p className="auth-switch">
              {isSignUp ? '이미 계정이 있으신가요?' : '아직 계정이 없으신가요?'} {' '}
              <span className="auth-link" onClick={() => setIsSignUp(!isSignUp)}>
                {isSignUp ? '로그인' : '회원가입'}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Main Dashboard Screen */}
      {currentView === 'dashboard' && (
        <>
          {/* Hero */}
          <section className="hero-section">
            <span className="hero-tag"><ShieldAlert className="inline w-3 h-3 mr-1" /> FAKE NEWS BANNER</span>
            <h1>건강한 미디어의 시작, <br /><span className="gradient">가짜뉴스 팩트체크 플랫폼</span></h1>
            <p>신뢰할 수 있는 공인 팩트 데이터베이스 매핑과 인공지능 정화를 통한 자극적인 뉴스 기사 필터링을 한눈에 경험해 보세요.</p>
          </section>

          {/* URL Input Area */}
          <section className="analyzer-form-card">
            <div className="input-group">
              <input 
                type="text" 
                className="url-input" 
                placeholder="검색 또는 분석하고 싶은 뉴스 기사의 URL 링크를 입력하세요..." 
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && triggerAnalysis()}
              />
              <button className="btn btn-primary" onClick={() => triggerAnalysis()} disabled={analyzing}>
                {analyzing ? <span className="spinner w-4 h-4 mr-2" /> : <Wand2 className="w-4 h-4" />}
                {analyzing ? '분석 중...' : 'AI 검증 분석'}
              </button>
            </div>
          </section>

          {/* Loader */}
          {analyzing && (
            <div className="spinner-wrapper">
              <div className="spinner"></div>
              <h3>AI 분석 가동 중</h3>
              <p>기사 본문을 독해하고 팩트체크 검증 데이터 대조를 실시간 진행하고 있습니다.</p>
            </div>
          )}

          {/* Analysis Results View */}
          {analysisResult && !analyzing && (
            <div className="dashboard-grid">
              
              {/* Left Column: AI Sanitizer & DB match */}
              <div className="flex flex-col gap-6">
                
                {/* 1. Fact Rating Badge */}
                <div className="glass-card">
                  <h3 className="card-title"><Shield className="w-5 h-5 text-indigo-400" /> 팩트체크 판정 스코어</h3>
                  <div className={`fact-rating-banner ${
                    analysisResult.fact_check_db?.fact_rating === '사실' || analysisResult.fact_check_db?.fact_rating === '대체로 사실' ? 'banner-true' :
                    analysisResult.fact_check_db?.fact_rating === '전혀 거짓' || analysisResult.fact_check_db?.fact_rating === '대체로 거짓' ? 'banner-false' :
                    analysisResult.fact_check_db?.fact_rating === '절반의 사실' || analysisResult.fact_check_db?.fact_rating === '판단 보류' ? 'banner-warn' : 'banner-unverified'
                  }`}>
                    <div className={`rating-badge ${
                      analysisResult.fact_check_db?.fact_rating === '사실' || analysisResult.fact_check_db?.fact_rating === '대체로 사실' ? 'badge-true' :
                      analysisResult.fact_check_db?.fact_rating === '전혀 거짓' || analysisResult.fact_check_db?.fact_rating === '대체로 거짓' ? 'badge-false' :
                      analysisResult.fact_check_db?.fact_rating === '절반의 사실' || analysisResult.fact_check_db?.fact_rating === '판단 보류' ? 'badge-warn' : 'badge-unverified'
                    }`}>
                      {analysisResult.fact_check_db?.fact_rating || '판단 보류'}
                    </div>

                    <div className="similarity-info mb-4 text-sm">
                      <Search className="inline w-3 h-3 mr-1 text-cyan-400" /> 시맨틱 일치도: <strong>{Math.round((analysisResult.similarity_score || 0) * 100)}%</strong>
                    </div>

                    <p className="rating-description">
                      {analysisResult.fact_check_db?.explanation || '해당 주장 또는 사건에 관한 등록된 공인 검증 결과가 없습니다. 사용자는 아래 토론 공간을 통해 이의를 제기할 수 있습니다.'}
                    </p>

                    {analysisResult.fact_check_db?.source_url && (
                      <a href={analysisResult.fact_check_db.source_url} target="_blank" rel="noopener noreferrer" className="rating-source-btn">
                        공식 분석 기사 원문 보기 <ArrowUpRight className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>

                {/* 2. AI Cleansed Title */}
                <div className="glass-card">
                  <h3 className="card-title"><Wand2 className="w-5 h-5 text-cyan-400" /> AI 기사 제목 정화</h3>
                  <div className="title-comparison-container">
                    <div className="comparison-box original">
                      <span className="box-tag">기사 원래 제목</span>
                      <p>{analysisResult.original_title}</p>
                    </div>
                    <div className="comparison-box cleansed">
                      <span className="box-tag accent-tag">정화된 객관적 제목</span>
                      <p>{analysisResult.cleaned_title}</p>
                      <button className="btn-copy" onClick={() => {
                        navigator.clipboard.writeText(analysisResult.cleaned_title);
                        alert("정화된 제목이 복사되었습니다.");
                      }}>
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. Subjectivity Index */}
                <div className="glass-card">
                  <h3 className="card-title"><Gauge className="w-5 h-5 text-yellow-400" /> 주관성 / 선동 지수</h3>
                  <div className="progress-bar-wrapper">
                    <div className="progress-info">
                      <label>선동성 표현 지수</label>
                      <span>{analysisResult.subjectivity_score}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${analysisResult.subjectivity_score}%` }}></div>
                    </div>
                    <p className="progress-desc">
                      {analysisResult.subjectivity_score > 70 
                        ? '감탄사, 자극적 형용사, 속어, 극단적 비유의 어조가 대량 탐지되었습니다. 미디어 왜곡 유입에 유의하십시오.'
                        : analysisResult.subjectivity_score > 40
                        ? '대체로 무난한 문체이나, 부분적으로 과장 또는 낚시성 헤드라인의 어휘가 감지되었습니다.'
                        : '수치, 출처 명시, 중립적 대명사를 적극 사용한 객관적 서술로 평가됩니다.'}
                    </p>
                  </div>
                </div>

              </div>

              {/* Right Column: Summaries, Timeline, Discussion */}
              <div className="flex flex-col gap-6">
                
                {/* 4. Summaries */}
                <div className="glass-card">
                  <h3 className="card-title"><FileText className="w-5 h-5 text-emerald-400" /> 3줄 핵심 요약</h3>
                  <ul className="summaries-list">
                    {analysisResult.summary_3_lines?.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </div>

                {/* 5. Timeline */}
                <div className="glass-card">
                  <h3 className="card-title"><Clock className="w-5 h-5 text-teal-400" /> 정정 보도 타임라인</h3>
                  <div className="timeline-box">
                    {timelineData.length > 0 ? (
                      timelineData.map((event) => (
                        <div className="timeline-event-node" key={event.id}>
                          <div className={`timeline-event-dot ${getTimelineDotClass(event.event_type)}`}></div>
                          <div className="timeline-event-header">
                            <span className="event-date">{event.event_date}</span>
                            <span className="event-media">{event.media_name}</span>
                          </div>
                          <div className="event-title">{event.title}</div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">등록된 정정 보도 흐름 정보가 없습니다.</p>
                    )}
                  </div>
                </div>

                {/* 6. Discussion and Disputes */}
                <div className="glass-card discussion-section">
                  <h3 className="card-title"><MessageSquare className="w-5 h-5 text-pink-400" /> 집단지성 팩트 토론 스레드</h3>
                  
                  {/* Write comment form */}
                  <form className="report-form" onSubmit={handlePostDispute}>
                    <textarea 
                      className="textarea-opinion" 
                      placeholder="이 분석 결과에 이의가 있거나 추가 팩트 근거를 제시하고 싶다면 작성해 주세요..."
                      value={newOpinion}
                      onChange={(e) => setNewOpinion(e.target.value)}
                      required
                    />
                    <input 
                      type="url" 
                      className="input-evidence" 
                      placeholder="증빙 자료 URL (공식 자료, 통계청, 법령집 링크 등)"
                      value={evidenceUrl}
                      onChange={(e) => setEvidenceUrl(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary mt-2" disabled={submittingDispute}>
                      <Send className="w-4 h-4" /> 의견 게시하기
                    </button>
                  </form>

                  {/* Comments Feed */}
                  <div className="reports-feed">
                    {disputes.length > 0 ? (
                      disputes.map((report) => (
                        <div className="report-item-card" key={report.id}>
                          <div className="report-item-content">
                            <div className="report-item-meta">
                              <span className="user-tag">@{report.user_email?.split('@')[0]}</span>
                              <span>&bull;</span>
                              <span>{new Date(report.created_at).toLocaleDateString()}</span>
                            </div>
                            <p className="report-item-opinion">{report.opinion}</p>
                            {report.evidence_url && (
                              <a href={report.evidence_url} target="_blank" rel="noopener noreferrer" className="evidence-badge">
                                <ArrowUpRight className="w-3 h-3" /> 증거 자료 링크
                              </a>
                            )}
                          </div>
                          <button 
                            className={`btn-vote ${localStorage.getItem(`voted_${report.id}`) ? 'voted' : ''}`}
                            onClick={() => handleUpvote(report.id)}
                          >
                            <ThumbsUp className="w-4 h-4" />
                            <span>{report.upvotes}</span>
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500 text-center py-6">첫 번째 토론 의견을 남겨보세요!</p>
                    )}
                  </div>
                </div>

              </div>

            </div>
          )}
        </>
      )}

      {/* Catalog Search Screen */}
      {currentView === 'catalog' && (
        <section className="catalog-section">
          <div className="catalog-header">
            <h2 className="catalog-title"><BookOpen className="w-6 h-6 text-indigo-400" /> 공인 팩트체크 검증 보관소</h2>
            <div className="catalog-search-box">
              <Search className="w-4 h-4 text-slate-400" />
              <input 
                type="text" 
                className="catalog-search-input" 
                placeholder="검색어 또는 사건 주장 키워드 검색..." 
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
              />
            </div>
          </div>

          {loadingCatalog ? (
            <div className="spinner-wrapper">
              <div className="spinner"></div>
              <p>데이터베이스 불러오는 중...</p>
            </div>
          ) : (
            <div className="catalog-grid">
              {catalogFacts.length > 0 ? (
                catalogFacts.map((fact) => (
                  <div className="catalog-card" key={fact.id}>
                    <div>
                      <div className="catalog-card-header">
                        <h4 className="catalog-claim">{fact.claim}</h4>
                        {getRatingBadge(fact.fact_rating)}
                      </div>
                      <p className="catalog-explanation">{fact.explanation}</p>
                    </div>
                    <div className="catalog-card-footer">
                      <span className="catalog-date">등록일: {new Date(fact.created_at || Date.now()).toLocaleDateString()}</span>
                      {fact.source_url && (
                        <a href={fact.source_url} target="_blank" rel="noopener noreferrer" className="rating-source-btn">
                          출처 문서 <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-2 text-center py-12 text-slate-500">
                  일치하는 팩트체크 정보가 없습니다. 다른 검색어를 입력해 보세요.
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default App;
