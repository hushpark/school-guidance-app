// 🔐 교사 로그인 세션 토큰 관리 (DB 함수 teacher_login이 발급한 토큰)
// - 비밀번호는 브라우저에 저장하지 않고, 로그인 후 받은 토큰만 저장합니다.
// - 관리자 작업(교사 추가·수정·삭제·초기화)과 비밀번호 변경에 이 토큰을 사용합니다.

const SESSION_KEY = 'SCHOOL_GUIDANCE_TEACHER_SESSION_V1';
const TEACHERS_CACHE_KEY = 'SCHOOL_GUIDANCE_TEACHERS_DATA_V1';

interface StoredSession {
    teacherId: string;
    token: string;
}

export const saveTeacherSession = (teacherId: string, token: string) => {
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ teacherId, token } as StoredSession));
    } catch {
        // 저장소 사용 불가 환경은 무시
    }
};

// teacherId를 주면 그 교사의 토큰일 때만 돌려줌 (다른 계정 토큰 오용 방지)
export const getTeacherSessionToken = (teacherId?: string): string | null => {
    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw) as StoredSession;
        if (!s?.token) return null;
        if (teacherId && s.teacherId.toLowerCase() !== teacherId.toLowerCase()) return null;
        return s.token;
    } catch {
        return null;
    }
};

export const clearTeacherSession = () => {
    try {
        localStorage.removeItem(SESSION_KEY);
    } catch {
        // 무시
    }
};

// 예전 버전이 브라우저에 저장해 둔 교사 비밀번호(평문) 캐시를 지움
export const scrubCachedTeacherPasswords = () => {
    try {
        const raw = localStorage.getItem(TEACHERS_CACHE_KEY);
        if (!raw || !raw.includes('"password"')) return;
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return;
        const cleaned = list.map((t: Record<string, unknown>) => {
            const { password: _removed, ...rest } = t;
            return rest;
        });
        localStorage.setItem(TEACHERS_CACHE_KEY, JSON.stringify(cleaned));
    } catch {
        // 무시
    }
};

// DB 함수가 돌려주는 결과 코드를 한국어 안내로 변환
export const describeAuthResult = (code: string | null | undefined): string => {
    switch (code) {
        case 'OK':
            return '처리되었습니다.';
        case 'SESSION_EXPIRED':
            return '로그인 정보가 만료되었습니다. 로그아웃한 뒤 다시 로그인해 주세요.';
        case 'FORBIDDEN':
            return '관리자 계정만 할 수 있는 작업입니다.';
        case 'WRONG_PASSWORD':
            return '현재 비밀번호가 일치하지 않습니다.';
        case 'TOO_SHORT':
            return '비밀번호는 최소 4자리 이상이어야 합니다.';
        case 'SELF':
            return '현재 로그인한 관리자 본인 계정은 삭제할 수 없습니다.';
        default:
            return '서버와 통신하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    }
};