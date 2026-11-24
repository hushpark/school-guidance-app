import React, { useState, useRef, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import type { Student, Penalty, PhotoConfig } from '../types';

interface RealtimeTabProps {
  students: Student[];
  penalties: Penalty[];
  inputStudentId: string;
  matchedStudent: Student | null;
  isSubmitting: boolean;
  onInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSelectStudent?: (student: Student) => void;
  onAddPenalty: (e: React.FormEvent) => void;
  onDeletePenalty?: (id: string) => void;
  studentPenaltyCounts: Record<string, { count: number; first7thDate?: string }>;
  warningThreshold?: number;
  focusThreshold?: number;
  userRole?: string;
  photoConfig?: PhotoConfig;
  onNavigateToSubTab?: (target: 'date' | 'list') => void;
}

const LAST_UPDATED_KEY = 'STUDENT_LAST_UPDATED_AT';

export const RealtimeTab: React.FC<RealtimeTabProps> = ({
  students = [],
  penalties = [],
  inputStudentId,
  matchedStudent,
  isSubmitting,
  onInputChange,
  onSelectStudent,
  onAddPenalty,
  onDeletePenalty,
  studentPenaltyCounts,
  warningThreshold = 4,
  focusThreshold = 7,
  userRole = 'teacher',
  photoConfig = 'allow_toggle',
  onNavigateToSubTab,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [userTogglePhoto, setUserTogglePhoto] = useState<boolean>(true);
  const [modalStudent, setModalStudent] = useState<Student | null>(null);

  // 🎯 모바일 키패드 모드: 기본은 'numeric'(숫자 우선), 전환 시 'text'(문자/한글)
  const [mobileInputMode, setMobileInputMode] = useState<'numeric' | 'text'>('numeric');

  // 🎯 학생 개인 단속 이력 전용 모달 상태
  const [historyModalStudent, setHistoryModalStudent] = useState<Student | null>(null);

  // 📅 학생관리에서 저장된 마지막 학생수정일(기준일) 상태
  const [lastUpdatedDate, setLastUpdatedDate] = useState<string>('');

  const [isRetroModalOpen, setIsRetroModalOpen] = useState<boolean>(false);
  const getTodayFormatted = () => new Date().toISOString().split('T')[0];
  const [retroDate, setRetroDate] = useState<string>(getTodayFormatted());
  const [retroBatchText, setRetroBatchText] = useState<string>('');

  // 🎯 2열 수동 높이 조절 스크롤 영역 (280px)
  const [listHeight, setListHeight] = useState<number>(280);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // 기준일 동기화 로드
  useEffect(() => {
    const savedDate = localStorage.getItem(LAST_UPDATED_KEY);
    if (savedDate) {
      setLastUpdatedDate(savedDate);
    } else {
      const today = new Date();
      const formatted = `${today.getFullYear()}. ${String(today.getMonth() + 1).padStart(2, '0')}. ${String(today.getDate()).padStart(2, '0')}.`;
      setLastUpdatedDate(formatted);
    }
  }, []);

  const isAbsentStudent = (student: Student | null) => {
    if (!student || !student.name) return false;
    return student.name.includes('결번') || student.name.includes('궐번');
  };

  const activeStudents = students.filter((s) => !isAbsentStudent(s));

  const isPhotoVisible =
    photoConfig === 'always_on' ? true :
      photoConfig === 'always_off' ? false :
        userTogglePhoto;

  const canToggle = photoConfig === 'allow_toggle' && (userRole === 'admin' || userRole === 'manager' || userRole === 'teacher');

  const searchKeyword = (inputStudentId || '').trim().toLowerCase();
  const searchResults = searchKeyword
    ? activeStudents.filter(
      (s) => (s.id && String(s.id).toLowerCase().includes(searchKeyword)) ||
        (s.name && s.name.toLowerCase().includes(searchKeyword))
    ).slice(0, 5)
    : [];

  const handleSelect = (s: Student) => {
    if (onSelectStudent) {
      onSelectStudent(s);
    }
    setIsDropdownOpen(false);
  };

  const getStudentPhotoUrl = (student: Student, extension: string = 'jpg') => {
    if (student.photoUrl && (student.photoUrl.startsWith('http://') || student.photoUrl.startsWith('https://'))) {
      return student.photoUrl;
    }

    const cleanPath = `/photos/${student.id}.${extension}`;

    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      return `http://localhost:5173${cleanPath}`;
    }

    return cleanPath;
  };

  // 🎯 학생 개인별 누적 단속 이력 리스트 추출 함수 (최신순 정렬)
  const getStudentPenaltyHistory = (studentId: string) => {
    return penalties
      .filter((p) => String(p.student_id) === String(studentId) && p.created_at)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((p) => {
        const pDate = new Date(p.created_at);
        const y = pDate.getFullYear();
        const m = String(pDate.getMonth() + 1).padStart(2, '0');
        const d = String(pDate.getDate()).padStart(2, '0');
        const dayName = ['일', '월', '화', '수', '목', '금', '토'][pDate.getDay()];
        const timeStr = pDate.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
        return {
          id: p.id,
          dateStr: `${y}.${m}.${d}. (${dayName})`,
          timeStr,
        };
      });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedStudent || isSubmitting) return;

    if (isAbsentStudent(matchedStudent)) {
      alert('⚠️ 결번(궐번) 처리된 학생은 생활 지도 단속 등록을 할 수 없습니다.');
      return;
    }

    const studentName = matchedStudent.name;

    onAddPenalty(e);

    setToastMessage(`⚡ ${studentName} 등록 완료!`);
    setTimeout(() => setToastMessage(null), 1800);

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 50);
  };

  const handleBatchRetroSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retroBatchText.trim()) {
      alert('등록할 학번 또는 이름을 입력해 주세요.');
      return;
    }

    const lines = retroBatchText
      .split(/\r\n|\n|\r/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const payload: any[] = [];
    let successCount = 0;
    let failCount = 0;

    const customTimestamp = `${retroDate}T12:00:00+09:00`;

    lines.forEach((line) => {
      const tokens = line.split(/[\t,\s]+/).map((t) => t.trim()).filter((t) => t.length > 0);
      tokens.forEach((token) => {
        const found = activeStudents.find((s) => String(s.id) === token || s.name === token);
        if (found) {
          payload.push({
            student_id: found.id,
            grade: found.grade,
            created_at: customTimestamp,
          });
          successCount++;
        } else {
          failCount++;
        }
      });
    });

    if (payload.length === 0) {
      alert('일치하는 학생 정보를 찾을 수 없습니다.');
      return;
    }

    try {
      const { error } = await supabase.from('penalties').insert(payload);
      if (error) {
        alert('과거 내역 등록 중 오류가 발생했습니다.');
        return;
      }

      setToastMessage(`🎉 과거 단속 총 ${successCount}건 등록 완료! (${retroDate})`);
      setTimeout(() => setToastMessage(null), 2000);

      setRetroBatchText('');
      setIsRetroModalOpen(false);

      if (failCount > 0) {
        alert(`총 ${successCount}건 등록 완료! (미인식/일치하지 않는 학번 ${failCount}건 제외됨)`);
      }
    } catch (err) {
      console.error(err);
      alert('등록 실패');
    }
  };

  const now = new Date();
  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();

  const todayStr = `${todayY}-${String(todayM + 1).padStart(2, '0')}-${String(todayD).padStart(2, '0')}`;

  const todayPenalties = penalties.filter((p) => {
    if (!p.created_at) return false;
    const pDate = new Date(p.created_at);
    return (
      pDate.getFullYear() === todayY &&
      pDate.getMonth() === todayM &&
      pDate.getDate() === todayD
    );
  });

  const todayPenalizedStudentIds = Array.from(new Set(todayPenalties.map((p) => String(p.student_id))));

  // 🎯 오류 없이 100% 복사되는 강화된 학번 복사 함수
  const handleCopyTodayStudentIds = () => {
    const d = new Date();
    const todayFormatted = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const todayIds: string[] = [];
    const seen = new Set<string>();

    penalties.forEach((p) => {
      if (!p.created_at || !p.student_id) return;
      const pDate = new Date(p.created_at);
      const pDateStr = `${pDate.getFullYear()}-${String(pDate.getMonth() + 1).padStart(2, '0')}-${String(pDate.getDate()).padStart(2, '0')}`;

      if (pDateStr === todayFormatted) {
        const sId = String(p.student_id).trim();
        const studentInfo = students.find((s) => String(s.id) === sId);
        if (studentInfo && isAbsentStudent(studentInfo)) return;

        if (!seen.has(sId)) {
          seen.add(sId);
          todayIds.push(sId);
        }
      }
    });

    if (todayIds.length === 0) {
      alert('오늘 단속된 학생 명단이 없습니다.');
      return;
    }

    const copyText = todayIds.join('\n');

    try {
      const textarea = document.createElement('textarea');
      textarea.value = copyText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();

      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);

      if (successful) {
        alert(`📋 오늘 단속 학생 ${todayIds.length}명의 학번이 복사되었습니다!\n(줄바꿈으로 붙여넣기 가능)`);
      } else {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyText).then(() => {
            alert(`📋 오늘 단속 학생 ${todayIds.length}명의 학번이 복사되었습니다!`);
          });
        } else {
          alert('클립보드 복사에 실패했습니다.');
        }
      }
    } catch (err) {
      console.error('복사 실행 에러:', err);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(copyText)
          .then(() => alert(`📋 오늘 단속 학생 ${todayIds.length}명의 학번이 복사되었습니다!`))
          .catch(() => alert('클립보드 복사 권한이 차단되었습니다.'));
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);

    const startY = e.clientY;
    const startHeight = listHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const newHeight = Math.max(180, Math.min(750, startHeight + deltaY));
      setListHeight(newHeight);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const todayPenalizedStudents = activeStudents.filter((s) => todayPenalizedStudentIds.includes(String(s.id)));
  const todayGrade1Count = todayPenalizedStudents.filter((s) => s.grade === 1).length;
  const todayGrade2Count = todayPenalizedStudents.filter((s) => s.grade === 2).length;
  const todayGrade3Count = todayPenalizedStudents.filter((s) => s.grade === 3).length;

  const totalPenalizedStudentIds = Object.keys(studentPenaltyCounts || {});
  const totalPenalizedStudents = activeStudents.filter((s) => totalPenalizedStudentIds.includes(String(s.id)));
  const totalPenalizedStudentCount = totalPenalizedStudents.length;
  const totalGrade1Count = totalPenalizedStudents.filter((s) => s.grade === 1).length;
  const totalGrade2Count = totalPenalizedStudents.filter((s) => s.grade === 2).length;
  const totalGrade3Count = totalPenalizedStudents.filter((s) => s.grade === 3).length;

  const totalStudentCount = activeStudents.length;
  const grade1Count = activeStudents.filter((s) => s.grade === 1).length;
  const grade2Count = activeStudents.filter((s) => s.grade === 2).length;
  const grade3Count = activeStudents.filter((s) => s.grade === 3).length;

  const warningStudents = Object.entries(studentPenaltyCounts || {})
    .reduce<{ student: Student; count: number }[]>((acc, [studentId, data]) => {
      if (data.count >= warningThreshold) {
        const student = activeStudents.find((s) => String(s.id) === String(studentId));
        if (student) acc.push({ student, count: data.count });
      }
      return acc;
    }, []);

  const warningGrade1Count = warningStudents.filter((item) => item.student.grade === 1).length;
  const warningGrade2Count = warningStudents.filter((item) => item.student.grade === 2).length;
  const warningGrade3Count = warningStudents.filter((item) => item.student.grade === 3).length;

  const intensiveStudents = Object.entries(studentPenaltyCounts || {})
    .reduce<{ student: Student; count: number; first7thDate?: string }[]>((acc, [studentId, data]) => {
      if (data.count >= focusThreshold) {
        const student = activeStudents.find((s) => String(s.id) === String(studentId));
        if (student) {
          acc.push({ student, count: data.count, first7thDate: data.first7thDate });
        }
      }
      return acc;
    }, []);

  const intensiveGrade1Count = intensiveStudents.filter((item) => item.student.grade === 1).length;
  const intensiveGrade2Count = intensiveStudents.filter((item) => item.student.grade === 2).length;
  const intensiveGrade3Count = intensiveStudents.filter((item) => item.student.grade === 3).length;

  const newlyIntensiveTodayStudents = intensiveStudents.filter((item) => {
    const isPenalizedToday = todayPenalizedStudentIds.includes(String(item.student.id));
    const isAchievedToday = item.first7thDate === todayStr || isPenalizedToday;
    return isAchievedToday;
  });

  const hasNewIntensiveToday = newlyIntensiveTodayStudents.length > 0;
  const isMatchedAbsent = isAbsentStudent(matchedStudent);

  // 🎯 키패드 모드 토글 (숫자 ↔ 한글/문자)
  const toggleMobileInputMode = () => {
    const nextMode = mobileInputMode === 'numeric' ? 'text' : 'numeric';
    setMobileInputMode(nextMode);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 50);
  };

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5 items-start relative">

      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-emerald-400 font-extrabold text-xs px-5 py-3 rounded-2xl shadow-2xl border border-emerald-500/30 flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-3 duration-150">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 👈 1열: [학생 검색 카드] */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm h-[415px] flex flex-col justify-between">
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2 text-slate-800 min-w-0">
              <span className="text-lg shrink-0">🔍</span>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-800 tracking-tight truncate">
                학생 검색
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canToggle && (
                <button
                  type="button"
                  onClick={() => setUserTogglePhoto(!userTogglePhoto)}
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 shadow-sm border ${userTogglePhoto
                    ? 'bg-emerald-500 text-white border-emerald-600 hover:bg-emerald-600 active:scale-95'
                    : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300 active:scale-95'
                    }`}
                  title="사진 표시/숨김 스위치"
                >
                  <span>{userTogglePhoto ? '🖼️ 사진 ON' : '🙈 사진 OFF'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsRetroModalOpen(true)}
                className="text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap shadow-sm"
                title="어제나 과거 날짜의 단속 내역을 등록합니다"
              >
                📅 과거 내역 등록
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 relative">
            <div className="relative flex items-center shrink-0">
              {/* 🎯 모바일에서 숫자 우선 열림 + 문자 입력 완벽 지원 */}
              <input
                ref={inputRef}
                type="text"
                inputMode={mobileInputMode}
                autoComplete="off"
                autoCorrect="off"
                spellCheck="false"
                placeholder="학번/이름 입력 후 [엔터]"
                value={inputStudentId}
                onChange={(e) => {
                  onInputChange(e);
                  setIsDropdownOpen(true);
                }}
                onFocus={() => setIsDropdownOpen(true)}
                className="w-full bg-slate-50 border-2 border-emerald-500 rounded-2xl pl-3.5 pr-36 py-2.5 text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-4 focus:ring-emerald-500/10 transition-all shadow-inner"
              />

              {/* 🎯 [123 / 가] 키패드 모드 전환 버튼 & [단속 등록] 버튼 */}
              <div className="absolute right-1.5 flex items-center gap-1 z-10">
                <button
                  type="button"
                  onClick={toggleMobileInputMode}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all border cursor-pointer ${
                    mobileInputMode === 'numeric'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                      : 'bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200'
                  }`}
                  title="클릭하여 숫자 우선 키패드 / 문자 키패드 전환"
                >
                  {mobileInputMode === 'numeric' ? '🔢 123' : '🔤 가'}
                </button>

                <button
                  type="submit"
                  disabled={!matchedStudent || isSubmitting || isMatchedAbsent}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold tracking-tight transition-all shadow-sm flex items-center gap-1 cursor-pointer ${matchedStudent && !isSubmitting && !isMatchedAbsent
                    ? 'bg-rose-600 hover:bg-rose-700 text-white active:scale-95'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
                    }`}
                >
                  <span>🚨</span>
                  <span>단속 등록</span>
                </button>
              </div>

              {isDropdownOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl z-40 overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {searchResults.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => handleSelect(s)}
                      className="p-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between transition-colors text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-extrabold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                          {s.id}
                        </span>
                        <span className="font-bold text-slate-900">{s.name}</span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {s.grade}학년 {s.classNum}반 {s.number}번
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 h-[275px] flex items-center justify-center relative shadow-2xs">
              {matchedStudent ? (
                <div className="flex items-center justify-center gap-4 w-full animate-in fade-in duration-150">
                  {isPhotoVisible && (
                    <div
                      onClick={() => setModalStudent(matchedStudent)}
                      className="relative group cursor-pointer w-24 h-32 bg-white rounded-2xl overflow-hidden border-2 border-slate-200 shrink-0 shadow-md flex items-center justify-center p-0.5"
                      title="클릭 시 크게 보기 및 단속이력 확인"
                    >
                      {isMatchedAbsent ? (
                        <div className="w-full h-full bg-rose-50 flex items-center justify-center text-rose-500 font-black text-sm">
                          결번
                        </div>
                      ) : (
                        <img
                          src={getStudentPhotoUrl(matchedStudent, 'jpg')}
                          alt={matchedStudent.name}
                          className="w-full h-full object-cover object-top rounded-xl group-hover:scale-105 transition-all"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            if (target.src.endsWith('.jpg')) {
                              target.src = getStudentPhotoUrl(matchedStudent, 'JPG');
                            } else if (target.src.endsWith('.JPG')) {
                              target.src = getStudentPhotoUrl(matchedStudent, 'png');
                            } else {
                              target.onerror = null;
                              target.src = `https://api.dicebear.com/7.x/bottts/svg?seed=${matchedStudent.id}`;
                            }
                          }}
                        />
                      )}
                      <div className="absolute inset-0 bg-slate-950/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                        🔍 이력보기
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 shrink-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-xl text-slate-900">
                        {matchedStudent.name}
                      </span>
                      <span className="bg-slate-200 text-slate-800 text-[11px] font-bold font-mono px-1.5 py-0.5 rounded-md">
                        {matchedStudent.id}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-slate-600">
                      {matchedStudent.grade}학년 {matchedStudent.classNum}반 {matchedStudent.number}번
                    </p>

                    {isMatchedAbsent ? (
                      <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 pt-1">
                        <span>🚫</span> 결번 처리된 학생입니다.
                      </p>
                    ) : (
                      <div className="pt-0.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHistoryModalStudent(matchedStudent)}
                          className="text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1 rounded-xl transition-all shadow-2xs cursor-pointer flex items-center gap-1.5 active:scale-95"
                          title="클릭 시 전체 날짜별 단속 이력 조회"
                        >
                          <span>🚨 누적 단속: <b>{studentPenaltyCounts[matchedStudent.id]?.count || 0}회</b></span>
                          <span className="text-[9px] bg-rose-200/80 text-rose-800 px-1.5 py-0.2 rounded font-extrabold">📅 이력</span>
                        </button>
                        {(studentPenaltyCounts[matchedStudent.id]?.count || 0) >= focusThreshold && (
                          <span className="text-amber-500 font-bold text-sm" title="집중지도 대상">⚠️</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center text-slate-400 text-xs font-medium space-y-1 my-auto py-2">
                  <p className="text-xl">⚡</p>
                  <p className="font-bold text-slate-600 text-xs">학생 학번/이름 입력 후 [엔터]</p>
                  <p className="text-slate-400 text-[11px]">모바일 터치 시 숫자 키패드가 먼저 열립니다.</p>
                </div>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* 👉 2열: [오늘 단속 명단] */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex flex-col justify-between h-[415px]">
        <div className="space-y-2">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
            <div
              onClick={() => onNavigateToSubTab && onNavigateToSubTab('date')}
              className="flex items-center gap-1 cursor-pointer group hover:opacity-80 transition-all shrink-0"
              title="클릭 시 일자별 단속 명단 페이지로 이동합니다"
            >
              <span className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1 group-hover:text-blue-600 whitespace-nowrap">
                <span>📋</span> 오늘 단속 명단
              </span>
              <span className="text-[10px] text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">➔</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyTodayStudentIds}
                className="h-7 px-3 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded-xl text-xs transition-all shadow-sm cursor-pointer flex items-center gap-1 active:scale-95 whitespace-nowrap"
                title="오늘 단속 대상 전체 학번을 줄바꿈(\n)으로 복사"
              >
                <span>📋</span>
                <span>학번 복사</span>
              </button>

              <span className="h-7 px-2.5 font-mono font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl text-xs flex items-center justify-center whitespace-nowrap">
                오늘 {todayPenalties.length}건
              </span>
            </div>
          </div>

          {todayPenalties.length > 0 ? (
            <div
              style={{ height: `${listHeight}px` }}
              className="space-y-1.5 overflow-y-auto pr-1 transition-none"
            >
              {todayPenalties.map((p) => {
                const student = students.find((s) => String(s.id) === String(p.student_id));
                const timeStr = new Date(p.created_at).toLocaleTimeString('ko-KR', {
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={p.id}
                    className="bg-slate-50 border border-slate-100 rounded-xl p-2.5 flex items-center justify-between hover:bg-slate-100/80 transition-colors"
                  >
                    <div
                      onClick={() => {
                        if (student) setModalStudent(student);
                      }}
                      className="flex items-center gap-1.5 cursor-pointer hover:underline group"
                      title="클릭하여 학생 프로필 사진 및 이력 보기"
                    >
                      <span className="font-mono text-[11px] font-extrabold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md group-hover:bg-blue-100">
                        {p.student_id}
                      </span>
                      <span className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                        {student ? student.name : '학생 정보 없음'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{timeStr}</span>
                    </div>

                    {onDeletePenalty && (
                      <button
                        onClick={() => onDeletePenalty(p.id)}
                        className="text-[11px] text-slate-300 hover:text-rose-600 hover:bg-rose-50 p-1 rounded-lg transition-all cursor-pointer"
                        title="단속 내역 삭제"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              style={{ height: `${listHeight}px` }}
              className="text-center text-slate-400 text-xs font-medium flex items-center justify-center"
            >
              오늘 단속된 내역이 없습니다.
            </div>
          )}
        </div>

        <div
          onMouseDown={handleMouseDown}
          className={`w-full py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl flex items-center justify-center cursor-row-resize select-none transition-colors group mt-1 ${isResizing ? 'bg-emerald-100 border-emerald-400' : ''
            }`}
          title="마우스로 위아래로 끌어서 목록 높이 조절"
        >
          <div className="flex items-center gap-1.5 text-slate-400 group-hover:text-slate-600 font-extrabold text-[9px]">
            <span className="h-0.5 w-6 bg-slate-300 group-hover:bg-slate-400 rounded-full inline-block"></span>
            <span>↕️ 목록 높이 드래그 조절</span>
            <span className="h-0.5 w-6 bg-slate-300 group-hover:bg-slate-400 rounded-full inline-block"></span>
          </div>
        </div>
      </div>

      {/* 👉 3열: 📊 [학생 및 단속 현황 통계 카드] */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm h-[415px] flex flex-col justify-between">
        <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 shrink-0">
          <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
            <span>📊</span> 학생 및 단속 현황 통계
          </h2>
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            실시간 집계
          </span>
        </div>

        <div className="flex-1 flex flex-col justify-between pt-2">
          {/* 전체 등록 학생 수 & 기준일 (줄바꿈 없이 아래로 배치) */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 space-y-2">
            <div className="flex justify-between items-center">
              <div>
                <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1">
                  <span>👥</span> 전체 등록 학생 수
                </span>
                {lastUpdatedDate && (
                  <p className="text-[10px] font-mono font-bold text-emerald-700 mt-0.5 pl-4">
                    기준일: {lastUpdatedDate}
                  </p>
                )}
              </div>
              <span className="text-base font-black font-mono text-slate-900 shrink-0">
                {totalStudentCount}명
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-slate-200/60">
              <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
                <span className="text-xs font-bold text-slate-500 block mb-0.5">1학년</span>
                <span className="text-sm font-black font-mono text-blue-600">{grade1Count}명</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
                <span className="text-xs font-bold text-slate-500 block mb-0.5">2학년</span>
                <span className="text-sm font-black font-mono text-emerald-600">{grade2Count}명</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
                <span className="text-xs font-bold text-slate-500 block mb-0.5">3학년</span>
                <span className="text-sm font-black font-mono text-purple-600">{grade3Count}명</span>
              </div>
            </div>
          </div>

          {/* 오늘 단속 학생 수 & 누적 단속 학생 수 */}
          <div className="grid grid-cols-2 gap-2">
            <div
              onClick={() => onNavigateToSubTab && onNavigateToSubTab('date')}
              className="bg-rose-50/70 border border-rose-200 rounded-2xl p-2.5 flex flex-col justify-between cursor-pointer hover:bg-rose-100/80 transition-all shadow-2xs group min-h-[66px]"
              title="클릭 시 일자별 단속 명단으로 이동"
            >
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-bold text-rose-900 truncate">오늘 단속 학생 수</span>
                <span className="text-[10px] text-rose-400 group-hover:text-rose-600 font-bold shrink-0">➔</span>
              </div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-black font-mono text-rose-600">
                  {todayPenalizedStudents.length}명
                </span>
                <span className="text-[9px] font-mono font-bold text-rose-500 bg-rose-100/80 px-1 py-0.5 rounded shrink-0">
                  ({todayGrade1Count}/{todayGrade2Count}/{todayGrade3Count})
                </span>
              </div>
            </div>

            <div className="bg-slate-100/80 border border-slate-200 rounded-2xl p-2.5 flex flex-col justify-between min-h-[66px]">
              <span className="text-[11px] font-bold text-slate-800 truncate">누적 단속 학생 수</span>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-black font-mono text-slate-800">
                  {totalPenalizedStudentCount}명
                </span>
                <span className="text-[9px] font-mono font-bold text-slate-600 bg-slate-200/80 px-1 py-0.5 rounded shrink-0">
                  ({totalGrade1Count}/{totalGrade2Count}/{totalGrade3Count})
                </span>
              </div>
            </div>
          </div>

          {/* N회 이상 단속 학생 수 & N회 이상 집중지도 대상 학생 수 */}
          <div className="grid grid-cols-2 gap-2">
            <div
              onClick={() => onNavigateToSubTab && onNavigateToSubTab('list')}
              className="bg-amber-50/80 border border-amber-200 rounded-2xl p-2.5 flex flex-col justify-between cursor-pointer hover:bg-amber-100/80 transition-all shadow-2xs group min-h-[66px]"
              title="클릭 시 기준별 누적 명단으로 이동"
            >
              <div className="flex justify-between items-center gap-1">
                <span className="text-[11px] font-bold text-amber-900 flex items-center gap-0.5 whitespace-nowrap shrink-0">
                  <span>🟡</span>
                  <span className="font-extrabold">{warningThreshold}회↑</span>
                  <span>단속 학생</span>
                </span>
                <span className="text-[10px] text-amber-400 group-hover:text-amber-700 font-bold shrink-0">➔</span>
              </div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-black font-mono text-amber-700">
                  {warningStudents.length}명
                </span>
                <span className="text-[9px] font-mono font-bold text-amber-700 bg-amber-100/80 px-1 py-0.5 rounded shrink-0">
                  ({warningGrade1Count}/{warningGrade2Count}/{warningGrade3Count})
                </span>
              </div>
            </div>

            <div
              onClick={() => onNavigateToSubTab && onNavigateToSubTab('list')}
              className={`border rounded-2xl p-2.5 flex flex-col justify-between cursor-pointer min-h-[66px] transition-all duration-300 ${hasNewIntensiveToday
                ? 'bg-rose-500 text-white border-rose-600 shadow-lg animate-pulse ring-2 ring-rose-300/80'
                : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-800'
                }`}
              title="클릭 시 기준별 누적 명단으로 이동"
            >
              <div className="flex justify-between items-center gap-1">
                <span className="text-[11px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0">
                  <span>🔥</span>
                  <span className="font-extrabold">{focusThreshold}회↑</span>
                  <span>집중지도</span>
                </span>
                {hasNewIntensiveToday ? (
                  <span className="bg-white text-rose-600 text-[8px] font-black px-1.5 py-0.2 rounded-full animate-bounce shrink-0">
                    🚨신규!
                  </span>
                ) : (
                  <span className="text-[10px] opacity-70 shrink-0">➔</span>
                )}
              </div>

              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-black font-mono">
                  {intensiveStudents.length}명
                </span>
                <span className={`text-[9px] font-mono font-bold px-1 py-0.5 rounded shrink-0 ${hasNewIntensiveToday
                  ? 'bg-rose-600 text-white border border-rose-400'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}>
                  ({intensiveGrade1Count}/{intensiveGrade2Count}/{intensiveGrade3Count})
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 과거 날짜 내역 등록 팝업 모달 */}
      {isRetroModalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 max-w-md w-full space-y-3.5 shadow-2xl animate-in zoom-in-95 duration-150 relative">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <span>📅</span> 과거 단속 내역 등록
              </h3>
              <button
                onClick={() => setIsRetroModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleBatchRetroSubmit} className="space-y-3">
              <div className="flex items-center justify-between bg-amber-50/70 border border-amber-200 rounded-xl p-2.5">
                <span className="text-xs font-bold text-amber-900 whitespace-nowrap">단속 발생 일자</span>
                <input
                  type="date"
                  value={retroDate}
                  onChange={(e) => setRetroDate(e.target.value)}
                  className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:border-amber-500 shadow-sm cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">
                  학번 또는 이름 (여러 명 붙여넣기 가능)
                </label>
                <textarea
                  rows={5}
                  placeholder={`[예시: 1명 또는 여러 명 입력 가능]\n10101\n10102\n홍길동\n이순신`}
                  value={retroBatchText}
                  onChange={(e) => setRetroBatchText(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-mono font-bold leading-relaxed focus:outline-none focus:border-amber-500 resize-none"
                  autoFocus
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsRetroModalOpen(false)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs transition-all cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 rounded-xl text-xs transition-all shadow-md cursor-pointer"
                >
                  🚀 과거 내역 등록하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🎯 학생 프로필 사진 & 누적 단속 이력 모달 */}
      {(modalStudent || historyModalStudent) && (() => {
        const targetStudent = modalStudent || historyModalStudent;
        if (!targetStudent) return null;
        const studentHistory = getStudentPenaltyHistory(targetStudent.id);

        return (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 relative text-center max-h-[90vh] flex flex-col">
              <button
                onClick={() => { setModalStudent(null); setHistoryModalStudent(null); }}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 font-bold text-sm cursor-pointer z-10"
              >
                ✕
              </button>

              <div className="space-y-3 shrink-0">
                <img
                  src={getStudentPhotoUrl(targetStudent, 'jpg')}
                  alt={targetStudent.name}
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (target.src.endsWith('.jpg')) {
                      target.src = getStudentPhotoUrl(targetStudent, 'JPG');
                    } else if (target.src.endsWith('.JPG')) {
                      target.src = getStudentPhotoUrl(targetStudent, 'png');
                    } else {
                      target.onerror = null;
                      target.src = `https://api.dicebear.com/7.x/bottts/svg?seed=${targetStudent.id}`;
                    }
                  }}
                  className="w-28 h-36 rounded-2xl object-cover object-top mx-auto border-2 border-emerald-500 shadow-md"
                />

                <div className="space-y-0.5">
                  <h3 className="text-xl font-black text-slate-900">{targetStudent.name}</h3>
                  <p className="text-xs font-semibold text-slate-600">
                    {targetStudent.grade}학년 {targetStudent.classNum}반 {targetStudent.number}번 ({targetStudent.id})
                  </p>
                </div>
              </div>

              {/* 🎯 누적 단속 날짜 및 시간 히스토리 목록 영역 */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2 flex-1 overflow-hidden flex flex-col text-left">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 shrink-0">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1">
                    <span>🚨</span> 누적 단속 이력
                  </span>
                  <span className="text-[10px] font-mono font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                    총 {studentHistory.length}회
                  </span>
                </div>

                <div className="overflow-y-auto space-y-1.5 pr-0.5 max-h-40 flex-1">
                  {studentHistory.length === 0 ? (
                    <div className="text-center py-6 text-slate-400 text-xs font-medium">
                      단속 기록이 없습니다. 🎉
                    </div>
                  ) : (
                    studentHistory.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="bg-white border border-slate-200/80 rounded-xl px-2.5 py-1.5 flex items-center justify-between text-xs shadow-2xs hover:bg-emerald-50/50 transition-colors"
                      >
                        <span className="font-mono font-bold text-slate-700 text-[11px]">
                          {item.dateStr}
                        </span>
                        <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-100 text-[10px]">
                          {item.timeStr}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <button
                onClick={() => { setModalStudent(null); setHistoryModalStudent(null); }}
                className="w-full bg-slate-900 text-white font-bold py-2.5 rounded-xl text-xs hover:bg-slate-800 transition-all cursor-pointer shrink-0"
              >
                닫기
              </button>
            </div>
          </div>
        );
      })()}

    </div>
  );
};