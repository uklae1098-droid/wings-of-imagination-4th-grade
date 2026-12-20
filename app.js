(function () {
  const params = new URLSearchParams(location.search);
  const backend = window.WingsBackend;
  const TEAM_META = window.WINGS_TEAM_META;

  const initInfo = backend.init();

  const appState = {
    mode: initInfo.mode, // 'firebase' | 'demo'
    configSource: initInfo.source,
    role: params.get('role') === 'teacher' ? 'teacher' : (params.get('code') ? 'student' : (localStorage.getItem('wings_role') || 'student')),
    roomCode: params.get('code') || localStorage.getItem('wings_roomCode') || '',
    playerId: localStorage.getItem('wings_playerId') || '',
    joinCode: params.get('code') || localStorage.getItem('wings_joinCode') || '',
    joinName: localStorage.getItem('wings_name') || '',
    joinTeamId: Number(localStorage.getItem('wings_teamId') || 1),
    serverState: null,
    lastPhaseKey: '',
    // Round 1 client state
    r1SelectedCause: null,
    r1SelectedEffect: null,
    r1ShakeIds: [],
    r1ShuffledEffects: {},
    // Round 3
    r3Draft: '',
    r3PromptChoice: 0,
    // Modals
    editorOpen: false,
    editorTab: 'r1',
    editorData: null,
    fbModalOpen: false,
    confettiFired: false
  };

  if (params.get('role') === 'teacher') {
    localStorage.setItem('wings_role', 'teacher');
  } else if (params.get('code')) {
    appState.role = 'student';
    localStorage.setItem('wings_role', 'student');
    localStorage.setItem('wings_joinCode', params.get('code'));
  }

  // ---------- Helpers ----------
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { root.innerHTML = ''; }, 2600);
  }

  function launchConfetti() {
    const colors = ['#38bdf8', '#f472b6', '#facc15', '#34d399', '#fb923c', '#a78bfa'];
    for (let i = 0; i < 65; i++) {
      const el = document.createElement('div');
      el.className = 'confetti-piece';
      el.style.left = Math.random() * 100 + 'vw';
      el.style.background = colors[i % colors.length];
      el.style.animationDelay = (Math.random() * 1.1) + 's';
      el.style.animationDuration = (2.4 + Math.random() * 1.4) + 's';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 4200);
    }
  }

  function getShuffledEffects(setIndex, pairs) {
    const key = setIndex + '_' + pairs.map(p => p.id).join(',');
    if (!appState.r1ShuffledEffects[key]) {
      const copy = pairs.map(p => ({ id: p.id, effect: p.effect }));
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      if (copy.length > 1 && copy.every((c, idx) => c.id === pairs[idx].id)) {
        [copy[0], copy[1]] = [copy[1], copy[0]];
      }
      appState.r1ShuffledEffects[key] = copy;
    }
    return appState.r1ShuffledEffects[key];
  }

  function remainingSec(st) {
    if (!st || !st.phaseDurationSec || !st.phaseStartedAtMs) return 0;
    const elapsed = Math.floor((Date.now() - st.phaseStartedAtMs) / 1000);
    return Math.max(0, st.phaseDurationSec - elapsed);
  }

  // Smooth countdown timer tick
  setInterval(() => {
    const st = appState.serverState;
    if (!st || !st.phaseDurationSec) return;
    const rem = remainingSec(st);
    const txt = document.getElementById('timer-text');
    const fill = document.getElementById('timer-fill');
    if (txt) txt.textContent = `${rem}초`;
    if (fill) {
      const pct = Math.max(0, Math.min(100, (rem / st.phaseDurationSec) * 100));
      fill.style.width = pct + '%';
      fill.classList.toggle('low', rem <= 10);
    }
  }, 300);

  // ---------- Room Subscription ----------
  function onRoomSnapshot(st) {
    if (!st) {
      if (appState.role === 'student' && appState.playerId) {
        appState.playerId = '';
        localStorage.removeItem('wings_playerId');
      }
      appState.serverState = null;
      render();
      return;
    }

    const prevKey = appState.lastPhaseKey;
    const nextKey = `${st.phase}|${st.round1SetIndex}|${st.round2QuestionIndex}|${st.round3PromptIndex}`;
    appState.serverState = st;

    if (appState.role === 'student' && appState.playerId && !st.me) {
      appState.playerId = '';
      localStorage.removeItem('wings_playerId');
    }

    if (prevKey && prevKey !== nextKey) {
      appState.r1SelectedCause = null;
      appState.r1SelectedEffect = null;
      if (st.phase === 'round1_play' || st.phase === 'round2_play' || st.phase === 'round3_write') {
        window.WingsAudio.roundStart();
      } else if (st.phase === 'final_awards') {
        window.WingsAudio.fanfare();
        appState.confettiFired = false;
      } else if (st.phase === 'round2_reveal' || st.phase === 'round1_result') {
        window.WingsAudio.match();
      }
    }
    appState.lastPhaseKey = nextKey;

    if (st.phase === 'lobby') {
      appState.r3Draft = '';
    } else if (st.me && st.me.round3Text && !appState.r3Draft) {
      appState.r3Draft = st.me.round3Text;
    }

    const active = document.activeElement;
    const isTyping = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT');
    if (isTyping && prevKey === nextKey) {
      updateLiveWidgetsOnly();
      return;
    }
    render();
  }

  function updateLiveWidgetsOnly() {
    const st = appState.serverState;
    if (!st) return;
    const progEl = document.getElementById('live-progress-pill');
    if (progEl) {
      const done = (st.teams || []).reduce((s, t) => s + (t.completedCount || 0), 0);
      progEl.textContent = `완료: ${done} / ${st.playerCount}명`;
    }
    const cntEl = document.getElementById('live-player-count');
    if (cntEl) cntEl.textContent = `참여자 ${st.playerCount}명`;
  }

  async function initTeacherRoom(forceNew) {
    let code = forceNew ? '' : (appState.roomCode || '');
    if (code) {
      const exists = await backend.roomExists(code);
      if (!exists) code = '';
    }
    if (!code) {
      code = await backend.createRoom(6);
    }
    appState.roomCode = code;
    localStorage.setItem('wings_roomCode', code);
    backend.subscribe(code, '', onRoomSnapshot);
  }

  async function initStudentSession() {
    if (appState.joinCode) {
      const exists = await backend.roomExists(appState.joinCode);
      if (exists) {
        backend.subscribe(appState.joinCode, appState.playerId, onRoomSnapshot);
        return;
      }
    }
    appState.serverState = null;
    render();
  }

  // ---------- Actions ----------
  async function teacherAction(action, extra) {
    window.WingsAudio.click();
    try {
      if (action === 'newRoom') {
        await initTeacherRoom(true);
        showToast('새로운 방 코드를 만들었어요!');
        return;
      }
      await backend.teacherAction(action, extra);
    } catch (e) {
      showToast(e.message || '오류가 발생했습니다.');
    }
  }

  async function studentAction(action, extra) {
    try {
      const res = await backend.studentAction(appState.playerId, action, extra);
      if (res && res.ok === false && res.error) showToast(res.error);
      return res;
    } catch (e) {
      showToast(e.message || '오류가 발생했습니다.');
      return null;
    }
  }

  async function handleJoinSubmit(e) {
    e.preventDefault();
    const code = (document.getElementById('join-code')?.value || '').trim();
    const name = (document.getElementById('join-name')?.value || '').trim();
    const teamId = appState.joinTeamId || 1;
    appState.joinCode = code;
    appState.joinName = name;

    try {
      const { playerId, roomCode } = await backend.joinRoom(code, name, teamId);
      appState.playerId = playerId;
      appState.roomCode = roomCode;
      localStorage.setItem('wings_playerId', playerId);
      localStorage.setItem('wings_joinCode', roomCode);
      localStorage.setItem('wings_name', name);
      localStorage.setItem('wings_teamId', String(teamId));
      window.WingsAudio.match();
      backend.subscribe(roomCode, playerId, onRoomSnapshot);
    } catch (err) {
      window.WingsAudio.wrong();
      showToast(err.message);
    }
  }

  // ---------- Shared UI ----------
  function renderTopBar(st) {
    const muted = window.WingsAudio.isMuted();
    const connBadge = backend.isFirebase()
      ? `<span class="pill green">🟢 실시간 멀티플레이</span>`
      : `<span class="pill" style="background:#fff7ed;color:#c2410c;border-color:#fdba74;">🧪 체험 모드 (Firebase 미연결)</span>`;

    const roleBadge = appState.role === 'teacher'
      ? `<span class="pill purple">👩‍🏫 선생님 진행 모드</span>`
      : (st && st.me
        ? `<span class="pill" style="background:${st.me.teamColor}22;color:#0f172a;border-color:${st.me.teamColor}">${st.me.teamEmoji} ${esc(st.me.teamName)} · ${esc(st.me.name)}</span>
           <span class="pill gold">⭐ ${st.me.score}점${st.me.streak >= 2 ? ` · 🔥${st.me.streak}연속` : ''}</span>`
        : `<span class="pill">📱 학생 태블릿</span>`);

    return `
      <header class="topbar">
        <div class="brand">
          <div class="brand-icon">🎈</div>
          <div>
            <h1>상상의 날개 모둠 대항전</h1>
            <div class="sub">${esc((st && st.questions && st.questions.unitTitle) || '초등 4학년 2학기 국어 6단원')}</div>
          </div>
        </div>
        <div class="topbar-right">
          ${connBadge}
          ${roleBadge}
          ${appState.role === 'teacher' && st ? `<span class="pill green" id="live-player-count">참여자 ${st.playerCount}명</span>` : ''}
          ${appState.role === 'teacher' ? `<button class="btn btn-ghost btn-sm" id="btn-open-editor">✏️ 문항 편집</button>` : ''}
          ${appState.role === 'teacher' ? `<button class="btn btn-ghost btn-sm" id="btn-open-fb">⚙️ Firebase 설정</button>` : ''}
          <button class="btn btn-ghost btn-sm" id="btn-toggle-mute">${muted ? '🔇' : '🔊'}</button>
          <button class="btn btn-ghost btn-sm" id="btn-switch-role">${appState.role === 'teacher' ? '📱 학생 화면' : '👩‍🏫 선생님 방 만들기'}</button>
        </div>
      </header>
    `;
  }

  function renderFirebaseBanner() {
    if (backend.isFirebase()) return '';
    return `
      <div class="offline-banner">
        <strong>🌐 링크만으로 여러 태블릿이 실시간 연결되려면 Firebase 설정(무료, 3분)이 필요해요!</strong><br>
        지금 상태에서도 <b>가상 학생 12명</b>으로 모든 라운드를 바로 체험해 보실 수 있고,
        실제 교실 수업 전 <b>[⚙️ Firebase 설정]</b> 또는 <code>firebase-config.js</code>에 연결 정보를 넣으면 GitHub Pages 주소만으로 전교생 멀티플레이가 가능합니다!
      </div>
    `;
  }

  function renderBalloonRace(st, showProgress) {
    const teams = st.teams || [];
    const maxScore = Math.max(300, ...teams.map(t => t.avgScore || 0));
    const rankedMap = {};
    (st.rankedTeams || []).forEach(rt => { rankedMap[rt.id] = rt.rank; });

    const lanes = teams.map(t => {
      const pct = Math.min(82, Math.max(4, Math.round(((t.avgScore || 0) / maxScore) * 78) + 4));
      const rank = rankedMap[t.id] || 1;
      const crown = rank === 1 && (t.avgScore || 0) > 0 ? '👑 1위' : `${rank}위`;
      const isMyTeam = st.me && st.me.teamId === t.id;
      return `
        <div class="race-lane" style="${isMyTeam ? 'box-shadow:inset 0 0 0 3px #fef08a;' : ''}">
          <div class="balloon-track">
            <div class="balloon-unit" style="bottom:${pct}%">
              <div class="balloon-bubble" style="--team-color:${t.color}">
                <span>${t.emoji}</span>
                <span class="rank-badge">${crown}</span>
              </div>
            </div>
          </div>
          <div class="lane-label">
            <span class="l-name">${esc(t.name)} (${t.memberCount}명)</span>
            <span class="l-score">${t.avgScore}m</span>
            ${showProgress ? `<span class="l-prog">완료 ${t.completedCount}/${t.memberCount}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');

    return `
      <section class="race-board">
        <div class="race-header">
          <h3>☁️ 실시간 모둠 열기구 하늘 레이스 (모둠 평균 점수 = 고도 m)</h3>
          ${showProgress ? `<span class="pill gold" id="live-progress-pill">완료: ${teams.reduce((s, t) => s + t.completedCount, 0)} / ${st.playerCount}명</span>` : ''}
        </div>
        <div class="race-lanes">${lanes}</div>
      </section>
    `;
  }

  function renderTimer(st) {
    if (!st.phaseDurationSec) return '';
    const rem = remainingSec(st);
    const pct = Math.max(0, Math.min(100, (rem / st.phaseDurationSec) * 100));
    return `
      <div class="timer-wrap">
        <span style="font-weight:900;color:#1e3a8a;">⏱️ 남은 시간</span>
        <div class="timer-bar"><div id="timer-fill" class="timer-fill ${rem <= 10 ? 'low' : ''}" style="width:${pct}%"></div></div>
        <div id="timer-text" class="timer-text">${rem}초</div>
      </div>
    `;
  }

  // ---------- Teacher Views ----------
  function renderTeacherView(st) {
    if (!st) {
      return `<div class="card" style="text-align:center;"><h3>🎈 방을 준비하고 있어요...</h3></div>`;
    }
    const hasBots = (st.teams || []).some(t => (t.members || []).some(m => m.isBot));
    const q = st.questions || window.DEFAULT_QUESTIONS;

    if (st.phase === 'lobby') {
      const shareBase = location.protocol === 'file:' ? 'https://내아이디.github.io/저장소/' : st.primaryUrl;
      const joinUrl = `${shareBase}?code=${st.roomCode}`;
      const qrSvg = window.WingsQR ? window.WingsQR.renderSvg(joinUrl, 210) : '';
      return `
        <div class="card">
          <div class="lobby-top">
            <div class="qr-box">
              ${qrSvg}
              <div style="font-size:13px;font-weight:800;color:#1e40af;">📷 태블릿 카메라로 스캔하면<br>입장 코드 자동 입력!</div>
            </div>
            <div>
              <h2 class="card-title">🏫 실시간 멀티플레이 대기실</h2>
              <p style="margin:0 0 10px;color:#475569;font-size:15px;">학생 태블릿으로 아래 링크에 접속하거나 QR코드를 스캔해 입장하게 해 주세요. (어떤 Wi-Fi에서도 연결!)</p>
              <div style="margin-bottom:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="url-box" style="font-size:15px;">${esc(joinUrl)}</span>
                <button class="btn btn-ghost btn-sm" id="btn-copy-link">📋 학생 입장 링크 복사</button>
              </div>
              <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:10px 0 14px;">
                <div>
                  <div style="font-size:13px;font-weight:800;color:#475569;">입장 코드 (4자리)</div>
                  <div class="big-code">${esc(st.roomCode)}</div>
                </div>
                <div>
                  <div style="font-size:13px;font-weight:800;color:#475569;margin-bottom:6px;">모둠 개수 설정</div>
                  <div style="display:flex;gap:6px;">
                    ${[2, 3, 4, 5, 6].map(n => `
                      <button class="btn btn-sm ${st.teamCount === n ? 'btn-primary' : 'btn-ghost'}" data-set-teams="${n}">${n}모둠</button>
                    `).join('')}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button class="btn btn-accent btn-lg" id="btn-start-r1" ${st.playerCount === 0 ? 'disabled' : ''}>🚀 1라운드 시작하기</button>
                <button class="btn btn-purple" id="btn-add-bots">🤖 가상 학생 12명 채우기 (혼자 테스트)</button>
                ${hasBots ? `<button class="btn btn-ghost" id="btn-clear-bots">가상 학생 지우기</button>` : ''}
                <button class="btn btn-ghost" id="btn-new-room">🔀 새 방 만들기</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title">🎈 입장한 학생 모둠 현황 (총 ${st.playerCount}명)</h3>
          <div class="roster-grid">
            ${(st.teams || []).map(t => `
              <div class="roster-card" style="--team-color:${t.color}">
                <div class="roster-head">
                  <span>${t.emoji} ${esc(t.name)}</span>
                  <span class="pill" style="padding:2px 8px;font-size:12px;">${t.memberCount}명</span>
                </div>
                <div class="member-tags">
                  ${t.members.length === 0
                    ? `<span style="font-size:12px;color:#94a3b8;">아직 입장 전</span>`
                    : t.members.map(m => `
                      <span class="member-tag">${esc(m.name)}
                        <button title="내보내기" data-kick="${esc(m.id)}">×</button>
                      </span>
                    `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (st.phase === 'round1_play') {
      const setObj = (q.round1Sets || [])[st.round1SetIndex] || {};
      const isLastSet = st.round1SetIndex + 1 >= (q.round1Sets || []).length;
      return `
        <div class="teacher-bar">
          <div>
            <strong>1라운드 · 원인·결과 스피드 매칭</strong>
            <span class="pill" style="margin-left:8px;">${st.round1SetIndex + 1} / ${q.round1Sets.length} 세트</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${hasBots ? `<button class="btn btn-purple btn-sm" id="btn-sim-bots">🤖 가상 학생 응답시키기</button>` : ''}
            ${!isLastSet
              ? `<button class="btn btn-primary" id="btn-r1-next-set">다음 세트 (2세트) ➡️</button>`
              : `<button class="btn btn-accent" id="btn-r1-result">1라운드 결과 보기 🏆</button>`}
          </div>
        </div>
        ${renderTimer(st)}
        ${renderBalloonRace(st, true)}
        <div class="card">
          <h3 class="card-title">🧩 현재 문제: ${esc(setObj.title)}</h3>
          <div class="grid-2">
            ${(setObj.pairs || []).map((p, i) => `
              <div style="background:#f8fafc;border:1.5px solid #e2e8f0;border-radius:14px;padding:12px;font-size:14px;">
                <div style="color:#1d4ed8;font-weight:800;margin-bottom:4px;">원인 ${i + 1}: ${esc(p.cause)}</div>
                <div style="color:#c2410c;font-weight:800;">➡️ 결과: ${esc(p.effect)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (st.phase === 'round1_result') {
      return `
        <div class="teacher-bar">
          <strong>🎉 1라운드 완료! 모둠 열기구 중간 순위</strong>
          <button class="btn btn-accent btn-lg" id="btn-start-r2">2라운드 · 이야기 추리 퀴즈 시작 ➡️</button>
        </div>
        ${renderBalloonRace(st, false)}
      `;
    }

    if (st.phase === 'round2_play' || st.phase === 'round2_reveal') {
      const qObj = (q.round2Questions || [])[st.round2QuestionIndex] || {};
      const isReveal = st.phase === 'round2_reveal';
      const isLastQ = st.round2QuestionIndex + 1 >= (q.round2Questions || []).length;
      const dist = st.round2Distribution || [];
      const totalAns = dist.reduce((a, b) => a + b, 0) || 1;
      return `
        <div class="teacher-bar">
          <div>
            <strong>2라운드 · 이야기 단서 추리 퀴즈</strong>
            <span class="pill" style="margin-left:8px;">문제 ${st.round2QuestionIndex + 1} / ${q.round2Questions.length}</span>
            <span class="pill gold" style="margin-left:4px;">${esc(qObj.category || '')}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${!isReveal && hasBots ? `<button class="btn btn-purple btn-sm" id="btn-sim-bots">🤖 가상 학생 응답시키기</button>` : ''}
            ${!isReveal
              ? `<button class="btn btn-accent" id="btn-r2-reveal">정답 & 해설 공개하기 ✨</button>`
              : (!isLastQ
                ? `<button class="btn btn-primary" id="btn-r2-next">다음 문제 (${st.round2QuestionIndex + 2}번) ➡️</button>`
                : `<button class="btn btn-success" id="btn-r2-result">2라운드 결과 보기 🏆</button>`)}
          </div>
        </div>
        ${!isReveal ? renderTimer(st) : ''}
        ${renderBalloonRace(st, true)}
        <div class="card">
          ${qObj.passage ? `<div class="passage-box">${esc(qObj.passage)}</div>` : ''}
          <h3 class="question-text">Q${st.round2QuestionIndex + 1}. ${esc(qObj.question)}</h3>
          <div class="choices-grid">
            ${(qObj.choices || []).map((c, idx) => {
              const cls = isReveal ? (idx === qObj.answerIndex ? 'is-correct' : 'dimmed') : '';
              const cnt = dist[idx] || 0;
              return `
                <div class="choice-btn c${idx % 4} ${cls}" style="cursor:default;">
                  <span class="choice-num">${idx + 1}</span>
                  <span style="flex:1;">${esc(c)}</span>
                  ${isReveal ? `<span class="pill" style="background:#fff;color:#0f172a;">${cnt}명 (${Math.round(cnt * 100 / totalAns)}%)</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>
          ${isReveal ? `<div class="explain-box">💡 국어 핵심 해설: ${esc(qObj.explanation)}</div>` : ''}
        </div>
      `;
    }

    if (st.phase === 'round2_result') {
      const prompts = q.round3Prompts || [];
      return `
        <div class="teacher-bar">
          <strong>🎉 2라운드 완료! 마지막 3라운드 [이어질 내용 상상 배틀]</strong>
          <button class="btn btn-accent btn-lg" id="btn-start-r3">3라운드 상상해 쓰기 시작 ✍️</button>
        </div>
        ${renderBalloonRace(st, false)}
        <div class="card">
          <h3 class="card-title">📖 3라운드 이야기 주제 선택</h3>
          <div class="grid-3">
            ${prompts.map((pr, idx) => `
              <button class="team-opt ${appState.r3PromptChoice === idx ? 'selected' : ''}" data-pick-prompt="${idx}" style="text-align:left;padding:14px;">
                <div style="font-size:16px;font-weight:900;color:#1e3a8a;margin-bottom:6px;">📘 ${esc(pr.title)}</div>
                <div style="font-size:13px;color:#475569;line-height:1.5;">${esc(pr.story.slice(0, 82))}...</div>
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (st.phase === 'round3_write') {
      const prompt = (q.round3Prompts || [])[st.round3PromptIndex] || {};
      return `
        <div class="teacher-bar">
          <div>
            <strong>3라운드 (1/2) · 이어질 내용 상상해 쓰기</strong>
            <span class="pill green" style="margin-left:8px;">제출 완료: ${(st.stories || []).length} / ${st.playerCount}명</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${hasBots ? `<button class="btn btn-purple btn-sm" id="btn-sim-bots">🤖 가상 학생 이야기 제출</button>` : ''}
            <button class="btn btn-accent" id="btn-start-r3-vote">감상 & 별빛 투표 시작 ⭐</button>
          </div>
        </div>
        ${renderTimer(st)}
        <div class="card">
          <h3 class="card-title">📖 주제: 〈${esc(prompt.title)}〉</h3>
          <div class="passage-box">${esc(prompt.story)}</div>
          <h4 style="margin:12px 0 8px;">실시간으로 도착한 우리 반 뒷이야기 (${(st.stories || []).length}편)</h4>
          <div class="stories-grid">
            ${(st.stories || []).length === 0
              ? `<p style="color:#64748b;">학생들이 태블릿에서 열심히 상상의 날개를 펼치고 있어요...</p>`
              : (st.stories || []).map(s => `
                <div class="story-card" style="--team-color:${s.teamColor}">
                  <div class="story-meta"><span>${s.teamEmoji} ${esc(s.teamName)} · ${esc(s.playerName)}</span></div>
                  <div class="story-body">${esc(s.text)}</div>
                </div>
              `).join('')}
          </div>
        </div>
      `;
    }

    if (st.phase === 'round3_vote') {
      return `
        <div class="teacher-bar">
          <div>
            <strong>3라운드 (2/2) · 친구들의 이야기 감상 & 별빛 투표 중</strong>
            <span class="pill gold" style="margin-left:8px;">다른 모둠 이야기에 스티커 2개 투표!</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${hasBots ? `<button class="btn btn-purple btn-sm" id="btn-sim-bots">🤖 가상 학생 투표 진행</button>` : ''}
            <button class="btn btn-accent btn-lg" id="btn-show-final">🏆 최종 시상식 열기!</button>
          </div>
        </div>
        ${renderTimer(st)}
        ${renderBalloonRace(st, true)}
        <div class="card">
          <h3 class="card-title">✨ 실시간 인기 뒷이야기 현황</h3>
          <div class="stories-grid">
            ${(st.stories || []).map(s => `
              <div class="story-card" style="--team-color:${s.teamColor}">
                <div class="story-meta">
                  <span>${s.teamEmoji} ${esc(s.teamName)} · ${esc(s.playerName)}</span>
                  <span class="pill gold">⭐ ${s.votes}표</span>
                </div>
                <div class="story-body">${esc(s.text)}</div>
                <div style="font-size:12px;color:#64748b;font-weight:700;">
                  ✨ 상상력 최고 ${s.creativityVotes} · 🔗 앞이야기 찰떡 ${s.coherenceVotes}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    return renderFinalAwards(st, true);
  }

  // ---------- Student Views ----------
  function renderStudentView(st) {
    if (!st || !st.me) {
      const teams = (st && st.teams) || TEAM_META;
      return `
        <div class="join-wrap">
          <div class="card">
            <div class="join-hero">
              <div class="big-emoji">🎈☁️</div>
              <h2>상상의 날개 열기구 탑승!</h2>
              <p>선생님 화면의 4자리 입장 코드와 모둠, 이름을 입력하세요.</p>
            </div>
            <form id="join-form">
              <div class="field">
                <label for="join-code">1. 입장 코드 (4자리 숫자)</label>
                <input id="join-code" class="input code-input" type="tel" maxlength="6" placeholder="0000" value="${esc(appState.joinCode)}" autocomplete="off" required />
              </div>
              <div class="field">
                <label>2. 우리 모둠 선택하기</label>
                <div class="team-picker">
                  ${teams.map(t => `
                    <button type="button" class="team-opt ${appState.joinTeamId === t.id ? 'selected' : ''}" style="--team-color:${t.color}" data-pick-team="${t.id}">
                      <span class="t-emoji">${t.emoji}</span>
                      <span class="t-name">${esc(t.name)}</span>
                      <span class="t-cnt">${t.memberCount !== undefined ? t.memberCount + '명 대기 중' : '선택'}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
              <div class="field">
                <label for="join-name">3. 내 이름(또는 닉네임)</label>
                <input id="join-name" class="input" type="text" maxlength="12" placeholder="예: 김하늘" value="${esc(appState.joinName)}" autocomplete="off" required />
              </div>
              <button type="submit" class="btn btn-accent btn-lg" style="width:100%;">🎈 모둠 열기구 탑승하기!</button>
            </form>
            <div style="text-align:center;margin-top:14px;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-go-teacher-from-join">👩‍🏫 선생님이신가요? 방 만들기 화면으로 이동</button>
            </div>
          </div>
        </div>
      `;
    }

    const q = st.questions || window.DEFAULT_QUESTIONS;
    const me = st.me;

    if (st.phase === 'lobby') {
      const myTeam = (st.teams || []).find(t => t.id === me.teamId) || {};
      return `
        <div class="card" style="text-align:center;padding:28px 20px;">
          <div style="font-size:58px;margin-bottom:8px;">${me.teamEmoji}</div>
          <h2 style="margin:0 0 6px;color:#1e3a8a;">${esc(me.teamName)}에 탑승 완료!</h2>
          <p style="margin:0 0 18px;color:#475569;font-size:16px;">선생님이 게임을 시작할 때까지 잠시 기다려 주세요.</p>
          <div class="member-tags" style="justify-content:center;margin-bottom:14px;">
            ${(myTeam.members || []).map(m => `<span class="member-tag" style="font-size:15px;padding:6px 14px;">${m.id === me.id ? '⭐ ' : ''}${esc(m.name)}</span>`).join('')}
          </div>
          <button class="btn btn-ghost btn-sm" id="btn-leave-room">다른 모둠/이름으로 다시 입장</button>
        </div>
        ${renderBalloonRace(st, false)}
      `;
    }

    if (st.phase === 'round1_play') {
      const setObj = (q.round1Sets || [])[st.round1SetIndex] || {};
      const pairs = setObj.pairs || [];
      const shuffledEffects = getShuffledEffects(st.round1SetIndex, pairs);
      const matchedSet = new Set(me.round1Matched || []);
      const doneCount = pairs.filter(p => matchedSet.has(`${st.round1SetIndex}:${p.id}`)).length;
      if (doneCount >= pairs.length) {
        return `
          <div class="card" style="text-align:center;">
            <div style="font-size:52px;">🎉</div>
            <h2 style="margin:6px 0;color:#15803d;">${esc(setObj.title)} 모두 완료!</h2>
            <p style="color:#475569;">친구들이 끝낼 때까지 모둠 열기구가 올라가는 모습을 지켜봐요!</p>
          </div>
          ${renderTimer(st)}
          ${renderBalloonRace(st, true)}
        `;
      }
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h2 class="card-title" style="margin:0;">🧩 1라운드 · ${esc(setObj.title)}</h2>
            <span class="pill green">${doneCount} / ${pairs.length} 짝꿍 완성</span>
          </div>
          ${renderTimer(st)}
          <p style="margin:0 0 12px;color:#475569;font-weight:700;">💡 왼쪽 <b>원인(까닭)</b> 하나와 오른쪽 <b>결과</b> 하나를 차례로 눌러 연결하세요!</p>
          <div class="match-grid">
            <div class="match-col cause">
              <h4>🌱 원인 (왜 일어났을까?)</h4>
              ${pairs.map(p => {
                const isMatched = matchedSet.has(`${st.round1SetIndex}:${p.id}`);
                const isSel = appState.r1SelectedCause === p.id;
                const isShake = appState.r1ShakeIds.includes('c:' + p.id);
                return `
                  <button class="match-card ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isShake ? 'shake' : ''}"
                    data-r1-cause="${esc(p.id)}" ${isMatched ? 'disabled' : ''}>
                    <span>${isMatched ? '✅' : '🔵'}</span>
                    <span>${esc(p.cause)}</span>
                  </button>
                `;
              }).join('')}
            </div>
            <div class="match-col effect">
              <h4>🌟 결과 (어떤 일이 생겼을까?)</h4>
              ${shuffledEffects.map(p => {
                const isMatched = matchedSet.has(`${st.round1SetIndex}:${p.id}`);
                const isSel = appState.r1SelectedEffect === p.id;
                const isShake = appState.r1ShakeIds.includes('e:' + p.id);
                return `
                  <button class="match-card ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isShake ? 'shake' : ''}"
                    data-r1-effect="${esc(p.id)}" ${isMatched ? 'disabled' : ''}>
                    <span>${isMatched ? '✅' : '🟠'}</span>
                    <span>${esc(p.effect)}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (st.phase === 'round1_result' || st.phase === 'round2_result') {
      const label = st.phase === 'round1_result' ? '1라운드' : '2라운드';
      return `
        <div class="card" style="text-align:center;">
          <h2 style="margin:0 0 6px;color:#1e3a8a;">🎈 ${label} 중간 결과 발표!</h2>
          <p style="margin:0;color:#475569;">우리 모둠 열기구가 얼마나 높이 올라갔는지 확인해 봐요!</p>
        </div>
        ${renderBalloonRace(st, false)}
      `;
    }

    if (st.phase === 'round2_play' || st.phase === 'round2_reveal') {
      const qObj = (q.round2Questions || [])[st.round2QuestionIndex] || {};
      const isReveal = st.phase === 'round2_reveal';
      const myAns = me.round2Answer;
      const answered = myAns !== null && myAns !== undefined;
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <span class="pill">2라운드 · 문제 ${st.round2QuestionIndex + 1} / ${q.round2Questions.length}</span>
            <span class="pill gold">${esc(qObj.category || '')}</span>
          </div>
          ${!isReveal ? renderTimer(st) : ''}
          ${qObj.passage ? `<div class="passage-box">${esc(qObj.passage)}</div>` : ''}
          <h3 class="question-text">${esc(qObj.question)}</h3>
          <div class="choices-grid">
            ${(qObj.choices || []).map((c, idx) => {
              let cls = '';
              if (isReveal) {
                if (idx === qObj.answerIndex) cls = 'is-correct';
                else if (myAns === idx) cls = 'picked dimmed';
                else cls = 'dimmed';
              } else if (answered) {
                cls = myAns === idx ? 'picked' : 'dimmed';
              }
              return `
                <button class="choice-btn c${idx % 4} ${cls}" data-r2-choice="${idx}" ${answered || isReveal ? 'disabled' : ''}>
                  <span class="choice-num">${idx + 1}</span>
                  <span>${esc(c)}</span>
                </button>
              `;
            }).join('')}
          </div>
          ${!isReveal && answered ? `
            <div style="margin-top:14px;text-align:center;font-weight:800;color:#1d4ed8;background:#eff6ff;padding:12px;border-radius:14px;">
              ✅ 답을 제출했어요! 선생님이 정답을 공개할 때까지 기다려 주세요.
            </div>
          ` : ''}
          ${isReveal ? `
            <div class="explain-box" style="${me.round2Correct ? '' : 'background:#fff1f2;border-color:#fda4af;color:#9f1239;'}">
              <div style="font-size:18px;margin-bottom:4px;">
                ${me.round2Correct ? '🎉 정답이에요! 우리 모둠 열기구가 쑥 올라갔어요!' : (answered ? '💪 아쉽지만 괜찮아요! 해설을 보고 다음 문제를 맞혀 봐요!' : '⏱️ 시간이 지났어요! 해설을 함께 확인해 봐요.')}
              </div>
              💡 ${esc(qObj.explanation)}
            </div>
          ` : ''}
        </div>
        ${isReveal ? renderBalloonRace(st, false) : ''}
      `;
    }

    if (st.phase === 'round3_write') {
      const prompt = (q.round3Prompts || [])[st.round3PromptIndex] || {};
      const submitted = Boolean(me.round3Text);
      const val = appState.r3Draft || me.round3Text || '';
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h2 class="card-title" style="margin:0;">✍️ 3라운드 · 이어질 내용 상상해 쓰기</h2>
            ${submitted ? `<span class="pill green">✅ 제출 완료 (+120점)</span>` : `<span class="pill gold">제출하면 +120점!</span>`}
          </div>
          ${renderTimer(st)}
          <h3 style="margin:0 0 8px;color:#7c3aed;">📖 〈${esc(prompt.title)}〉</h3>
          <div class="passage-box">${esc(prompt.story)}</div>
          <div class="clue-list">
            ${(prompt.clues || []).map(cl => `<span class="clue-badge">🔎 ${esc(cl)}</span>`).join('')}
          </div>
          <div style="font-size:13px;font-weight:800;color:#0369a1;margin-bottom:4px;">💡 생각이 안 날 때 눌러 보세요 (아이디어 도움말):</div>
          <div class="idea-chips">
            ${(prompt.ideaChips || []).map((ch, idx) => `<button type="button" class="idea-chip" data-idea-chip="${idx}">+ ${esc(ch)}</button>`).join('')}
          </div>
          <textarea id="r3-textarea" class="story-textarea" maxlength="300" placeholder="앞 이야기의 단서를 떠올리며 이어질 내용을 1~3문장으로 재미있게 상상해 써 보세요!">${esc(val)}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap;gap:8px;">
            <span id="r3-char-count" style="font-size:13px;color:#64748b;font-weight:700;">${val.length} / 300자</span>
            <button class="btn btn-accent btn-lg" id="btn-r3-submit">${submitted ? '✏️ 뒷이야기 수정해서 다시 보내기' : '✨ 상상의 날개 펼쳐 보내기!'}</button>
          </div>
        </div>
      `;
    }

    if (st.phase === 'round3_vote') {
      const voted = me.round3VotedFor || [];
      const leftVotes = Math.max(0, 2 - voted.length);
      const stories = st.stories || [];
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h2 class="card-title" style="margin:0;">⭐ 3라운드 · 친구들의 뒷이야기 감상 & 투표</h2>
            <span class="pill gold">남은 별빛 스티커: ${leftVotes}개</span>
          </div>
          ${renderTimer(st)}
          <p style="margin:0 0 14px;color:#475569;font-weight:700;">
            다른 모둠 친구들의 뒷이야기를 읽고 가장 멋진 이야기 <b>2편</b>에 별빛 스티커를 선물해 주세요! (스티커 1개당 +40점)
          </p>
          <div class="stories-grid">
            ${stories.map(s => {
              const isOwnTeam = s.teamId === me.teamId;
              const alreadyVoted = voted.includes(s.playerId);
              return `
                <div class="story-card" style="--team-color:${s.teamColor}">
                  <div class="story-meta">
                    <span>${s.teamEmoji} ${esc(s.teamName)} · ${esc(s.playerName)}</span>
                    <span class="pill gold">⭐ ${s.votes}</span>
                  </div>
                  <div class="story-body">${esc(s.text)}</div>
                  <div class="vote-actions">
                    ${isOwnTeam
                      ? `<span class="pill" style="font-size:12px;">우리 모둠 작품 💙</span>`
                      : alreadyVoted
                        ? `<span class="pill green" style="font-size:12px;">✅ 별빛 스티커 선물 완료!</span>`
                        : leftVotes > 0
                          ? `<button class="btn btn-purple btn-sm" data-vote-id="${esc(s.playerId)}" data-vote-badge="creativity">✨ 상상력 최고!</button>
                             <button class="btn btn-primary btn-sm" data-vote-id="${esc(s.playerId)}" data-vote-badge="coherence">🔗 앞이야기와 찰떡!</button>`
                          : `<span style="font-size:12px;color:#64748b;font-weight:700;">스티커를 모두 사용했어요</span>`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    return renderFinalAwards(st, false);
  }

  function renderFinalAwards(st, isTeacher) {
    if (!appState.confettiFired) {
      appState.confettiFired = true;
      setTimeout(launchConfetti, 120);
    }
    const ranked = st.rankedTeams || [];
    const winner = ranked[0];
    const topStories = (st.stories || []).slice(0, 3);
    const topPlayers = (st.topPlayers || []).slice(0, 3);

    return `
      <div class="card" style="text-align:center;background:linear-gradient(135deg,#fffbeb,#eff6ff);">
        <div style="font-size:62px;line-height:1;">🏆🎈</div>
        <h2 style="margin:8px 0 6px;font-size:28px;color:#1e3a8a;">
          ${winner ? `우승: ${winner.emoji} ${esc(winner.name)} (${winner.avgScore}m)!` : '상상의 날개 대항전 완료!'}
        </h2>
        <p style="margin:0 0 16px;color:#475569;font-size:16px;font-weight:700;">
          원인과 결과를 정확히 찾고 멋진 뒷이야기를 상상한 우리 반 모두 최고예요!
        </p>
        ${isTeacher ? `
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-success" id="btn-export-stories">📄 우리 반 뒷이야기 모음집 저장(HTML)</button>
            <button class="btn btn-primary" id="btn-reset-lobby">🔄 같은 반으로 다시 게임하기</button>
          </div>
        ` : ''}
      </div>
      ${renderBalloonRace(st, false)}
      <div class="grid-2">
        <div class="card">
          <h3 class="card-title">🌟 우리 반 상상력 베스트 뒷이야기 TOP 3</h3>
          ${topStories.length === 0
            ? `<p style="color:#64748b;">제출된 이야기가 없습니다.</p>`
            : topStories.map((s, i) => `
              <div style="background:#f8fafc;border-left:5px solid ${s.teamColor};border-radius:12px;padding:12px;margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;font-weight:900;font-size:14px;margin-bottom:4px;">
                  <span>${['🥇', '🥈', '🥉'][i]} ${s.teamEmoji} ${esc(s.teamName)} · ${esc(s.playerName)}</span>
                  <span style="color:#b45309;">⭐ ${s.votes}표</span>
                </div>
                <div style="font-size:14.5px;line-height:1.55;">${esc(s.text)}</div>
              </div>
            `).join('')}
        </div>
        <div class="card">
          <h3 class="card-title">🏅 오늘의 상상 탐험가 MVP</h3>
          ${topPlayers.map((p, i) => `
            <div style="display:flex;align-items:center;justify-content:space-between;background:#f8fafc;border-radius:14px;padding:12px 14px;margin-bottom:10px;">
              <div style="font-weight:900;font-size:16px;">
                ${['🥇', '🥈', '🥉'][i]} ${p.teamEmoji} ${esc(p.name)}
                <span style="font-size:13px;color:#64748b;">(${esc(p.teamName)})</span>
              </div>
              <span class="pill gold">${p.score}점</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function exportStoriesHtml(st) {
    const q = st.questions || window.DEFAULT_QUESTIONS;
    const prompt = (q.round3Prompts || [])[st.round3PromptIndex] || { title: '상상의 날개', story: '' };
    const stories = st.stories || [];
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>상상의 날개 뒷이야기 모음집</title>
<style>
  body{font-family:"Malgun Gothic",sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#1e293b;line-height:1.6;}
  h1{color:#1e3a8a;border-bottom:3px solid #93c5fd;padding-bottom:8px;}
  .prompt{background:#fffbeb;border:2px solid #fde68a;border-radius:14px;padding:14px 18px;margin-bottom:20px;}
  .item{border:1.5px solid #cbd5e1;border-left:6px solid #3b82f6;border-radius:12px;padding:14px;margin-bottom:12px;page-break-inside:avoid;}
  .meta{font-weight:800;margin-bottom:6px;display:flex;justify-content:space-between;}
</style></head><body>
<h1>🎈 국어 6단원 〈상상의 날개〉 우리 반 뒷이야기 모음집</h1>
<div class="prompt"><strong>주제: 〈${esc(prompt.title)}〉</strong><p>${esc(prompt.story)}</p></div>
${stories.map(s => `<div class="item" style="border-left-color:${s.teamColor}"><div class="meta"><span>${s.teamEmoji} ${esc(s.teamName)} · ${esc(s.playerName)}</span><span>⭐ 받은 별빛 ${s.votes}개</span></div><div>${esc(s.text)}</div></div>`).join('')}
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `상상의날개_뒷이야기모음집_${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('뒷이야기 모음집 HTML 파일을 저장했어요!');
  }

  // ---------- Modals (Question Editor & Firebase Setup) ----------
  function renderModals() {
    const root = document.getElementById('modal-root');
    if (appState.fbModalOpen) {
      renderFirebaseModal(root);
      return;
    }
    if (appState.editorOpen && appState.editorData) {
      renderEditorModal(root);
      return;
    }
    root.innerHTML = '';
  }

  function renderFirebaseModal(root) {
    const sample = `{
  "apiKey": "여기에_붙여넣기",
  "authDomain": "프로젝트ID.firebaseapp.com",
  "databaseURL": "https://프로젝트ID-default-rtdb.asia-southeast1.firebasedatabase.app",
  "projectId": "프로젝트ID",
  "storageBucket": "프로젝트ID.appspot.com",
  "messagingSenderId": "1234567890",
  "appId": "1:1234567890:web:abcdef"
}`;
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <h2 style="margin:0;color:#1e3a8a;">⚙️ Firebase 실시간 DB 연결 설정</h2>
            <button class="btn btn-ghost btn-sm" id="btn-fb-close">닫기</button>
          </div>
          <div style="background:#f0f9ff;border:1.5px solid #bae6fd;border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.6;margin-bottom:12px;">
            <b>📌 모든 학생 태블릿이 링크만으로 자동 연결되게 하려면:</b><br>
            1. GitHub 저장소의 <code>firebase-config.js</code> 파일에 아래 설정값을 붙여넣고 저장(Commit)하세요.<br>
            2. 또는 지금 내 브라우저에서만 먼저 테스트해 보려면 아래 칸에 <code>databaseURL</code>이 포함된 설정 코드를 붙여넣고 <b>[바로 연결 테스트]</b>를 누르세요!
          </div>
          <textarea id="fb-config-input" class="story-textarea" style="font-family:monospace;font-size:13px;min-height:170px;" placeholder='${esc(sample)}'></textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;flex-wrap:wrap;gap:8px;">
            ${backend.configSource === 'local' ? `<button class="btn btn-danger btn-sm" id="btn-fb-clear">임시 설정 초기화</button>` : `<span></span>`}
            <div style="display:flex;gap:8px;">
              <button class="btn btn-ghost" id="btn-fb-cancel">취소</button>
              <button class="btn btn-success" id="btn-fb-save">🔗 바로 연결 테스트</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const close = () => { appState.fbModalOpen = false; renderModals(); };
    document.getElementById('btn-fb-close')?.addEventListener('click', close);
    document.getElementById('btn-fb-cancel')?.addEventListener('click', close);
    document.getElementById('btn-fb-clear')?.addEventListener('click', () => backend.clearOverrideConfig());
    document.getElementById('btn-fb-save')?.addEventListener('click', () => {
      const raw = (document.getElementById('fb-config-input')?.value || '').trim();
      try {
        // Allow pasting full JS snippet `const firebaseConfig = { ... };` or pure JSON
        const match = raw.match(/\{[\s\S]*\}/);
        if (!match) throw new Error('중괄호 { ... } 형태의 설정을 붙여넣어 주세요.');
        const normalized = match[0]
          .replace(/([{,]\s*)(['"])?([a-zA-Z0-9_]+)\2?\s*:/g, '$1"$3":')
          .replace(/'/g, '"')
          .replace(/,\s*}/g, '}');
        const parsed = JSON.parse(normalized);
        if (!parsed.databaseURL) throw new Error('databaseURL 항목이 빠져 있습니다! Realtime Database를 먼저 만들어 주세요.');
        backend.saveOverrideConfig(parsed);
      } catch (err) {
        showToast('설정 형식 오류: ' + err.message);
      }
    });
  }

  function renderEditorModal(root) {
    const ed = appState.editorData;
    const tab = appState.editorTab;
    let bodyHtml = '';
    if (tab === 'r1') {
      bodyHtml = (ed.round1Sets || []).map((setObj, sIdx) => `
        <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:14px;padding:14px;margin-bottom:14px;">
          <label style="font-weight:800;font-size:13px;">세트 제목</label>
          <input class="input" style="padding:8px 12px;font-size:15px;margin-bottom:10px;" data-ed-r1-title="${sIdx}" value="${esc(setObj.title)}" />
          ${(setObj.pairs || []).map((p, pIdx) => `
            <div class="grid-2" style="gap:8px;margin-bottom:8px;">
              <input class="input" style="padding:8px;font-size:14px;" placeholder="원인" data-ed-r1-cause="${sIdx}:${pIdx}" value="${esc(p.cause)}" />
              <input class="input" style="padding:8px;font-size:14px;" placeholder="결과" data-ed-r1-effect="${sIdx}:${pIdx}" value="${esc(p.effect)}" />
            </div>
          `).join('')}
        </div>
      `).join('');
    } else if (tab === 'r2') {
      bodyHtml = (ed.round2Questions || []).map((qObj, qIdx) => `
        <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:14px;padding:14px;margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong>문제 ${qIdx + 1} (${esc(qObj.category || '퀴즈')})</strong>
            <button class="btn btn-danger btn-sm" data-ed-r2-del="${qIdx}">삭제</button>
          </div>
          <textarea class="story-textarea" style="min-height:66px;font-size:14px;margin-bottom:6px;" placeholder="이야기 지문" data-ed-r2-passage="${qIdx}">${esc(qObj.passage || '')}</textarea>
          <input class="input" style="padding:8px;font-size:14px;margin-bottom:8px;" placeholder="질문" data-ed-r2-q="${qIdx}" value="${esc(qObj.question || '')}" />
          ${(qObj.choices || []).map((ch, cIdx) => `
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
              <input type="radio" name="ans_${qIdx}" ${qObj.answerIndex === cIdx ? 'checked' : ''} data-ed-r2-ans="${qIdx}:${cIdx}" />
              <input class="input" style="padding:7px;font-size:14px;" data-ed-r2-choice="${qIdx}:${cIdx}" value="${esc(ch)}" />
            </div>
          `).join('')}
          <input class="input" style="padding:8px;font-size:13px;background:#f0fdf4;" placeholder="정답 해설" data-ed-r2-exp="${qIdx}" value="${esc(qObj.explanation || '')}" />
        </div>
      `).join('') + `<button class="btn btn-ghost" id="btn-ed-r2-add">+ 2라운드 퀴즈 추가</button>`;
    } else {
      bodyHtml = (ed.round3Prompts || []).map((pr, pIdx) => `
        <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:14px;padding:14px;margin-bottom:14px;">
          <label style="font-weight:800;font-size:13px;">이야기 제목 ${pIdx + 1}</label>
          <input class="input" style="padding:8px;font-size:15px;margin-bottom:8px;" data-ed-r3-title="${pIdx}" value="${esc(pr.title)}" />
          <label style="font-weight:800;font-size:13px;">앞 이야기 내용 (열린 결말)</label>
          <textarea class="story-textarea" style="min-height:90px;font-size:14px;" data-ed-r3-story="${pIdx}">${esc(pr.story)}</textarea>
        </div>
      `).join('');
    }

    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h2 style="margin:0;color:#1e3a8a;">✏️ 국어 6단원 문항 편집기</h2>
            <button class="btn btn-ghost btn-sm" id="btn-ed-close">닫기</button>
          </div>
          <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;">
            <button class="btn btn-sm ${tab === 'r1' ? 'btn-primary' : 'btn-ghost'}" data-ed-tab="r1">1라운드 원인·결과</button>
            <button class="btn btn-sm ${tab === 'r2' ? 'btn-primary' : 'btn-ghost'}" data-ed-tab="r2">2라운드 추리 퀴즈</button>
            <button class="btn btn-sm ${tab === 'r3' ? 'btn-primary' : 'btn-ghost'}" data-ed-tab="r3">3라운드 뒷이야기 주제</button>
          </div>
          <div>${bodyHtml}</div>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
            <button class="btn btn-ghost" id="btn-ed-cancel">취소</button>
            <button class="btn btn-success" id="btn-ed-save">💾 저장하고 모든 태블릿에 반영</button>
          </div>
        </div>
      </div>
    `;
    bindEditorEvents();
  }

  function syncEditorInputs() {
    const ed = appState.editorData;
    if (!ed) return;
    document.querySelectorAll('[data-ed-r1-title]').forEach(el => { ed.round1Sets[Number(el.dataset.edR1Title)].title = el.value; });
    document.querySelectorAll('[data-ed-r1-cause]').forEach(el => {
      const [s, p] = el.dataset.edR1Cause.split(':').map(Number);
      ed.round1Sets[s].pairs[p].cause = el.value;
    });
    document.querySelectorAll('[data-ed-r1-effect]').forEach(el => {
      const [s, p] = el.dataset.edR1Effect.split(':').map(Number);
      ed.round1Sets[s].pairs[p].effect = el.value;
    });
    document.querySelectorAll('[data-ed-r2-passage]').forEach(el => { ed.round2Questions[Number(el.dataset.edR2Passage)].passage = el.value; });
    document.querySelectorAll('[data-ed-r2-q]').forEach(el => { ed.round2Questions[Number(el.dataset.edR2Q)].question = el.value; });
    document.querySelectorAll('[data-ed-r2-exp]').forEach(el => { ed.round2Questions[Number(el.dataset.edR2Exp)].explanation = el.value; });
    document.querySelectorAll('[data-ed-r2-choice]').forEach(el => {
      const [q, c] = el.dataset.edR2Choice.split(':').map(Number);
      ed.round2Questions[q].choices[c] = el.value;
    });
    document.querySelectorAll('[data-ed-r2-ans]').forEach(el => {
      if (el.checked) {
        const [q, c] = el.dataset.edR2Ans.split(':').map(Number);
        ed.round2Questions[q].answerIndex = c;
      }
    });
    document.querySelectorAll('[data-ed-r3-title]').forEach(el => { ed.round3Prompts[Number(el.dataset.edR3Title)].title = el.value; });
    document.querySelectorAll('[data-ed-r3-story]').forEach(el => { ed.round3Prompts[Number(el.dataset.edR3Story)].story = el.value; });
  }

  function bindEditorEvents() {
    const close = () => { appState.editorOpen = false; renderModals(); };
    document.getElementById('btn-ed-close')?.addEventListener('click', close);
    document.getElementById('btn-ed-cancel')?.addEventListener('click', close);
    document.querySelectorAll('[data-ed-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncEditorInputs();
        appState.editorTab = btn.dataset.edTab;
        renderModals();
      });
    });
    document.querySelectorAll('[data-ed-r2-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncEditorInputs();
        appState.editorData.round2Questions.splice(Number(btn.dataset.edR2Del), 1);
        renderModals();
      });
    });
    document.getElementById('btn-ed-r2-add')?.addEventListener('click', () => {
      syncEditorInputs();
      appState.editorData.round2Questions.push({
        id: 'q_' + Date.now(), category: '새 퀴즈', type: 'mcq', timeLimitSec: 30,
        passage: '', question: '새 질문을 입력하세요.',
        choices: ['보기 1', '보기 2', '보기 3', '보기 4'], answerIndex: 0, explanation: '정답 해설을 입력하세요.'
      });
      renderModals();
    });
    document.getElementById('btn-ed-save')?.addEventListener('click', async () => {
      syncEditorInputs();
      await backend.saveQuestions(appState.editorData);
      appState.editorOpen = false;
      renderModals();
      showToast('문항이 저장되어 모든 태블릿에 즉시 반영되었어요!');
    });
  }

  // ---------- Render & Bind ----------
  function render() {
    const root = document.getElementById('app');
    const st = appState.serverState;

    root.innerHTML = `
      ${renderTopBar(st)}
      ${renderFirebaseBanner()}
      ${appState.role === 'teacher' ? renderTeacherView(st) : renderStudentView(st)}
    `;
    bindEvents(st);
    renderModals();
  }

  async function tryRound1PairCheck() {
    if (!appState.r1SelectedCause || !appState.r1SelectedEffect) return;
    const cId = appState.r1SelectedCause;
    const eId = appState.r1SelectedEffect;
    const isMatch = cId === eId;

    if (isMatch) {
      window.WingsAudio.match();
      appState.r1SelectedCause = null;
      appState.r1SelectedEffect = null;
      const res = await studentAction('round1Match', { pairId: cId, correct: true });
      if (res && res.pointsEarned) showToast(`✨ 짝꿍 성공! +${res.pointsEarned}점!`);
    } else {
      window.WingsAudio.wrong();
      appState.r1ShakeIds = ['c:' + cId, 'e:' + eId];
      appState.r1SelectedCause = null;
      appState.r1SelectedEffect = null;
      render();
      studentAction('round1Match', { pairId: cId, correct: false });
      setTimeout(() => { appState.r1ShakeIds = []; render(); }, 420);
    }
  }

  function switchRole(newRole) {
    appState.role = newRole;
    localStorage.setItem('wings_role', newRole);
    backend.unsubscribe();
    if (newRole === 'teacher') initTeacherRoom(false);
    else initStudentSession();
  }

  function bindEvents(st) {
    document.getElementById('btn-toggle-mute')?.addEventListener('click', () => {
      window.WingsAudio.toggleMute();
      render();
    });
    document.getElementById('btn-switch-role')?.addEventListener('click', () => {
      switchRole(appState.role === 'teacher' ? 'student' : 'teacher');
    });
    document.getElementById('btn-go-teacher-from-join')?.addEventListener('click', () => switchRole('teacher'));
    document.getElementById('btn-open-fb')?.addEventListener('click', () => {
      appState.fbModalOpen = true;
      renderModals();
    });
    document.getElementById('btn-open-editor')?.addEventListener('click', () => {
      appState.editorData = JSON.parse(JSON.stringify((st && st.questions) || window.DEFAULT_QUESTIONS));
      appState.editorOpen = true;
      renderModals();
    });

    // Teacher
    document.getElementById('btn-copy-link')?.addEventListener('click', () => {
      const shareBase = location.protocol === 'file:' ? 'https://내아이디.github.io/저장소/' : st.primaryUrl;
      const link = `${shareBase}?code=${st.roomCode}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(link).then(() => showToast('학생 입장 링크를 복사했어요!'));
      } else {
        showToast(link);
      }
    });
    document.querySelectorAll('[data-set-teams]').forEach(btn => {
      btn.addEventListener('click', () => teacherAction('setTeamCount', { teamCount: Number(btn.dataset.setTeams) }));
    });
    document.querySelectorAll('[data-kick]').forEach(btn => {
      btn.addEventListener('click', () => teacherAction('kickPlayer', { playerId: btn.dataset.kick }));
    });
    document.getElementById('btn-add-bots')?.addEventListener('click', () => teacherAction('addBots'));
    document.getElementById('btn-clear-bots')?.addEventListener('click', () => teacherAction('clearBots'));
    document.getElementById('btn-new-room')?.addEventListener('click', () => teacherAction('newRoom'));
    document.getElementById('btn-start-r1')?.addEventListener('click', () => teacherAction('startRound1', { setIndex: 0 }));
    document.getElementById('btn-r1-next-set')?.addEventListener('click', () => teacherAction('startRound1', { setIndex: st.round1SetIndex + 1 }));
    document.getElementById('btn-r1-result')?.addEventListener('click', () => teacherAction('showRound1Result'));
    document.getElementById('btn-start-r2')?.addEventListener('click', () => teacherAction('startRound2', { questionIndex: 0 }));
    document.getElementById('btn-r2-reveal')?.addEventListener('click', () => teacherAction('revealRound2'));
    document.getElementById('btn-r2-next')?.addEventListener('click', () => teacherAction('startRound2', { questionIndex: st.round2QuestionIndex + 1 }));
    document.getElementById('btn-r2-result')?.addEventListener('click', () => teacherAction('showRound2Result'));
    document.querySelectorAll('[data-pick-prompt]').forEach(btn => {
      btn.addEventListener('click', () => { appState.r3PromptChoice = Number(btn.dataset.pickPrompt); render(); });
    });
    document.getElementById('btn-start-r3')?.addEventListener('click', () => teacherAction('startRound3Write', { promptIndex: appState.r3PromptChoice }));
    document.getElementById('btn-start-r3-vote')?.addEventListener('click', () => teacherAction('startRound3Vote'));
    document.getElementById('btn-show-final')?.addEventListener('click', () => teacherAction('showFinalAwards'));
    document.getElementById('btn-sim-bots')?.addEventListener('click', () => teacherAction('simulateBotsNow'));
    document.getElementById('btn-reset-lobby')?.addEventListener('click', () => teacherAction('resetScores'));
    document.getElementById('btn-export-stories')?.addEventListener('click', () => exportStoriesHtml(st));

    // Student Join
    document.getElementById('join-form')?.addEventListener('submit', handleJoinSubmit);
    document.querySelectorAll('[data-pick-team]').forEach(btn => {
      btn.addEventListener('click', () => {
        window.WingsAudio.click();
        appState.joinTeamId = Number(btn.dataset.pickTeam);
        appState.joinCode = document.getElementById('join-code')?.value || appState.joinCode;
        appState.joinName = document.getElementById('join-name')?.value || appState.joinName;
        render();
      });
    });
    document.getElementById('btn-leave-room')?.addEventListener('click', () => {
      appState.playerId = '';
      localStorage.removeItem('wings_playerId');
      backend.setMyPlayerId('');
      render();
    });

    // Student Round 1
    document.querySelectorAll('[data-r1-cause]').forEach(btn => {
      btn.addEventListener('click', () => {
        window.WingsAudio.click();
        appState.r1SelectedCause = btn.dataset.r1Cause;
        if (appState.r1SelectedEffect) tryRound1PairCheck();
        else render();
      });
    });
    document.querySelectorAll('[data-r1-effect]').forEach(btn => {
      btn.addEventListener('click', () => {
        window.WingsAudio.click();
        appState.r1SelectedEffect = btn.dataset.r1Effect;
        if (appState.r1SelectedCause) tryRound1PairCheck();
        else render();
      });
    });

    // Student Round 2
    document.querySelectorAll('[data-r2-choice]').forEach(btn => {
      btn.addEventListener('click', async () => {
        window.WingsAudio.click();
        await studentAction('round2Answer', { choiceIndex: Number(btn.dataset.r2Choice) });
      });
    });

    // Student Round 3 Write
    const ta = document.getElementById('r3-textarea');
    if (ta) {
      ta.addEventListener('input', () => {
        appState.r3Draft = ta.value;
        const cc = document.getElementById('r3-char-count');
        if (cc) cc.textContent = `${ta.value.length} / 300자`;
      });
    }
    document.querySelectorAll('[data-idea-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = ((st.questions || window.DEFAULT_QUESTIONS).round3Prompts || [])[st.round3PromptIndex] || {};
        const chipText = (prompt.ideaChips || [])[Number(btn.dataset.ideaChip)] || '';
        const box = document.getElementById('r3-textarea');
        if (!box) return;
        const cur = box.value.trim();
        box.value = cur ? `${cur} ${chipText}` : chipText;
        appState.r3Draft = box.value;
        const cc = document.getElementById('r3-char-count');
        if (cc) cc.textContent = `${box.value.length} / 300자`;
        box.focus();
      });
    });
    document.getElementById('btn-r3-submit')?.addEventListener('click', async () => {
      const text = (document.getElementById('r3-textarea')?.value || '').trim();
      appState.r3Draft = text;
      const res = await studentAction('round3Submit', { text });
      if (res && res.ok !== false) {
        window.WingsAudio.match();
        showToast('✨ 멋진 뒷이야기를 날려 보냈어요!');
      }
    });

    // Student Round 3 Vote
    document.querySelectorAll('[data-vote-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const res = await studentAction('round3Vote', {
          targetPlayerId: btn.dataset.voteId,
          badge: btn.dataset.voteBadge
        });
        if (res && res.ok !== false) {
          window.WingsAudio.vote();
          showToast('⭐ 별빛 스티커를 선물했어요!');
        }
      });
    });
  }

  // ---------- Boot ----------
  if (appState.role === 'teacher') {
    initTeacherRoom(false);
  } else {
    initStudentSession();
  }
})();
