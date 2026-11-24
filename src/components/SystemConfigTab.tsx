import React, { useState, useEffect } from 'react';
import { supabase, clearSupabaseConfig } from '../lib/supabase';
import type { Student, ClassCounts, SchoolBranding, PhotoConfig } from '../types';
import { saveStoredStudents } from '../utils/studentStorage';
import { updateAddressToGoogleDrive } from '../utils/googleDriveAddress';
import { PromotionModal } from './config/PromotionModal';
import { BrandingConfigCard } from './config/BrandingConfigCard';

interface SystemConfigTabProps {
  students: Student[];
  classCounts: ClassCounts;
  warningThreshold: number;
  focusThreshold: number;
  schoolBranding: SchoolBranding;
  photoConfig: PhotoConfig;
  onClassCountChange: (grade: number, count: number) => void;
  onThresholdChange: (warning: number, focus: number) => void;
  onStudentsUpdated: (newStudents: Student[]) => void;
  onResetPenalties: () => void;
  onSchoolBrandingChange: (branding: SchoolBranding) => void;
  onPhotoConfigChange: (config: PhotoConfig) => void;
  rulesPdfUrl?: string;
  onUpdateRulesPdfUrl?: (url: string) => void;
  currentAddressUrl?: string;
  qrCodeDataUrl?: string;
}

