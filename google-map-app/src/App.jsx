import React, { useState, useEffect } from 'react';
import { 
  APIProvider, 
  Map, 
  Marker, 
  InfoWindow 
} from '@vis.gl/react-google-maps';
import { 
  MapPin, 
  Search, 
  Settings, 
  Trash2, 
  Plus, 
  X, 
  Key, 
  Compass,
  Map as MapIcon
} from 'lucide-react';
import './App.css';

// Preset landmark locations in Seoul
const PRESET_PLACES = [
  { 
    id: 'preset-1', 
    name: '경복궁', 
    lat: 37.5759, 
    lng: 126.9768, 
    description: '조선 왕조의 법궁으로, 서울을 대표하는 아름다운 고궁 중 하나입니다.', 
    type: 'preset' 
  },
  { 
    id: 'preset-2', 
    name: 'N서울타워', 
    lat: 37.5511, 
    lng: 126.9882, 
    description: '남산 꼭대기에 위치하여 서울 시내를 한눈에 내려다볼 수 있는 핵심 랜드마크입니다.', 
    type: 'preset' 
  },
  { 
    id: 'preset-3', 
    name: '북촌 한옥마을', 
    lat: 37.5829, 
    lng: 126.9835, 
    description: '전통 한옥들이 보존되어 있어 서울의 고전적인 골목길 정취를 느낄 수 있는 옛 동네입니다.', 
    type: 'preset' 
  },
  { 
    id: 'preset-4', 
    name: '롯데월드타워', 
    lat: 37.5126, 
    lng: 127.1025, 
    description: '세계에서 5번째로 높은 초고층 빌딩으로, 한강과 롯데월드를 내려다볼 수 있는 전망대가 명소입니다.', 
    type: 'preset' 
  }
];

