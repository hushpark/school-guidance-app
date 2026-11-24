import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import type { Student, ClassCounts } from '../types';

interface StudentManageTabProps {
  students: Student[];
  classCounts: ClassCounts;
  onStudentsUpdated: (newStudents: Student[]) => void;
}

const LAST_UPDATED_KEY = 'STUDENT_LAST_UPDATED_AT';

export const StudentManageTab: React.FC<StudentManageTabProps> = ({
  students,
  classCounts,
  onStudentsUpdated,
}) => {
  const [targetGrade, setTargetGrade] = useState<number>(1);
  const [targetClass, setTargetClass] = useState<number>(1);

  const [viewGrade, setViewGrade] = useState<number>(1);
  const [viewClass, setViewClass] = useState<number>(1);

  const [leftNamesText, setLeftNamesText] = useState('');
  const [rightNamesText, setRightNamesText] = useState('');

  const [singleGrade, setSingleGrade] = useState<number>(1);
  const [singleClass, setSingleClass] = useState<number>(1);
  const [singleNum, setSingleNum] = useState<number>(1);
  const [singleName, setSingleName] = useState<string>('');

  const [deleteGrade, setDeleteGrade] = useState<number>(1);
  const [deleteClass, setDeleteClass] = useState<number>(1);

  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // 👁️ 결번 학생 명단 표시/숨김 스위치 상태
  const [showAbsenceStudents, setShowAbsenceStudents] = useState<boolean>(true);

  // 📅 마지막 학생 정보 수정일자 (기준일) 상태
  const [lastUpdatedDate, setLastUpdatedDate] = useState<string>('');

  useEffect(() => {
    setViewGrade(targetGrade);
    setViewClass(targetClass);
  }, [targetGrade, targetClass]);

  // 기준일 로드
  useEffect(() => {
    const savedDate = localStorage.getItem(LAST_UPDATED_KEY);
    if (savedDate) {
      setLastUpdatedDate(savedDate);
    } else {
      const today = new Date();
      const formatted = `${today.getFullYear()}. ${String(today.getMonth() + 1).padStart(2, '0')}. ${String(today.getDate()).padStart(2, '0')}.`;
      setLastUpdatedDate(formatted);
      localStorage.setItem(LAST_UPDATED_KEY, formatted);
    }
  }, []);

  // 학생 수정 시 기준일 갱신 함수
  const recordStudentUpdate = () => {
    const today = new Date();
    const formatted = `${today.getFullYear()}. ${String(today.getMonth() + 1).padStart(2, '0')}. ${String(today.getDate()).padStart(2, '0')}.`;
    setLastUpdatedDate(formatted);
    localStorage.setItem(LAST_UPDATED_KEY, formatted);
  };

  // 📂 데스크톱 앱 & 웹/스마트폰 공용 결번 사진 이동 처리
  const movePhotoToAbsentFolder = async (studentId: string, toAbsent: boolean) => {
    // 1) 학교 메인 PC 데스크톱 앱인 경우
    if ((window as any).electron && (window as any).electron.movePhoto) {
      await (window as any).electron.movePhoto(studentId, toAbsent);
      return;
    }

    // 2) 웹 브라우저나 스마트폰(내부/외부망) 접속인 경우 서버 API로 요청
    try {
      const baseUrl = window.location.protocol === 'file:' ? 'http://localhost:5173' : '';
      await fetch(`${baseUrl}/api/move-photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, toAbsent }),
      });
    } catch (err) {
      console.error('웹/모바일 결번 사진 이동 요청 실패:', err);
    }
  };

  const isAbsentStudent = (student: Student) => {
    return student.name.includes('결번') || student.name.includes('궐번');
  };

  // 🎯 학생 통계 계산 (결번 제외 인원)
  const activeStudents = students.filter((s) => !isAbsentStudent(s));
  const totalStudentCount = activeStudents.length;
  const grade1Count = activeStudents.filter((s) => s.grade === 1).length;
  const grade2Count = activeStudents.filter((s) => s.grade === 2).length;
  const grade3Count = activeStudents.filter((s) => s.grade === 3).length;

  // 🎯 현재 조회 학급(viewGrade, viewClass) 실시간 인원 분석
  const currentClassStudents = students.filter(
    (s) => s.grade === viewGrade && s.classNum === viewClass
  );
  const currentClassActiveCount = currentClassStudents.filter((s) => !isAbsentStudent(s)).length;
  const currentClassAbsentCount = currentClassStudents.filter((s) => isAbsentStudent(s)).length;

  const handleDownloadTemplate = () => {
    const csvContent = "\uFEFF학년,반,번호,성명\n1,1,1,홍길동\n1,1,2,김철수\n1,1,3,이영희";
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', '학생명단_일괄업로드_양식.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAllStudents = () => {
    if (students.length === 0) {
      alert('다운로드할 학생 명단이 없습니다.');
      return;
    }

    const sortedStudents = [...students].sort((a, b) => a.id.localeCompare(b.id));
    let csvContent = "\uFEFF학년,반,번호,성명\n";

    sortedStudents.forEach((s) => {
      csvContent += `${s.grade},${s.classNum},${s.number},${s.name}\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `전체_학생_명단_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const syncStudentsToSupabase = async (updatedList: Student[]) => {
    try {
      const dbPayload = updatedList.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        grade: s.grade,
        class_num: s.classNum,
        number: s.number,
        photo_url: s.photoUrl && s.photoUrl.trim() !== '' ? s.photoUrl : `/photos/${s.id}.jpg`,
      }));

      const { error } = await supabase.from('students').upsert(dbPayload);
      if (error) {
        console.error('Supabase DB 저장 중 오류:', error);
      }
    } catch (err) {
      console.error('Supabase 통신 오류:', err);
    }
  };

  const processFileContent = async (text: string) => {
    const lines = text.split(/\r\n|\n|\r/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length <= 1) {
      alert('업로드한 파일에 학생 데이터가 없습니다.');
      return;
    }

    const newParsedStudents: Student[] = [];

    lines.slice(1).forEach((line) => {
      const parts = line.split(',').map((p) => p.trim());
      if (parts.length >= 4) {
        const grade = parseInt(parts[0], 10);
        const classNum = parseInt(parts[1], 10);
        const number = parseInt(parts[2], 10);
        const name = parts[3];

        if (!isNaN(grade) && !isNaN(classNum) && !isNaN(number) && name) {
          const id = `${grade}${String(classNum).padStart(2, '0')}${String(number).padStart(2, '0')}`;
          newParsedStudents.push({
            id,
            name: name.trim(),
            grade,
            classNum,
            number,
            photoUrl: `/photos/${id}.jpg`,
          });
        }
      }
    });

    if (newParsedStudents.length === 0) {
      alert('올바른 CSV/엑셀 양식이 아닙니다. [학년,반,번호,성명] 순서로 작성된 파일인지 확인해 주세요.');
      return;
    }

    let updatedList = [...students];
    for (const newSt of newParsedStudents) {
      const isAbsence = newSt.name.includes('결번') || newSt.name.includes('궐번');
      await movePhotoToAbsentFolder(newSt.id, isAbsence);

      const idx = updatedList.findIndex((s) => s.id === newSt.id);
      if (idx !== -1) {
        updatedList[idx] = newSt;
      } else {
        updatedList.push(newSt);
      }
    }

    updatedList.sort((a, b) => a.id.localeCompare(b.id));

    await syncStudentsToSupabase(updatedList);
    recordStudentUpdate();
    onStudentsUpdated(updatedList);
    alert(`🎉 파일에서 총 ${newParsedStudents.length}명의 학생 명단을 성공적으로 등록했습니다!`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) processFileContent(text);
      e.target.value = '';
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text) processFileContent(text);
      };
      reader.readAsText(file, 'utf-8');
    }
  };

  const handleApplyClassPaste = async () => {
    const parseNames = (text: string) =>
      text
        .split(/\r\n|\n|\r/)
        .map((n) => n.trim().replace(/[0-9\t]/g, ''))
        .filter((n) => n.length > 0);

    let leftList = parseNames(leftNamesText);
    let rightList = parseNames(rightNamesText);

    if (leftList.length === 0 && rightList.length === 0) {
      alert('붙여넣은 명단이 없습니다.');
      return;
    }

    if (leftList.length > 15) {
      alert(`⚠️ 1~15번 영역에 ${leftList.length}명이 입력되었습니다. 상위 15명만 1~15번에 배치됩니다.`);
      leftList = leftList.slice(0, 15);
    }

    let updatedList = students.filter(
      (s) => !(s.grade === targetGrade && s.classNum === targetClass)
    );

    const newClassStudents: Student[] = [];

    for (let idx = 0; idx < leftList.length; idx++) {
      const name = leftList[idx];
      const num = idx + 1;
      const id = `${targetGrade}${String(targetClass).padStart(2, '0')}${String(num).padStart(2, '0')}`;
      const isAbsence = name.includes('결번') || name.includes('궐번');
      await movePhotoToAbsentFolder(id, isAbsence);

      newClassStudents.push({
        id,
        name: name.trim(),
        grade: targetGrade,
        classNum: targetClass,
        number: num,
        photoUrl: `/photos/${id}.jpg`,
      });
    }

    for (let idx = 0; idx < rightList.length; idx++) {
      const name = rightList[idx];
      const num = idx + 16;
      const id = `${targetGrade}${String(targetClass).padStart(2, '0')}${String(num).padStart(2, '0')}`;
      const isAbsence = name.includes('결번') || name.includes('궐번');
      await movePhotoToAbsentFolder(id, isAbsence);

      newClassStudents.push({
        id,
        name: name.trim(),
        grade: targetGrade,
        classNum: targetClass,
        number: num,
        photoUrl: `/photos/${id}.jpg`,
      });
    }

    updatedList = [...updatedList, ...newClassStudents];
    updatedList.sort((a, b) => a.id.localeCompare(b.id));

    await syncStudentsToSupabase(updatedList);
    recordStudentUpdate();
    onStudentsUpdated(updatedList);

    setLeftNamesText('');
    setRightNamesText('');

    setViewGrade(targetGrade);
    setViewClass(targetClass);

    alert(`🎉 ${targetGrade}학년 ${targetClass}반 명단(${newClassStudents.length}명)이 성공적으로 등록되었습니다!`);
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleName.trim()) {
      alert('학생 이름을 입력해 주세요.');
      return;
    }

    const id = `${singleGrade}${String(singleClass).padStart(2, '0')}${String(singleNum).padStart(2, '0')}`;

    const exists = students.some((s) => s.id === id);
    if (exists && !confirm(`${singleGrade}학년 ${singleClass}반 ${singleNum}번 자리에 이미 학생이 있습니다. 덮어쓰시겠습니까?`)) {
      return;
    }

    const isAbsence = singleName.includes('결번') || singleName.includes('궐번');
    await movePhotoToAbsentFolder(id, isAbsence);

    const newStudent: Student = {
      id,
      name: singleName.trim(),
      grade: singleGrade,
      classNum: singleClass,
      number: singleNum,
      photoUrl: `/photos/${id}.jpg`,
    };

    const updatedList = students.filter((s) => s.id !== id);
    updatedList.push(newStudent);
    updatedList.sort((a, b) => a.id.localeCompare(b.id));

    await syncStudentsToSupabase(updatedList);
    recordStudentUpdate();
    onStudentsUpdated(updatedList);

    setSingleName('');
    setViewGrade(singleGrade);
    setViewClass(singleClass);

    alert(`🎉 ${singleGrade}학년 ${singleClass}반 ${singleNum}번 ${singleName} 학생이 등록되었습니다.`);
  };

  const handleDeleteClassStudents = async () => {
    const targetStudents = students.filter(
      (s) => s.grade === deleteGrade && s.classNum === deleteClass
    );

    if (targetStudents.length === 0) {
      alert('해당 반에 등록된 학생이 없습니다.');
      return;
    }

    if (confirm(`🚨 ${deleteGrade}학년 ${deleteClass}반 학생 전체(${targetStudents.length}명)를 삭제하시겠습니까?`)) {
      for (const st of targetStudents) {
        await movePhotoToAbsentFolder(st.id, true);
      }

      const updatedList = students.filter(
        (s) => !(s.grade === deleteGrade && s.classNum === deleteClass)
      );

      await supabase
        .from('students')
        .delete()
        .eq('grade', deleteGrade)
        .eq('class_num', deleteClass);

      recordStudentUpdate();
      onStudentsUpdated(updatedList);
      alert(`${deleteGrade}학년 ${deleteClass}반 명단이 삭제되었습니다.`);
    }
  };

  // 🎯 [결번] / [복구] 버튼 클릭 시 사진 이동/복구 및 이름 갱신
  const handleToggleAbsence = async (student: Student) => {
    const isAbsence = student.name.includes('결번') || student.name.includes('궐번');
    let newName = '결번';

    if (isAbsence) {
      const inputName = prompt(`${student.grade}학년 ${student.classNum}반 ${student.number}번 복구할 학생 이름을 입력해 주세요:`);
      if (!inputName || !inputName.trim()) return;
      newName = inputName.trim();
    }

    await movePhotoToAbsentFolder(student.id, !isAbsence);

    const updatedList = students.map((s) =>
      s.id === student.id ? { ...s, name: newName } : s
    );

    await syncStudentsToSupabase(updatedList);
    recordStudentUpdate();
    onStudentsUpdated(updatedList);
  };

  const handleStartEdit = (student: Student) => {
    setEditingId(student.id);
    setEditName(student.name);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) return;

    const isAbsence = editName.includes('결번') || editName.includes('궐번');
    await movePhotoToAbsentFolder(id, isAbsence);

    const updatedList = students.map((s) =>
      s.id === id ? { ...s, name: editName.trim() } : s
    );

    await syncStudentsToSupabase(updatedList);
    recordStudentUpdate();
    onStudentsUpdated(updatedList);
    setEditingId(null);
  };

  const handleDeleteSingle = async (id: string) => {
    if (confirm('해당 학생을 삭제하시겠습니까?')) {
      await movePhotoToAbsentFolder(id, true);

      const updatedList = students.filter((s) => s.id !== id);

      await supabase.from('students').delete().eq('id', id);
      recordStudentUpdate();
      onStudentsUpdated(updatedList);
    }
  };

  const filteredStudents = students.filter((s) => {
    const isAbsence = s.name.includes('결번') || s.name.includes('궐번');
    if (!showAbsenceStudents && isAbsence) return false;

    if (searchTerm.trim()) {
      return (
        s.id.includes(searchTerm.trim()) ||
        s.name.includes(searchTerm.trim()) ||
        `${s.grade}학년 ${s.classNum}반`.includes(searchTerm.trim())
      );
    }
    return s.grade === viewGrade && s.classNum === viewClass;
  });

  return (
    <div className="max-w-7xl mx-auto space-y-2 pb-1">

      {/* 🔝 상단 3개 조작 블록 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">

        <div className="bg-white border border-slate-200 rounded-2xl px-3 py-1.5 shadow-sm space-y-1 flex flex-col justify-center">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1 whitespace-nowrap">
              📁 학생 명단 파일 업로드
            </span>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <button
                onClick={handleDownloadAllStudents}
                className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                📊 전체 받기
              </button>
              <span className="text-slate-300 text-[10px]">|</span>
              <button
                onClick={handleDownloadTemplate}
                className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
              >
                📥 양식 받기
              </button>
            </div>
          </div>

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`border border-dashed rounded-xl py-0.5 px-2 text-center flex items-center justify-between transition-all ${isDragging ? 'bg-blue-50 border-blue-500' : 'bg-slate-50 border-slate-300'
              }`}
          >
            <span className={`text-[10px] font-bold whitespace-nowrap ${isDragging ? 'text-blue-600' : 'text-slate-400'}`}>
              {isDragging ? '📂 파일 놓기!' : '명단 파일 드래그 (CSV)'}
            </span>
            <input
              type="file"
              id="student-file-upload"
              accept=".csv, .xlsx, .xls"
              onChange={handleFileUpload}
              className="hidden"
            />
            <label
              htmlFor="student-file-upload"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-2 py-0.5 rounded-md cursor-pointer shrink-0 whitespace-nowrap"
            >
              업로드
            </label>
          </div>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl px-3 py-1.5 shadow-sm flex flex-col justify-center space-y-1">
          <span className="text-xs font-bold text-emerald-900 flex items-center gap-1 whitespace-nowrap">
            ➕ 전입생 1명 즉시 추가
          </span>
          <form onSubmit={handleAddSingleStudent} className="flex items-center gap-1">
            <select
              value={singleGrade}
              onChange={(e) => {
                const g = Number(e.target.value);
                setSingleGrade(g);
                const maxClass = classCounts[g] || 10;
                if (singleClass > maxClass) setSingleClass(1);
              }}
              className="bg-white border border-emerald-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
            >
              {[1, 2, 3].map((g) => (
                <option key={g} value={g}>{g}학년</option>
              ))}
            </select>

            <select
              value={singleClass}
              onChange={(e) => setSingleClass(Number(e.target.value))}
              className="bg-white border border-emerald-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer min-w-[48px]"
            >
              {Array.from(
                { length: classCounts[singleGrade] || 10 },
                (_, i) => i + 1
              ).map((c) => (
                <option key={c} value={c}>{c}반</option>
              ))}
            </select>

            <input
              type="number"
              min="1"
              max="50"
              value={singleNum}
              onChange={(e) => setSingleNum(Number(e.target.value))}
              className="w-10 border border-emerald-300 rounded-lg py-0.5 px-1 text-center font-bold text-xs bg-white focus:outline-none"
            />
            <span className="text-xs font-bold text-slate-600 whitespace-nowrap">번</span>

            <input
              type="text"
              placeholder="이름"
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              className="w-16 border border-emerald-300 rounded-lg px-1.5 py-0.5 font-bold text-xs bg-white focus:outline-none"
            />

            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-0.5 rounded-lg text-xs shadow-sm shrink-0 cursor-pointer whitespace-nowrap transition-all"
            >
              등록
            </button>
          </form>
        </div>

        <div className="bg-rose-50/60 border border-rose-200 rounded-2xl px-3 py-1.5 shadow-sm flex flex-col justify-center space-y-1">
          <span className="text-xs font-bold text-rose-900 flex items-center gap-1 whitespace-nowrap">
            🧹 반별 / 학년별 일괄 삭제
          </span>
          <div className="flex items-center gap-2 justify-between">
            <div className="flex items-center gap-1">
              <select
                value={deleteGrade}
                onChange={(e) => setDeleteGrade(Number(e.target.value))}
                className="bg-white border border-rose-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
              >
                {[1, 2, 3].map((g) => (
                  <option key={g} value={g}>{g}학년</option>
                ))}
              </select>
              <select
                value={deleteClass}
                onChange={(e) => setDeleteClass(Number(e.target.value))}
                className="bg-white border border-rose-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer min-w-[48px]"
              >
                {Array.from(
                  { length: classCounts[deleteGrade] || 10 },
                  (_, i) => i + 1
                ).map((c) => (
                  <option key={c} value={c}>{c}반</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleDeleteClassStudents}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-0.5 rounded-lg text-xs cursor-pointer whitespace-nowrap transition-all"
            >
              🗑️ 삭제하기
            </button>
          </div>
        </div>

      </div>

      {/* 🎯 좌우 메인 영역 (h-[670px] 수평 정렬) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch h-[670px]">

        {/* 👈 좌측: [명단 붙여넣기] 카드 */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 shadow-sm flex flex-col justify-between h-full">
          <div className="space-y-2 flex-1 flex flex-col min-h-0">
            <div className="border-b border-slate-100 pb-2 flex justify-between items-center shrink-0">
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-800 flex items-center gap-1 whitespace-nowrap">
                  <span>📝</span> 명단 붙여넣기
                </h2>
                <p className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                  좌/우 어디서나 붙여넣기(Ctrl+V) 하시면 차례대로 분할되어 들어갑니다.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={targetGrade}
                  onChange={(e) => {
                    const g = Number(e.target.value);
                    setTargetGrade(g);
                    const maxClass = classCounts[g] || 10;
                    if (targetClass > maxClass) setTargetClass(1);
                  }}
                  className="bg-slate-100 border border-slate-300 rounded-lg px-2 py-1 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
                >
                  {[1, 2, 3].map((g) => (
                    <option key={g} value={g}>{g}학년</option>
                  ))}
                </select>

                <select
                  value={targetClass}
                  onChange={(e) => setTargetClass(Number(e.target.value))}
                  className="bg-slate-100 border border-slate-300 rounded-lg px-2 py-1 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer min-w-[56px]"
                >
                  {Array.from(
                    { length: classCounts[targetGrade] || 10 },
                    (_, i) => i + 1
                  ).map((c) => (
                    <option key={c} value={c}>{c}반</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
              <div className="flex flex-col space-y-1.5 min-h-0">
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-block whitespace-nowrap">
                  👉 1번 ~ 15번 영역
                </span>
                <textarea
                  placeholder={`1번부터 이름만 줄바꿈하여 붙여넣기`}
                  value={leftNamesText}
                  onChange={(e) => setLeftNamesText(e.target.value)}
                  className="w-full flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-2.5 text-xs font-mono focus:outline-none focus:bg-white focus:border-emerald-400 transition-all resize-none shadow-inner"
                />
              </div>

              <div className="flex flex-col space-y-1.5 min-h-0">
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-block whitespace-nowrap">
                  👉 16번 ~ 30번+ 영역
                </span>
                <textarea
                  placeholder={`16번부터 이름만 줄바꿈하여 붙여넣기`}
                  value={rightNamesText}
                  onChange={(e) => setRightNamesText(e.target.value)}
                  className="w-full flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-2.5 text-xs font-mono focus:outline-none focus:bg-white focus:border-emerald-400 transition-all resize-none shadow-inner"
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleApplyClassPaste}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 rounded-xl text-xs transition-all shadow-md shrink-0 mt-2 cursor-pointer whitespace-nowrap active:scale-[0.99]"
          >
            📋 {targetGrade}학년 {targetClass}반 명단 일괄 적용하기
          </button>
        </div>

        {/* 👉 우측: [학생수 통계 카드 (기준일 포함)] + [등록 명단 조회 및 수정] */}
        <div className="flex flex-col gap-2 h-full">

          {/* 🎯 1단: [학생 및 학급별 현황 통계 카드] */}
          <div className="bg-white border border-slate-200 rounded-3xl p-3 shadow-sm shrink-0 space-y-2">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1">
                  <span>👥</span> 전체 등록 학생 수
                </span>
                {lastUpdatedDate && (
                  <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md font-mono">
                    기준일: {lastUpdatedDate}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black font-mono text-slate-900">
                  {totalStudentCount}명
                </span>
                <span className="text-[9px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                  (결번 제외)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-1 text-center shadow-2xs">
                <span className="text-[10px] font-bold text-slate-500 block">1학년</span>
                <span className="text-xs font-black font-mono text-blue-600">{grade1Count}명</span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-1 text-center shadow-2xs">
                <span className="text-[10px] font-bold text-slate-500 block">2학년</span>
                <span className="text-xs font-black font-mono text-emerald-600">{grade2Count}명</span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-1 text-center shadow-2xs">
                <span className="text-[10px] font-bold text-slate-500 block">3학년</span>
                <span className="text-xs font-black font-mono text-purple-600">{grade3Count}명</span>
              </div>

              {/* 🎯 선명하게 개선된 반별 현황 카드 */}
              <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-1 text-center shadow-2xs">
                <span className="text-[10px] font-extrabold text-amber-900 block truncate">
                  {viewGrade}-{viewClass}반 현황
                </span>
                <div className="flex items-center justify-center gap-1 mt-0.5">
                  <span className="text-xs font-black font-mono text-amber-900">
                    {currentClassActiveCount}명
                  </span>
                  {currentClassAbsentCount > 0 && (
                    <span className="text-[11px] font-extrabold font-sans text-rose-700 bg-rose-100 border border-rose-300 px-1.5 py-0.2 rounded-md leading-tight">
                      결번 {currentClassAbsentCount}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 🎯 2단: [등록 명단 조회 및 수정] */}
          <div className="bg-white border border-slate-200 rounded-3xl p-3 shadow-sm flex flex-col justify-between flex-1 min-h-0">
            <div className="border-b border-slate-100 pb-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 shrink-0">
              <div>
                <h2 className="text-xs font-bold text-slate-800 flex items-center gap-1 whitespace-nowrap">
                  <span>✏️</span> 등록 명단 조회 및 수정
                </h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-[10px] text-slate-400 whitespace-nowrap">
                    {searchTerm.trim() ? (
                      <span className="text-blue-600 font-bold">🔍 전체 학생 검색 결과 중</span>
                    ) : (
                      <span>💡 선택한 학급의 학생 명단만 조회됩니다.</span>
                    )}
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowAbsenceStudents(!showAbsenceStudents)}
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md transition-all border cursor-pointer ${showAbsenceStudents
                      ? 'bg-rose-50 text-rose-600 border-rose-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                  >
                    {showAbsenceStudents ? '👁️ 결번 포함' : '🙈 결번 숨김'}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <select
                  value={viewGrade}
                  onChange={(e) => setViewGrade(Number(e.target.value))}
                  className="bg-slate-100 border border-slate-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer"
                >
                  {[1, 2, 3].map((g) => (
                    <option key={g} value={g}>{g}학년</option>
                  ))}
                </select>
                <select
                  value={viewClass}
                  onChange={(e) => setViewClass(Number(e.target.value))}
                  className="bg-slate-100 border border-slate-300 rounded-lg px-1.5 py-0.5 font-bold text-xs text-slate-800 focus:outline-none cursor-pointer min-w-[50px]"
                >
                  {Array.from(
                    { length: classCounts[viewGrade] || 10 },
                    (_, i) => i + 1
                  ).map((c) => (
                    <option key={c} value={c}>{c}반</option>
                  ))}
                </select>

                <input
                  type="text"
                  placeholder="전체 검색"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-0.5 text-xs font-bold text-slate-800 focus:outline-none w-20 shadow-sm shrink-0"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-2xl bg-slate-50/50 mt-1 p-1 min-h-0">
              {filteredStudents.length === 0 ? (
                <div className="text-center text-slate-400 py-24 text-xs">
                  {searchTerm.trim() ? '검색된 학생이 없습니다.' : `${viewGrade}학년 ${viewClass}반에 등록된 학생이 없습니다.`}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                  {filteredStudents.map((s) => (
                    <div
                      key={s.id}
                      onDoubleClick={() => handleStartEdit(s)}
                      className="py-0.5 px-1.5 bg-white border border-slate-200/80 rounded-lg flex justify-between items-center text-[11px] hover:border-emerald-400 hover:shadow-xs transition-all cursor-pointer gap-0.5 h-[31px]"
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <span className="font-bold text-slate-400 text-[10px] shrink-0 font-mono whitespace-nowrap min-w-[20px]">
                          {s.number}번
                        </span>

                        {editingId === s.id ? (
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="border border-emerald-500 rounded px-1 py-0 text-[11px] font-bold text-slate-900 w-14 focus:outline-none bg-white"
                              autoFocus
                            />
                            <button
                              onClick={() => handleSaveEdit(s.id)}
                              className="bg-emerald-600 text-white text-[9px] font-bold px-1 py-0.5 rounded whitespace-nowrap"
                            >
                              저장
                            </button>
                          </div>
                        ) : (
                          <span className={`font-bold text-[11px] truncate ${s.name.includes('결번') || s.name.includes('궐번')
                            ? 'text-rose-500 bg-rose-50 px-1 rounded'
                            : 'text-slate-900'
                            }`}>
                            {s.name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleToggleAbsence(s)}
                          className={`text-[9px] font-bold px-1 py-0.5 rounded transition-all cursor-pointer whitespace-nowrap ${s.name.includes('결번') || s.name.includes('궐번')
                            ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                            : 'bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/60'
                            }`}
                        >
                          {s.name.includes('결번') || s.name.includes('궐번') ? '복구' : '🚫 결번'}
                        </button>
                        <button
                          onClick={() => handleDeleteSingle(s.id)}
                          className="text-slate-400 hover:text-rose-600 text-[10px] p-0.5 cursor-pointer whitespace-nowrap"
                          title="삭제"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};

export default StudentManageTab;