export const SystemConfigTab: React.FC<SystemConfigTabProps> = ({
  students,
  classCounts,
  warningThreshold,
  focusThreshold,
  schoolBranding,
  photoConfig,
  onClassCountChange,
  onThresholdChange,
  onStudentsUpdated,
  onResetPenalties,
  onSchoolBrandingChange,
  onPhotoConfigChange,
  rulesPdfUrl,
  onUpdateRulesPdfUrl,
  currentAddressUrl = 'https://example.trycloudflare.com',
  qrCodeDataUrl = '',
}) => {
  const [warningInput, setWarningInput] = useState(warningThreshold);
  const [focusInput, setFocusInput] = useState(focusThreshold);
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState<boolean>(false);

  // 🔑 Google OAuth2 & Drive 연동 상태 관리
  const [googleClientId, setGoogleClientId] = useState<string>('');
  const [isDriveConnected, setIsDriveConnected] = useState<boolean>(false);
  const [driveEmail, setDriveEmail] = useState<string>('');
  
  // 📖 구글 드라이브 연동 상세 설명서 토글 상태
  const [showGuide, setShowGuide] = useState<boolean>(false);

  // 🌐 3열 스마트폰 보안 제어 상태 관리
  const [useNamedTunnel, setUseNamedTunnel] = useState<boolean>(false);
  const [accessPermissions, setAccessPermissions] = useState({
    teacher: false,
    discipline: true,
    vicePrincipal: true,
    admin: true,
  });
  const [timerEnabled, setTimerEnabled] = useState<boolean>(true);
  const [startTime, setStartTime] = useState<string>('07:30');
  const [endTime, setEndTime] = useState<string>('08:40');
  const [overrideTimer, setOverrideTimer] = useState<boolean>(true);

  // DB에서 저장된 Google Client ID 로드
  useEffect(() => {
    const fetchGoogleConfig = async () => {
      try {
        const { data } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'google_client_id')
          .single();
        if (data?.value) {
          setGoogleClientId(typeof data.value === 'string' ? data.value : JSON.parse(data.value));
        }
      } catch (err) {
        console.warn('google_client_id 로드 안됨:', err);
      }
    };
    fetchGoogleConfig();
  }, []);

  const saveConfigToSupabase = async (key: string, value: any) => {
    try {
      const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
      const { error } = await supabase.from('settings').upsert(
        { key, value: stringValue, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      if (error) console.warn('settings 테이블 저장 참고:', error.message);
    } catch (err) {
      console.error('DB 동기화 오류:', err);
    }
  };

  // 🔗 동적 Client ID 기반 구글 OAuth2 로그인 처리
  const handleGoogleConnect = () => {
    if (!googleClientId.trim()) {
      alert('⚠️ 먼저 아래 가이드를 참고하여 Google Client ID를 입력하고 [저장]을 눌러주세요.');
      return;
    }

    if (!(window as any).google?.accounts?.oauth2) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = () => requestGoogleToken();
      document.body.appendChild(script);
    } else {
      requestGoogleToken();
    }
  };

  const requestGoogleToken = () => {
    try {
      const client = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: googleClientId.trim(),
        scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
        callback: async (tokenResponse: any) => {
          if (tokenResponse.access_token) {
            const accessToken = tokenResponse.access_token;
            setIsDriveConnected(true);

            try {
              const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              const info = await res.json();
              setDriveEmail(info.email || '연동 완료');
            } catch {
              setDriveEmail('연동 완료 계정');
            }

            if (currentAddressUrl && qrCodeDataUrl) {
              await updateAddressToGoogleDrive(accessToken, currentAddressUrl, qrCodeDataUrl);
            }

            alert('🎉 Google Drive 계정 연동 및 유동 주소/QR 코드 저장 성공!');
          }
        },
      });
      client.requestAccessToken();
    } catch (err) {
      console.error('Google OAuth 초기화 에러:', err);
      alert('⚠️ Google Client ID가 올바른지 확인해 주세요.');
    }
  };

  const handleSaveClientId = () => {
    if (!googleClientId.trim()) {
      alert('Client ID를 입력해 주세요.');
      return;
    }
    saveConfigToSupabase('google_client_id', googleClientId.trim());
    alert('🎉 Google Client ID가 DB에 저장되었습니다!');
  };

  const handleGoogleDisconnect = () => {
    if (confirm('🔌 Google Drive 계정 연동을 해제하시겠습니까?\n(다음 인수인계 교사 계정으로 바꿀 때 사용합니다.)')) {
      setIsDriveConnected(false);
      setDriveEmail('');
      alert('연동이 해제되었습니다.');
    }
  };

  const handleResetDbConfig = () => {
    if (confirm('🔑 현재 연동된 Supabase DB Key를 삭제하고 초기화하시겠습니까?')) {
      clearSupabaseConfig();
    }
  };

  const handlePdfFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      alert('⚠️ PDF 파일만 업로드할 수 있습니다.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (onUpdateRulesPdfUrl) {
        onUpdateRulesPdfUrl(result);
        saveConfigToSupabase('rules_pdf_url', result);
        alert('🎉 학생 생활 지도 규정 PDF가 성공적으로 등록되었습니다!');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeletePdf = () => {
    if (confirm('📜 등록된 학생 생활 지도 규정 PDF를 삭제하시겠습니까?')) {
      if (onUpdateRulesPdfUrl) {
        onUpdateRulesPdfUrl('');
        saveConfigToSupabase('rules_pdf_url', '');
        alert('삭제되었습니다.');
      }
    }
  };

  const handleSaveThresholds = () => {
    if (warningInput >= focusInput) {
      alert('1단계(경고) 기준 횟수는 2단계(집중지도) 기준 횟수보다 작아야 합니다.');
      return;
    }
    onThresholdChange(warningInput, focusInput);
    saveConfigToSupabase('thresholds', {
      warning_threshold: warningInput,
      focus_threshold: focusInput,
    });
    alert(`지도 기준이 DB에 저장되었습니다!\n- 1단계 경고: ${warningInput}회\n- 2단계 집중지도: ${focusInput}회`);
  };

  const handleClassCountChangeAndSave = (grade: number, count: number) => {
    onClassCountChange(grade, count);
    const updatedCounts = { ...classCounts, [grade]: count };
    saveConfigToSupabase('class_counts', updatedCounts);
  };

  const handleSaveSecuritySettings = () => {
    saveConfigToSupabase('network_security_config', {
      useNamedTunnel,
      accessPermissions,
      timerEnabled,
      startTime,
      endTime,
      overrideTimer,
    });
    alert('🎉 스마트폰 접속 및 보안 제어 설정이 DB에 저장되었습니다!');
  };

  return (
    <div className="w-full h-full overflow-y-auto pb-10 p-2 md:p-4">
      {/* 🎯 items-stretch로 1, 2, 3열 세로 끝선 완벽 통일 */}
      <div className="grid grid-cols-1 md:grid-cols-[280px_1fr_1fr] gap-3.5 items-stretch max-w-[1250px] mx-auto">

        {/* ================= 📌 1열: 학교 브랜딩 & 기본 학급/지도 운용 설정 ================= */}
        <div className="flex flex-col justify-between space-y-2.5 h-full min-w-0">
          <div className="flex-1 flex flex-col justify-between">
            <BrandingConfigCard
              schoolBranding={schoolBranding}
              onSchoolBrandingChange={onSchoolBrandingChange}
              saveConfigToSupabase={saveConfigToSupabase}
            />
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-2.5 shadow-sm space-y-1 shrink-0">
            <div className="border-b border-slate-200/60 pb-0.5">
              <h2 className="text-xs font-black text-slate-900 flex items-center gap-1">
                <span>🏢</span> 학년별 총 학급 수 설정
              </h2>
            </div>
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {[1, 2, 3].map((g) => (
                <div key={g} className="bg-white border border-slate-300 rounded-xl p-1 flex flex-col items-center justify-center shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-700 mb-0.5">{g}학년</span>
                  <div className="flex items-center gap-0.5">
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={classCounts[g as keyof ClassCounts] ?? 1}
                      onChange={(e) => handleClassCountChangeAndSave(g, Number(e.target.value))}
                      className="w-8 border border-slate-300 rounded-lg text-center font-black text-xs text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-500 py-0.5"
                    />
                    <span className="text-[10px] font-bold text-slate-700">반</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-2.5 shadow-sm space-y-1 shrink-0">
            <div className="border-b border-slate-200/60 pb-0.5 flex justify-between items-center">
              <h2 className="text-xs font-black text-slate-900 flex items-center gap-1">
                <span>🎯</span> 지도 단계별 기준 횟수
              </h2>
              <button 
                onClick={handleSaveThresholds} 
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-2 py-0.5 rounded-lg text-[10px] cursor-pointer shadow-sm"
              >
                저장
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <div className="bg-amber-50/80 border border-amber-300 rounded-xl p-1 flex flex-col items-center">
                <span className="text-[10px] font-bold text-amber-950 mb-0.5">1단계(경고)</span>
                <div className="flex items-center gap-0.5">
                  <input
                    type="number"
                    value={warningInput}
                    onChange={(e) => setWarningInput(Number(e.target.value))}
                    className="w-10 border border-amber-300 rounded-lg text-center font-black text-xs bg-white focus:outline-none py-0.5"
                  />
                  <span className="text-[10px] font-bold text-amber-900">회</span>
                </div>
              </div>

              <div className="bg-rose-50/80 border border-rose-300 rounded-xl p-1 flex flex-col items-center">
                <span className="text-[10px] font-bold text-rose-950 mb-0.5">2단계(집중)</span>
                <div className="flex items-center gap-0.5">
                  <input
                    type="number"
                    value={focusInput}
                    onChange={(e) => setFocusInput(Number(e.target.value))}
                    className="w-10 border border-rose-300 rounded-lg text-center font-black text-xs bg-white focus:outline-none py-0.5"
                  />
                  <span className="text-[10px] font-bold text-rose-900">회</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================= 📌 2열: 클라우드 저장소 & DB/인수인계 관리 ================= */}
        <div className="flex flex-col justify-between space-y-2 h-full min-w-0">
          
          {/* ✨ Google Drive 연동 및 Client ID 설정 카드 */}
          <div className="bg-gradient-to-br from-white to-blue-50/40 border border-blue-200 rounded-2xl p-2.5 shadow-sm space-y-2 shrink-0">
            <div className="border-b border-blue-100 pb-0.5 flex justify-between items-center">
              <h2 className="text-xs font-black text-slate-900 flex items-center gap-1">
                <span>📁</span> Google Drive 연동 (접속주소/QR)
              </h2>
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${isDriveConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                {isDriveConnected ? '연동됨' : '미연동'}
              </span>
            </div>

            {/* Google Client ID 입력 영역 */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-600 block">Google OAuth Client ID</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="xxxx...apps.googleusercontent.com"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  className="flex-1 border border-slate-300 rounded-lg px-2 py-1 text-[10px] bg-white focus:outline-none focus:border-blue-500 truncate"
                />
                <button
                  onClick={handleSaveClientId}
                  className="bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded-lg shrink-0 cursor-pointer"
                >
                  저장
                </button>
              </div>
            </div>

            {isDriveConnected ? (
              <div className="space-y-1 pt-1 border-t border-blue-100">
                <div className="p-1.5 bg-white rounded-xl border border-blue-200 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium text-[10px]">계정:</span>
                  <span className="font-bold text-blue-950 truncate max-w-[170px] text-[11px]">{driveEmail}</span>
                </div>
                <button 
                  onClick={handleGoogleDisconnect}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-1 rounded-xl text-[11px] transition-all cursor-pointer"
                >
                  🔌 계정 연결 해제 및 변경 (인수인계용)
                </button>
              </div>
            ) : (
              <button 
                onClick={handleGoogleConnect}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-1.5 rounded-xl text-xs transition-all shadow-sm cursor-pointer flex items-center justify-center gap-1"
              >
                🔗 Google 계정 연결하기
              </button>
            )}

            {/* 📖 Google Client ID 발급 및 연동 가이드 */}
            <div className="pt-1 border-t border-blue-100">
              <button
                onClick={() => setShowGuide(!showGuide)}
                className="w-full text-[10px] font-bold text-blue-600 hover:text-blue-800 flex items-center justify-between py-1 cursor-pointer"
              >
                <span>❓ Client ID 발급 및 연동 방법 (상세 가이드)</span>
                <span>{showGuide ? '▲ 접기' : '▼ 보기'}</span>
              </button>

              {showGuide && (
                <div className="mt-1.5 p-2 bg-slate-50 rounded-xl border border-slate-200 text-[10px] text-slate-600 space-y-2 leading-relaxed max-h-[220px] overflow-y-auto">
                  <div className="font-bold text-slate-900 border-b border-slate-200 pb-1">
                    🛠️ Google Cloud Console 발급 및 연동 순서
                  </div>
                  
                  <div className="space-y-1">
                    <p className="font-bold text-blue-900">1. 구글 클라우드 콘솔 이동 및 로그인</p>
                    <p className="pl-2">
                      <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" className="text-blue-600 underline font-bold">console.cloud.google.com</a> 접속 ➔ 서비스 약관 동의(첫 항목 필수 체크) ➔ 상단 프로젝트 선택창에서 <strong>[새 프로젝트]</strong> 생성.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-blue-900">2. Google Drive API 활성화</p>
                    <p className="pl-2">
                      상단 검색창에 <strong>Google Drive API</strong> 검색 ➔ 클릭 후 파란색 <strong>[사용]</strong> 버튼 클릭.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-blue-900">3. OAuth 동의 화면 구성</p>
                    <p className="pl-2">
                      좌측 <strong>[사용자 인증 정보]</strong> ➔ <strong>[OAuth 동의 화면]</strong> 클릭 ➔ <strong>앱 이름</strong>, <strong>사용자 지원 이메일</strong>, <strong>개발자 이메일</strong> 입력 후 <strong>[만들기]</strong> 클릭.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-blue-900">4. OAuth 클라이언트 ID 생성</p>
                    <p className="pl-2">
                      <strong>[OAuth 클라이언트 만들기]</strong> 클릭 ➔ 애플리케이션 유형: <strong>웹 애플리케이션</strong> 선택 ➔ 승인된 JavaScript 원본에 <code>http://localhost:5173</code> (또는 포트에 맞는 주소) 추가 ➔ <strong>[만들기]</strong> 클릭.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-blue-900">5. Client ID 입력 및 권한 동의</p>
                    <p className="pl-2">
                      생성된 <strong>클라이언트 ID</strong>(<code>xxxx.apps.googleusercontent.com</code>)를 복사하여 위 입력란에 붙여넣고 <strong>[저장]</strong> ➔ <strong>[🔗 Google 계정 연결하기]</strong> 클릭 ➔ 구글 팝업창에서 <strong>"앱에서 사용하는 특정 Google Drive 파일에 한해 확인, 수정..."</strong> 권한 체크박스에 <strong>반드시 체크(☑)</strong> 후 계속 진행.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 규정 PDF 등록 */}
          <div className="bg-white border border-slate-300 rounded-2xl p-2 shadow-sm space-y-1 shrink-0">
            <div className="border-b border-slate-200 pb-0.5 flex justify-between items-center">
              <h2 className="text-xs font-black text-slate-900 flex items-center gap-1">📜 규정 PDF 등록</h2>
              {rulesPdfUrl ? (
                <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">✓ 등록됨</span>
              ) : (
                <span className="text-[9px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">미등록</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-bold py-1.5 rounded-xl text-xs cursor-pointer text-center truncate">
                📁 규정 PDF 파일 선택
                <input type="file" accept="application/pdf" onChange={handlePdfFileUpload} className="hidden" />
              </label>
              {rulesPdfUrl && (
                <button onClick={handleDeletePdf} className="bg-rose-50 text-rose-600 border border-rose-200 font-bold px-2 py-1.5 rounded-xl text-xs">삭제</button>
              )}
            </div>
          </div>

          {/* 새 학기 진급 학번 처리 */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-2.5 shadow-md space-y-1 border border-slate-700 shrink-0">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1 border-b border-slate-700 pb-0.5">
                <span className="text-xs">🔀</span>
                <h2 className="text-xs font-black text-white">새 학기 진급 학번 처리</h2>
              </div>
              <p className="text-[10px] text-slate-300 font-medium">
                새 학기 엑셀 명단을 붙여넣어 학번 일괄 변경/졸업 처리를 진행합니다.
              </p>
            </div>
            <button
              onClick={() => setIsPromotionModalOpen(true)}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white font-black py-1.5 rounded-xl text-xs transition-all shadow-md cursor-pointer flex items-center justify-center gap-1"
            >
              🚀 진급 학번 일괄 처리창 열기
            </button>
          </div>

          {/* 학교 DB 연동 설정 */}
          <div className="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-2 shadow-sm space-y-1 shrink-0">
            <h2 className="text-xs font-black text-blue-950 flex items-center gap-1">🔑 학교 DB 연동 설정</h2>
            <button onClick={handleResetDbConfig} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 rounded-xl text-xs transition-all cursor-pointer">
              ⚡ DB Key 연동 해제 및 재설정하기
            </button>
          </div>

          {/* 💾 데이터 관리 & 인수인계 (백업 / 복원 / 초기화) */}
          <div className="bg-white border border-slate-300 rounded-2xl p-2 shadow-sm space-y-1.5 shrink-0">
            <h2 className="text-xs font-black text-slate-900 flex items-center gap-1">💾 데이터 관리 & 인수인계</h2>
            
            <div className="grid grid-cols-2 gap-1 text-xs">
              <button 
                onClick={() => alert('백업 기능 구현 예정')}
                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold py-1 rounded-lg cursor-pointer text-[10px]"
              >
                📥 전체 백업 (.json)
              </button>
              <button 
                onClick={() => alert('복원 기능 구현 예정')}
                className="bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 font-bold py-1 rounded-lg cursor-pointer text-[10px]"
              >
                📤 데이터 복원하기
              </button>
            </div>

            <div className="border-t border-slate-100 pt-1 flex gap-1 text-xs">
              <button onClick={() => confirm('지도 내역을 초기화하시겠습니까?') && onResetPenalties()} className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-1 rounded-lg cursor-pointer text-[10px]">지도 내역 초기화</button>
              <button onClick={() => confirm('전체 명단을 초기화하시겠습니까?') && (saveStoredStudents([]), onStudentsUpdated([]))} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-1 rounded-lg cursor-pointer text-[10px]">학생 명단 초기화</button>
            </div>
          </div>

        </div>

        {/* ================= 📌 3열: 스마트폰 외부 접속 & 보안 제어 (타입 및 레이아웃 수정 완료) ================= */}
        <div className="flex flex-col h-full min-w-0">
          <div className="bg-white border border-slate-300 rounded-2xl p-3 md:p-4 shadow-sm h-full flex flex-col justify-between space-y-2 min-w-0">
            
            {/* 헤더 영역 */}
            <div className="border-b border-slate-200 pb-2 flex items-center justify-between shrink-0">
              <h2 className="text-xs md:text-sm font-black text-slate-900 flex items-center gap-1.5 truncate">
                <span className="text-blue-500">🌐</span> 스마트폰 외부 접속 & 보안 제어
              </h2>
              <button
                onClick={handleSaveSecuritySettings}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1 rounded-xl text-xs cursor-pointer shadow-sm transition-all shrink-0"
              >
                저장
              </button>
            </div>

            {/* 1) 접속 주소 방식 선택 */}
            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="text-[11px] font-bold text-slate-800 block">1) 접속 주소 방식 선택</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUseNamedTunnel(false)}
                  className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    !useNamedTunnel
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  ⚡ 변동 주소 <span className="text-[10px] opacity-80">(TryCloudflare)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUseNamedTunnel(true)}
                  className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    useNamedTunnel
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  📌 고정 주소 <span className="text-[10px] opacity-80">(Named Tunnel)</span>
                </button>
              </div>

              <div className="p-2 bg-amber-50/70 border border-amber-200 rounded-xl text-[10px] text-amber-900 leading-tight space-y-0.5">
                <p className="font-bold">💡 변동 주소 방식이란?</p>
                <p className="text-slate-600">
                  별도 가입 없이 즉시 사용 가능한 방식입니다. PC를 재부팅할 때마다 외부 접속 주소(URL)가 새로 발급됩니다.
                </p>
              </div>
            </div>

            {/* 2) 계정 그룹별 외부 접속 제어 */}
            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="text-[11px] font-bold text-slate-800 block">2) 계정 그룹별 외부 접속 제어 (선택)</label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px]">일반교사</span>
                  <button
                    onClick={() => setAccessPermissions(p => ({ ...p, teacher: !p.teacher }))}
                    className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                      accessPermissions.teacher ? 'bg-emerald-600 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {accessPermissions.teacher ? '🔒 허용' : '🔒 교내전용'}
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px]">인성부 교사</span>
                  <button
                    onClick={() => setAccessPermissions(p => ({ ...p, discipline: !p.discipline }))}
                    className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                      accessPermissions.discipline ? 'bg-emerald-600 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {accessPermissions.discipline ? '🔒 허용' : '🔒 교내전용'}
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px]">교감/교장</span>
                  <button
                    onClick={() => setAccessPermissions(p => ({ ...p, vicePrincipal: !p.vicePrincipal }))}
                    className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                      accessPermissions.vicePrincipal ? 'bg-emerald-600 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {accessPermissions.vicePrincipal ? '🔒 허용' : '🔒 교내전용'}
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px]">관리자</span>
                  <button
                    onClick={() => setAccessPermissions(p => ({ ...p, admin: !p.admin }))}
                    className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                      accessPermissions.admin ? 'bg-emerald-600 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {accessPermissions.admin ? '🔒 허용' : '🔒 교내전용'}
                  </button>
                </div>
              </div>
            </div>

            {/* 3) 등교 지도 시간제 접속 타이머 */}
            <div className="space-y-1.5 flex flex-col justify-center">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-800">3) 등교 지도 시간제 접속 타이머</label>
                <input
                  type="checkbox"
                  checked={timerEnabled}
                  onChange={(e) => setTimerEnabled(e.target.checked)}
                  className="w-4 h-4 accent-slate-900 cursor-pointer"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-700">접속 허용 시간:</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="border border-slate-300 rounded px-1 py-0.5 text-xs bg-white font-bold"
                    />
                    <span>~</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="border border-slate-300 rounded px-1 py-0.5 text-xs bg-white font-bold"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[10px]">
                  <span className="text-slate-500 font-medium">{endTime} 이후 외부 접속 제한 정책:</span>
                  <span className="font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">🚫 전체 차단</span>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px]">
                  <span className="font-bold text-slate-700">관리자 예외 스위치</span>
                  <button
                    onClick={() => setOverrideTimer(!overrideTimer)}
                    className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                      overrideTimer ? 'bg-purple-600 text-white' : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    {overrideTimer ? '🟢 ON (허용)' : '⚪ OFF'}
                  </button>
                </div>
              </div>
            </div>

            {/* 4) 학생 사진 표시 설정 (PhotoConfig 타입 맞춤 적용) */}
            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="text-[11px] font-bold text-slate-800 block">4) 학생 사진 표시 설정</label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  onClick={() => {
                    const updated = 'always_on' as PhotoConfig;
                    onPhotoConfigChange(updated);
                    saveConfigToSupabase('photo_config', updated);
                  }}
                  className={`py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    (photoConfig as any) === 'always_on' || (photoConfig as any)?.mode === 'always'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  켜기
                </button>

                <button
                  onClick={() => {
                    const updated = 'never' as PhotoConfig;
                    onPhotoConfigChange(updated);
                    saveConfigToSupabase('photo_config', updated);
                  }}
                  className={`py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    (photoConfig as any) === 'never' || (photoConfig as any)?.mode === 'never'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  끄기
                </button>

                <button
                  onClick={() => {
                    const updated = 'auto' as PhotoConfig;
                    onPhotoConfigChange(updated);
                    saveConfigToSupabase('photo_config', updated);
                  }}
                  className={`py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    (photoConfig as any) === 'auto' || (photoConfig as any)?.mode === 'auto'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  자율
                </button>
              </div>
            </div>

          </div>
        </div>

      </div>

      <PromotionModal
        isOpen={isPromotionModalOpen}
        onClose={() => setIsPromotionModalOpen(false)}
        students={students}
        onStudentsUpdated={onStudentsUpdated}
      />

    </div>
  );
};

export default SystemConfigTab;