export default function App() {
  // Key state settings
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gmp_api_key') || '');
  const [tempApiKey, setTempApiKey] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Places state (Presets + Custom locations)
  const [places, setPlaces] = useState(() => {
    const savedCustoms = localStorage.getItem('gmp_custom_places');
    const customPlaces = savedCustoms ? JSON.parse(savedCustoms) : [];
    return [...PRESET_PLACES, ...customPlaces];
  });

  const [activeTab, setActiveTab] = useState('all'); // 'all', 'preset', 'custom'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState(null);

  // Map state
  const [mapCenter, setMapCenter] = useState({ lat: 37.5665, lng: 126.9780 }); // 서울시청 중심
  const [zoom, setZoom] = useState(12);

  // Click-to-add marker creator states
  const [creatorCoords, setCreatorCoords] = useState(null);
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  // Persist custom places to localStorage
  useEffect(() => {
    const customList = places.filter(p => p.type === 'custom');
    localStorage.setItem('gmp_custom_places', JSON.stringify(customList));
  }, [places]);

  // Handle map click to drop custom marker coordinates
  const handleMapClick = (e) => {
    if (!e.detail.latLng) return;
    const { lat, lng } = e.detail.latLng;
    setCreatorCoords({ lat, lng });
    setCustomName('');
    setCustomDesc('');
    setSelectedPlace(null); // Close active InfoWindow when dropping a new draft pin
  };

  // Add custom marker to state
  const handleSaveCustomPlace = (e) => {
    e.preventDefault();
    if (!customName.trim() || !creatorCoords) return;

    const newPlace = {
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      lat: creatorCoords.lat,
      lng: creatorCoords.lng,
      description: customDesc.trim() || '사용자가 직접 추가한 맞춤형 위치 마커입니다.',
      type: 'custom'
    };

    setPlaces(prev => [...prev, newPlace]);
    setSelectedPlace(newPlace);
    setMapCenter({ lat: newPlace.lat, lng: newPlace.lng });
    setCreatorCoords(null); // Close creator form
  };

  // Remove custom marker
  const handleDeletePlace = (id, e) => {
    e.stopPropagation(); // Avoid triggering item click
    setPlaces(prev => prev.filter(p => p.id !== id));
    if (selectedPlace && selectedPlace.id === id) {
      setSelectedPlace(null);
    }
  };

  // Handle selecting location in sidebar
  const handleSelectPlace = (place) => {
    setSelectedPlace(place);
    setMapCenter({ lat: place.lat, lng: place.lng });
    setZoom(14); // Zoom in closer on click
    setCreatorCoords(null); // Cancel current draft pin creation
  };

  // API Key Submission
  const handleApiKeySubmit = (e) => {
    e.preventDefault();
    if (!tempApiKey.trim()) return;
    localStorage.setItem('gmp_api_key', tempApiKey.trim());
    setApiKey(tempApiKey.trim());
  };

  // Clear API Key
  const handleClearApiKey = () => {
    localStorage.removeItem('gmp_api_key');
    setApiKey('');
    setTempApiKey('');
    setIsSettingsOpen(false);
  };

  // Filtered Place list
  const filteredPlaces = places.filter(place => {
    const matchesSearch = place.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          place.description.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (activeTab === 'all') return matchesSearch;
    return matchesSearch && place.type === activeTab;
  });

  return (
    <div class="app-container">
      
      {/* 1. Left Sidebar Navigation */}
      <aside class="sidebar">
        <div class="sidebar-header">
          <div class="api-icon-wrapper" style={{ width: '32px', height: '32px', margin: '0' }}>
            <Compass size={18} />
          </div>
          <h1>MapMarker <span>Explorer</span></h1>
        </div>

        {/* Search Panel */}
        <div class="search-container">
          <div class="search-input-wrapper">
            <Search size={16} />
            <input 
              type="text" 
              class="search-input" 
              placeholder="장소 이름 또는 설명 검색..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Tab Filters */}
        <div class="tabs-container">
          <button 
            class={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            전체
          </button>
          <button 
            class={`tab-btn ${activeTab === 'preset' ? 'active' : ''}`}
            onClick={() => setActiveTab('preset')}
          >
            랜드마크
          </button>
          <button 
            class={`tab-btn ${activeTab === 'custom' ? 'active' : ''}`}
            onClick={() => setActiveTab('custom')}
          >
            나만의 마커
          </button>
        </div>

        {/* Dynamic Marker Creator Form */}
        {creatorCoords && (
          <div class="marker-creator">
            <div class="creator-header">
              <Plus size={14} />
              <span>새로운 장소 등록</span>
            </div>
            <div class="creator-coords">
              위도: {creatorCoords.lat.toFixed(5)}, 경도: {creatorCoords.lng.toFixed(5)}
            </div>
            <form class="creator-form" onSubmit={handleSaveCustomPlace}>
              <input 
                type="text" 
                class="creator-input" 
                placeholder="장소 이름 입력..."
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
              <input 
                type="text" 
                class="creator-input" 
                placeholder="짧은 설명 입력..." 
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
              />
              <div class="creator-actions">
                <button type="submit" class="btn btn-creator-save">저장</button>
                <button 
                  type="button" 
                  class="btn btn-creator-cancel"
                  onClick={() => setCreatorCoords(null)}
                >
                  취소
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Places List Item rendering */}
        <div class="places-list">
          {filteredPlaces.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '2rem', fontSize: '0.85rem' }}>
              일치하는 마커가 존재하지 않습니다.
            </div>
          ) : (
            filteredPlaces.map(place => (
              <div 
                key={place.id}
                class={`place-item ${selectedPlace && selectedPlace.id === place.id ? 'active' : ''}`}
                onClick={() => handleSelectPlace(place)}
              >
                <div class="place-title-row">
                  <span class="place-title">{place.name}</span>
                  <span class={`place-badge ${place.type}`}>
                    {place.type === 'preset' ? '랜드마크' : '나만의 마커'}
                  </span>
                </div>
                <p class="place-desc">{place.description}</p>
                <div class="place-meta">
                  <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>
                    위도: {place.lat.toFixed(4)}
                  </span>
                  {place.type === 'custom' && (
                    <button 
                      class="btn-delete-place"
                      onClick={(e) => handleDeletePlace(place.id, e)}
                      title="마커 삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sidebar Footer Settings toggle */}
        <div class="sidebar-footer">
          <button class="btn-footer" onClick={() => setIsSettingsOpen(true)}>
            <Settings size={15} />
            <span>구글 지도 설정</span>
          </button>
        </div>
      </aside>

      {/* 2. Main Map View Canvas */}
      <main class="map-canvas-container">
        {!apiKey ? (
          // Setup API Key screen if missing
          <div class="api-placeholder">
            <div class="api-card">
              <div class="api-icon-wrapper">
                <Key size={26} />
              </div>
              <h2>Google Maps API 설정</h2>
              <p>
                이 컴포넌트는 최신 React용 공식 라이브러리인 <strong>@vis.gl/react-google-maps</strong>를 활용해 구동됩니다.<br />
                지도를 화면에 표시하려면 사용자의 Google Maps API Key가 필요합니다.
              </p>
              <form class="api-input-group" onSubmit={handleApiKeySubmit}>
                <label for="input-api-key">API Key 입력</label>
                <input 
                  type="text" 
                  id="input-api-key"
                  class="api-input" 
                  placeholder="AIzaSy..." 
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  required
                />
                <button type="submit" class="btn-submit-api">인증하고 시작하기</button>
              </form>
              <div class="api-instructions">
                💡 입력하신 API Key는 데이터베이스나 서버로 유출되지 않으며, 사용자의 브라우저 로컬 저장소(localStorage)에 안전하게 임시 보관됩니다.<br />
                API Key가 없으시다면 <a href="https://developers.google.com/maps/documentation/javascript/get-api-key" target="_blank" rel="noopener noreferrer">Google Maps 개발자 가이드</a>에서 무료로 발급받으실 수 있습니다.
              </div>
            </div>
          </div>
        ) : (
          // Wrap with API Provider only if key exists
          <APIProvider apiKey={apiKey}>
            <div class="map-overlay-tip">
              <MapPin size={14} style={{ color: 'var(--primary)' }} />
              <span>지도를 클릭하면 해당 위치에 마커를 등록할 수 있습니다.</span>
            </div>
            
            <div class="map-wrapper">
              <Map
                center={mapCenter}
                zoom={zoom}
                onClick={handleMapClick}
                onCenterChanged={(e) => setMapCenter(e.detail.center)}
                onZoomChanged={(e) => setZoom(e.detail.zoom)}
                mapId="DEMO_MAP_ID" // For Advanced Markers demo
                style={{ width: '100%', height: '100%' }}
                disableDefaultUI={false}
              >
                {/* Render Preset & Custom Markers */}
                {places.map(place => (
                  <Marker 
                    key={place.id}
                    position={{ lat: place.lat, lng: place.lng }}
                    onClick={() => handleSelectPlace(place)}
                  />
                ))}

                {/* Show InfoWindow if a Marker is selected */}
                {selectedPlace && (
                  <InfoWindow
                    position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
                    onCloseClick={() => setSelectedPlace(null)}
                  >
                    <div class="infowindow-content">
                      <h4>{selectedPlace.name}</h4>
                      <p>{selectedPlace.description}</p>
                    </div>
                  </InfoWindow>
                )}

                {/* Temporary marker helper showing clicked draft coordinate before save */}
                {creatorCoords && (
                  <Marker 
                    position={creatorCoords}
                    opacity={0.6}
                  />
                )}
              </Map>
            </div>
          </APIProvider>
        )}

        {/* settings Dialog Modal */}
        {isSettingsOpen && (
          <div class="settings-overlay">
            <div class="settings-card">
              <div class="settings-header">
                <h3><Settings size={18} /> 구글 지도 설정</h3>
                <button class="btn-close-settings" onClick={() => setIsSettingsOpen(false)}>
                  <X size={18} />
                </button>
              </div>
              <div class="settings-body">
                <div class="settings-group">
                  <label>인증 API Key 상태</label>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', background: 'rgba(0,0,0,0.2)', padding: '0.6rem', borderRadius: '6px' }}>
                    {apiKey ? `${apiKey.slice(0, 8)}... (${apiKey.length}자)` : '키가 등록되지 않음'}
                  </div>
                </div>
                <button class="btn-clear-api" onClick={handleClearApiKey}>
                  API Key 초기화 및 로그아웃
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

    </div>
  );
}
