// 구글 드라이브 파일 검색 및 생성/덮어쓰기 도우미 함수
const uploadOrUpdateFile = async (
  accessToken: string,
  metadata: { name: string; mimeType: string },
  blob: Blob
) => {
  // 1. 동일한 이름의 파일이 이미 존재하는지 검색
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${encodeURIComponent(metadata.name)}' and trashed=false`;
  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const searchData = await searchRes.json();
  const existingFile = searchData.files && searchData.files[0];

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', blob);

  if (existingFile) {
    // 2. 파일이 존재하면 기존 파일 덮어쓰기 (PATCH)
    await fetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=multipart`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    });
  } else {
    // 3. 파일이 없으면 새 파일 생성 (POST)
    await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    });
  }
};

// 유동 주소 텍스트 파일 및 QR 코드 구글 드라이브 저장 함수
export const updateAddressToGoogleDrive = async (
  accessToken: string,
  currentUrl: string,
  qrCodeDataUrl: string
) => {
  try {
    // 1. 접속 주소 텍스트 파일(.txt) 준비
    const txtMetadata = {
      name: '스마트폰_접속주소.txt',
      mimeType: 'text/plain',
    };
    const txtBlob = new Blob([`스마트폰 외부 접속 주소:\n${currentUrl}\n\n생성 시간: ${new Date().toLocaleString()}`], { type: 'text/plain' });

    // 2. QR 코드 이미지 파일(.png) 준비
    const response = await fetch(qrCodeDataUrl);
    const qrBlob = await response.blob();
    const qrMetadata = {
      name: '스마트폰_접속_QR코드.png',
      mimeType: 'image/png',
    };

    // 3. Google Drive API 업로드 실행
    await uploadOrUpdateFile(accessToken, txtMetadata, txtBlob);
    await uploadOrUpdateFile(accessToken, qrMetadata, qrBlob);

    console.log('🎉 구글 드라이브에 최신 접속 주소 및 QR 코드 갱신 완료!');
  } catch (error) {
    console.error('구글 드라이브 주소 저장 실패:', error);
  }
};