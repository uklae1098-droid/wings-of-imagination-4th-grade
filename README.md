# 🎈 상상의 날개 · 초등 4학년 2학기 국어 6단원 실시간 모둠 대항전

전자칠판 없이도 **1인 1태블릿**으로 실시간 모둠 대항전을 진행할 수 있는 웹앱입니다.  
**GitHub Pages + Firebase Realtime Database(무료)** 조합으로, 별도 서버 실행 없이 **웹 링크와 QR코드만으로** 교실 어디서나 바로 수업할 수 있습니다.

---

## 🎮 게임 구성 (3라운드)
1. **1라운드 · 원인·결과 스피드 매칭** (2세트, 총 8쌍)
2. **2라운드 · 이야기 단서 추리 퀴즈** (6문항, 객관식 + OX + 국어 핵심 해설)
3. **3라운드 · 이어질 내용 상상 배틀 & 별빛 투표** (이야기 주제 3종 + 친구 글 감상 투표 + 뒷이야기 모음집 HTML 저장)

- 모둠 인원이 달라도 공정하도록 **모둠 평균 점수(고도 m)**로 실시간 열기구가 상승합니다.
- 교사 화면에서 **문항 편집** 및 **가상 학생 12명(혼자 테스트)** 기능을 지원합니다.

---

## 🚀 5분 완성 배포 가이드 (Firebase + GitHub Pages)

### 1단계. Firebase 무료 실시간 DB 만들기 (약 3분)
1. [Firebase 콘솔](https://console.firebase.google.com)에 구글 계정으로 로그인 → **프로젝트 만들기** (이름 예: `wings-game`, Google 애널리틱스는 꺼도 됩니다).
2. 왼쪽 메뉴 **빌드 → Realtime Database → 데이터베이스 만들기** 클릭
   - 위치: **싱가포르(`asia-southeast1`)** 선택
   - 보안 규칙: **테스트 모드에서 시작** 선택 → **사용 설정**
3. 왼쪽 위 톱니바퀴(⚙️) → **프로젝트 설정** → 아래쪽 **내 앱**에서 **`</>` (웹)** 아이콘 클릭 → 앱 닉네임 입력 후 등록.
4. 화면에 나오는 `firebaseConfig` 안의 값(`apiKey`, `databaseURL`, `projectId` 등)을 복사합니다.

*(선택 — 학기 내내 만료 없이 쓰려면)*  
Realtime Database → **규칙(Rules)** 탭에서 아래 규칙을 붙여넣고 **게시**를 누르세요.
```json
{
  "rules": {
    "rooms": {
      "$roomCode": {
        ".read": true,
        ".write": true
      }
    }
  }
}
```

### 2단계. `firebase-config.js`에 설정값 붙여넣기
이 폴더의 `firebase-config.js` 파일을 열고 복사한 값을 붙여넣어 저장합니다.
```js
window.WINGS_FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "...",
  databaseURL: "https://프로젝트ID-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
```

### 3단계. GitHub에 올리고 GitHub Pages 켜기 (약 2분)
1. [GitHub](https://github.com)에서 새 Public 저장소(예: `wings-of-imagination-4th-grade`)를 만들고 이 폴더의 파일들을 업로드합니다.
2. 저장소 상단 **`Settings` → 왼쪽 `Pages`** 클릭
3. **Build and deployment → Branch**를 **`main`** / **`/(root)`**로 선택하고 **`Save`** 클릭
4. 1~2분 뒤 상단에 표시되는 주소(`https://내아이디.github.io/저장소이름/`)로 접속!

---

## 🏫 수업 진행 방법
- **선생님**: `https://내아이디.github.io/저장소이름/?role=teacher` 로 접속 (또는 첫 화면의 **`👩‍🏫 선생님 방 만들기`** 클릭)
- **학생**: 선생님 화면의 **QR코드 스캔** 또는 주소 접속 후 **4자리 입장 코드 + 모둠 선택 + 이름 입력**
