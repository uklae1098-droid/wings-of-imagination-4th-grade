// Firebase Realtime Database + Local Demo Backend for Wings of Imagination
(function (global) {
  const TEAM_META = [
    { id: 1, name: '구름 모둠', emoji: '☁️', color: '#38bdf8' },
    { id: 2, name: '무지개 모둠', emoji: '🌈', color: '#f472b6' },
    { id: 3, name: '별빛 모둠', emoji: '⭐', color: '#facc15' },
    { id: 4, name: '바람 모둠', emoji: '🌿', color: '#34d399' },
    { id: 5, name: '햇살 모둠', emoji: '☀️', color: '#fb923c' },
    { id: 6, name: '달빛 모둠', emoji: '🌙', color: '#a78bfa' }
  ];

  const BOT_NAMES = ['하늘', '서준', '지민', '도윤', '서연', '예준', '하은', '시우', '지유', '주원', '채원', '유준'];
  const PROMPT_BOT_STORIES = [
    [
      "소라가 '아픈 강아지가 빨리 낫게 해 주세요'라고 간절히 말하자 굳게 닫힌 문에서 따뜻한 빛이 나며 열렸고, 구름 요정이 마법의 약초를 선물해 주었어요.",
      "빨간 우산이 갑자기 말을 걸어 '서로 돕는 마음을 보여 주면 문이 열려!'라고 알려 주었어요. 소라는 울고 있던 아기 구름을 달래 주었고 문이 활짝 열렸습니다.",
      "소라는 무서웠지만 용기를 내어 문 앞의 무지개 종을 울렸어요. 그러자 구름 마을 친구들이 나와 소라의 소원을 함께 이루어 주며 멋진 하늘 축제를 열었답니다.",
      "닫힌 문 옆에 작은 열쇠 구멍이 보였는데, 빨간 우산 손잡이를 꽂아 돌리자 딱 맞았어요! 문 너머에는 잃어버린 소원들이 반짝이는 별빛 정원이 펼쳐져 있었어요.",
      "소라가 우산을 거꾸로 펴서 빗방울을 모으자 반짝이는 열쇠로 변했어요. 그 덕분에 문을 열고 들어가 그리웠던 할머니의 미소를 다시 만날 수 있었답니다.",
      "구름 마을의 문지기 토끼가 '가장 솔직한 마음을 말해 봐'라고 물었어요. 소라가 친구와 화해하고 싶다고 말하자 문이 열리고 무지개 다리가 집까지 이어졌어요."
    ],
    [
      "지우개가 '주인들이 우리를 자꾸 잃어버려서 슬퍼!'라고 말했어요. 민준이는 앞으로 학용품에 꼭 이름을 쓰고 소중히 챙기겠다고 약속해 모두를 웃게 만들었어요.",
      "연필 대장이 사라진 반 친구의 국어 공책을 찾아 달라고 부탁했어요. 호기심 많은 민준이가 사물함 미로를 탐험해 공책을 찾아 주자 학용품들이 환호했어요!",
      "민준이가 지우개와 연필의 고민을 듣고 '정리 정돈 대작전'을 제안했어요. 다음 날 아침 교실 책상 위가 저절로 반짝반짝 깨끗해져 있었답니다.",
      "비밀 통로 끝에서 낡은 몽당연필이 '마지막 동화를 쓰고 싶어'라고 말했어요. 민준이가 몽당연필로 멋진 이야기를 함께 써 주자 연필이 행복하게 웃었습니다."
    ],
    [
      "지아가 잃어버린 기억은 친구와 다투고 화해했던 소중한 기억이었어요. 지아는 도깨비에게 따뜻한 떡을 나누어 주며 친구와 다시 좋은 추억을 만들자고 약속했어요.",
      "사라진 기억은 어제 가족들과 먹은 생일 케이크의 맛이었어요! 지아는 '우리 가족이 언제나 건강하게 해 줘'라고 소원을 빌었고, 도깨비가 기뻐하며 기억도 돌려주었어요.",
      "지아는 사라진 기억을 되찾는 대신 '배고픈 꼬마 도깨비에게 맛있는 음식이 생기게 해 줘'라고 빌었어요. 착한 마음에 감동한 도깨비가 별빛 구슬로 기억을 돌려주었답니다.",
      "사라진 기억은 자전거를 처음 혼자 탔던 날이었어요. 지아는 도깨비와 달빛 아래에서 다시 자전거를 타며 예전보다 더 신나는 새로운 기억을 만들었어요!"
    ]
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function genCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function genId(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 10);
  }

  function getSavedConfig() {
    const fileCfg = global.WINGS_FIREBASE_CONFIG || {};
    if (fileCfg.databaseURL && fileCfg.databaseURL.trim()) {
      return { cfg: fileCfg, source: 'file' };
    }
    try {
      const raw = localStorage.getItem('wings_firebase_config_override');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.databaseURL) return { cfg: parsed, source: 'local' };
      }
    } catch (_) {}
    return { cfg: null, source: 'none' };
  }

  // Transform raw Firebase room snapshot into the normalized UI state
  function computeRoomState(roomCode, raw, myPlayerId) {
    const meta = (raw && raw.meta) || {};
    const questions = (raw && raw.questions) || deepClone(global.DEFAULT_QUESTIONS);
    const playersObj = (raw && raw.players) || {};
    const votesObj = (raw && raw.votes) || {};

    const teamCount = Math.min(6, Math.max(2, Number(meta.teamCount || 6)));
    const phase = meta.phase || 'lobby';
    const r1Idx = Number(meta.round1SetIndex || 0);
    const r2Idx = Number(meta.round2QuestionIndex || 0);
    const r3Idx = Number(meta.round3PromptIndex || 0);
    const r1Sets = questions.round1Sets || [];
    const r2Qs = questions.round2Questions || [];

    // Aggregate votes cleanly from atomic /votes/{voterId}_{targetId} records
    const voteStats = {}; // targetId -> { total, creativity, coherence }
    const voterLists = {}; // voterId -> [targetId, ...]
    Object.keys(votesObj).forEach(k => {
      const v = votesObj[k];
      if (!v || !v.voterId || !v.targetId) return;
      if (!voteStats[v.targetId]) voteStats[v.targetId] = { total: 0, creativity: 0, coherence: 0 };
      voteStats[v.targetId].total++;
      if (v.badge === 'coherence') voteStats[v.targetId].coherence++;
      else voteStats[v.targetId].creativity++;
      if (!voterLists[v.voterId]) voterLists[v.voterId] = [];
      if (!voterLists[v.voterId].includes(v.targetId)) voterLists[v.voterId].push(v.targetId);
    });

    // Normalize players with vote bonus included
    const players = Object.keys(playersObj).map(pid => {
      const p = playersObj[pid] || {};
      const vs = voteStats[pid] || { total: 0, creativity: 0, coherence: 0 };
      const voteBonus = vs.total * 40;
      const baseScore = Number(p.score || 0);
      const totalScore = baseScore + voteBonus;
      const matchedObj = p.round1Matched || {};
      const matchedArr = Array.isArray(matchedObj) ? matchedObj : Object.keys(matchedObj).filter(k => matchedObj[k]);
      const r2AnsObj = p.round2Answers || {};
      const r2CorObj = p.round2Correct || {};
      return {
        id: pid,
        name: p.name || '학생',
        teamId: Math.min(teamCount, Math.max(1, Number(p.teamId || 1))),
        isBot: Boolean(p.isBot),
        baseScore,
        score: totalScore,
        streak: Number(p.streak || 0),
        round1Matched: matchedArr,
        round2Answers: r2AnsObj,
        round2Correct: r2CorObj,
        round3Text: p.round3Text || '',
        votes: vs.total,
        creativityVotes: vs.creativity,
        coherenceVotes: vs.coherence,
        round3VotedFor: voterLists[pid] || [],
        joinedAt: Number(p.joinedAt || 0)
      };
    });

    // Teams & live progress
    const teams = [];
    for (let t = 1; t <= teamCount; t++) {
      const tm = TEAM_META[t - 1];
      const members = players.filter(p => p.teamId === t).sort((a, b) => a.joinedAt - b.joinedAt);
      const totalScore = members.reduce((s, m) => s + m.score, 0);
      const avgScore = members.length > 0 ? Math.round(totalScore / members.length) : 0;

      let completedCount = 0;
      if (phase === 'round1_play' && r1Sets[r1Idx]) {
        const needed = (r1Sets[r1Idx].pairs || []).length;
        completedCount = members.filter(m =>
          m.round1Matched.filter(k => k.startsWith(r1Idx + ':')).length >= needed
        ).length;
      } else if (phase === 'round2_play' || phase === 'round2_reveal') {
        completedCount = members.filter(m => m.round2Answers[r2Idx] !== undefined && m.round2Answers[r2Idx] !== null).length;
      } else if (phase === 'round3_write') {
        completedCount = members.filter(m => (m.round3Text || '').trim().length > 0).length;
      } else if (phase === 'round3_vote') {
        completedCount = members.filter(m => m.round3VotedFor.length >= 2).length;
      }

      teams.push({
        ...tm,
        memberCount: members.length,
        avgScore,
        totalScore,
        completedCount,
        members: members.map(m => ({ id: m.id, name: m.name, isBot: m.isBot, score: m.score, streak: m.streak }))
      });
    }

    const rankedTeams = teams
      .slice()
      .sort((a, b) => (b.avgScore - a.avgScore) || (b.totalScore - a.totalScore));
    rankedTeams.forEach((rt, idx) => { rt.rank = idx + 1; });

    // Stories
    const stories = players
      .filter(p => (p.round3Text || '').trim().length > 0)
      .sort((a, b) => (b.votes - a.votes) || (a.teamId - b.teamId))
      .map(p => {
        const tm = TEAM_META[p.teamId - 1];
        return {
          playerId: p.id,
          playerName: p.name,
          teamId: p.teamId,
          teamName: tm.name,
          teamEmoji: tm.emoji,
          teamColor: tm.color,
          text: p.round3Text,
          votes: p.votes,
          creativityVotes: p.creativityVotes,
          coherenceVotes: p.coherenceVotes
        };
      });

    // Top individual players
    const topPlayers = players
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(p => {
        const tm = TEAM_META[p.teamId - 1];
        return {
          id: p.id,
          name: p.name,
          teamId: p.teamId,
          teamName: tm.name,
          teamEmoji: tm.emoji,
          score: p.score,
          votes: p.votes
        };
      });

    // Round 2 answer distribution
    const round2Distribution = [];
    if ((phase === 'round2_play' || phase === 'round2_reveal') && r2Qs[r2Idx]) {
      const choiceCount = (r2Qs[r2Idx].choices || []).length;
      for (let c = 0; c < choiceCount; c++) {
        round2Distribution.push(players.filter(p => Number(p.round2Answers[r2Idx]) === c).length);
      }
    }

    // Current player object
    let me = null;
    if (myPlayerId) {
      const found = players.find(p => p.id === myPlayerId);
      if (found) {
        const tm = TEAM_META[found.teamId - 1];
        me = {
          id: found.id,
          name: found.name,
          teamId: found.teamId,
          teamName: tm.name,
          teamEmoji: tm.emoji,
          teamColor: tm.color,
          score: found.score,
          streak: found.streak,
          round1Matched: found.round1Matched,
          round2Answer: found.round2Answers[r2Idx] !== undefined ? Number(found.round2Answers[r2Idx]) : null,
          round2Correct: found.round2Correct[r2Idx] !== undefined ? Boolean(found.round2Correct[r2Idx]) : null,
          round3Text: found.round3Text,
          round3VotedFor: found.round3VotedFor
        };
      }
    }

    const baseUrl = location.origin + location.pathname.replace(/\/index\.html$/, '/');
    return {
      roomCode,
      primaryUrl: baseUrl,
      teamCount,
      phase,
      round1SetIndex: r1Idx,
      round1TotalSets: r1Sets.length,
      round2QuestionIndex: r2Idx,
      round2TotalQuestions: r2Qs.length,
      round3PromptIndex: r3Idx,
      phaseStartedAtMs: Number(meta.phaseStartedAtMs || 0),
      phaseDurationSec: Number(meta.phaseDurationSec || 0),
      playerCount: players.length,
      teams,
      rankedTeams,
      stories,
      topPlayers,
      round2Distribution,
      questions,
      me
    };
  }

  // ---------- Unified Backend Controller ----------
  class WingsBackend {
    constructor() {
      this.mode = 'demo'; // 'firebase' or 'demo'
      this.configSource = 'none';
      this.db = null;
      this.roomCode = '';
      this.activeRef = null;
      this.rawRoom = null;
      this.listener = null;
      this.myPlayerId = '';
      this.demoRooms = {};
    }

    init() {
      const { cfg, source } = getSavedConfig();
      this.configSource = source;
      if (cfg && global.firebase) {
        try {
          if (!global.firebase.apps.length) {
            global.firebase.initializeApp(cfg);
          }
          this.db = global.firebase.database();
          this.mode = 'firebase';
          return { mode: 'firebase', source };
        } catch (err) {
          console.error('Firebase init failed:', err);
        }
      }
      this.mode = 'demo';
      return { mode: 'demo', source: 'none' };
    }

    saveOverrideConfig(cfgObj) {
      localStorage.setItem('wings_firebase_config_override', JSON.stringify(cfgObj));
      location.reload();
    }

    clearOverrideConfig() {
      localStorage.removeItem('wings_firebase_config_override');
      location.reload();
    }

    isFirebase() {
      return this.mode === 'firebase' && Boolean(this.db);
    }

    getDefaultQuestions() {
      try {
        const saved = localStorage.getItem('wings_custom_questions');
        if (saved) return JSON.parse(saved);
      } catch (_) {}
      return deepClone(global.DEFAULT_QUESTIONS);
    }

    async createRoom(teamCount, preferredCode) {
      const code = preferredCode || genCode();
      const initialRoom = {
        meta: {
          roomCode: code,
          teamCount: teamCount || 6,
          phase: 'lobby',
          round1SetIndex: 0,
          round2QuestionIndex: 0,
          round3PromptIndex: 0,
          phaseStartedAtMs: Date.now(),
          phaseDurationSec: 0,
          createdAt: Date.now()
        },
        questions: this.getDefaultQuestions(),
        players: {},
        votes: {}
      };
      if (this.isFirebase()) {
        await this.db.ref('rooms/' + code).set(initialRoom);
      } else {
        this.demoRooms[code] = initialRoom;
      }
      return code;
    }

    async roomExists(code) {
      if (!code) return false;
      if (this.isFirebase()) {
        const snap = await this.db.ref('rooms/' + code + '/meta').once('value');
        return snap.exists();
      }
      return Boolean(this.demoRooms[code]);
    }

    subscribe(roomCode, myPlayerId, callback) {
      this.unsubscribe();
      this.roomCode = roomCode;
      this.myPlayerId = myPlayerId || '';
      this.listener = callback;

      if (this.isFirebase()) {
        this.activeRef = this.db.ref('rooms/' + roomCode);
        this.activeRef.on('value', snap => {
          const val = snap.val();
          this.rawRoom = val;
          if (!val) {
            callback(null);
            return;
          }
          callback(computeRoomState(roomCode, val, this.myPlayerId));
        }, err => {
          console.error('Firebase listen error:', err);
        });
      } else {
        if (!this.demoRooms[roomCode]) {
          this.createRoom(6, roomCode);
        }
        this.rawRoom = this.demoRooms[roomCode];
        callback(computeRoomState(roomCode, this.rawRoom, this.myPlayerId));
      }
    }

    setMyPlayerId(pid) {
      this.myPlayerId = pid || '';
      if (this.rawRoom && this.listener) {
        this.listener(computeRoomState(this.roomCode, this.rawRoom, this.myPlayerId));
      }
    }

    unsubscribe() {
      if (this.activeRef) {
        this.activeRef.off();
        this.activeRef = null;
      }
      this.listener = null;
    }

    _emitDemo() {
      if (!this.isFirebase() && this.listener && this.demoRooms[this.roomCode]) {
        this.rawRoom = this.demoRooms[this.roomCode];
        this.listener(computeRoomState(this.roomCode, this.rawRoom, this.myPlayerId));
      }
    }

    async joinRoom(code, name, teamId) {
      const trimmedCode = String(code || '').trim();
      const trimmedName = String(name || '').trim().slice(0, 12);
      if (!trimmedCode || !trimmedName) {
        throw new Error('입장 코드와 이름을 모두 입력해 주세요!');
      }

      let raw = null;
      if (this.isFirebase()) {
        const snap = await this.db.ref('rooms/' + trimmedCode).once('value');
        raw = snap.val();
      } else {
        raw = this.demoRooms[trimmedCode];
      }

      if (!raw || !raw.meta) {
        throw new Error('입장 코드를 찾을 수 없어요! 선생님 화면의 4자리 숫자를 확인해 주세요.');
      }

      const teamCount = Number(raw.meta.teamCount || 6);
      const safeTeam = Math.min(teamCount, Math.max(1, Number(teamId || 1)));
      const players = raw.players || {};

      // Rejoin if same name & team
      for (const pid of Object.keys(players)) {
        const p = players[pid];
        if (p && !p.isBot && p.name === trimmedName && Number(p.teamId) === safeTeam) {
          return { playerId: pid, roomCode: trimmedCode };
        }
      }

      const newId = genId('p');
      const playerObj = {
        name: trimmedName,
        teamId: safeTeam,
        isBot: false,
        score: 0,
        streak: 0,
        round1Matched: {},
        round2Answers: {},
        round2Correct: {},
        round3Text: '',
        joinedAt: Date.now()
      };

      if (this.isFirebase()) {
        await this.db.ref(`rooms/${trimmedCode}/players/${newId}`).set(playerObj);
      } else {
        if (!raw.players) raw.players = {};
        raw.players[newId] = playerObj;
        this._emitDemo();
      }
      return { playerId: newId, roomCode: trimmedCode };
    }

    async saveQuestions(questionsObj) {
      localStorage.setItem('wings_custom_questions', JSON.stringify(questionsObj));
      if (!this.roomCode) return;
      if (this.isFirebase()) {
        await this.db.ref(`rooms/${this.roomCode}/questions`).set(questionsObj);
      } else if (this.demoRooms[this.roomCode]) {
        this.demoRooms[this.roomCode].questions = deepClone(questionsObj);
        this._emitDemo();
      }
    }

    async teacherAction(action, extra) {
      extra = extra || {};
      const code = this.roomCode;
      if (!code || !this.rawRoom) return;
      const q = this.rawRoom.questions || deepClone(global.DEFAULT_QUESTIONS);
      const r1Sets = q.round1Sets || [];
      const r2Qs = q.round2Questions || [];
      const r3Prompts = q.round3Prompts || [];
      const meta = this.rawRoom.meta || {};

      const updateMeta = async (patch) => {
        if (this.isFirebase()) {
          await this.db.ref(`rooms/${code}/meta`).update(patch);
        } else {
          Object.assign(this.demoRooms[code].meta, patch);
          this._emitDemo();
        }
      };

      if (action === 'setTeamCount') {
        const cnt = Math.min(6, Math.max(2, Number(extra.teamCount || 6)));
        const updates = { [`meta/teamCount`]: cnt };
        const players = this.rawRoom.players || {};
        Object.keys(players).forEach(pid => {
          if (Number(players[pid].teamId) > cnt) {
            updates[`players/${pid}/teamId`] = ((Number(players[pid].teamId) - 1) % cnt) + 1;
          }
        });
        if (this.isFirebase()) {
          await this.db.ref(`rooms/${code}`).update(updates);
        } else {
          this.demoRooms[code].meta.teamCount = cnt;
          Object.keys(players).forEach(pid => {
            if (players[pid].teamId > cnt) players[pid].teamId = ((players[pid].teamId - 1) % cnt) + 1;
          });
          this._emitDemo();
        }
      } else if (action === 'kickPlayer') {
        const pid = extra.playerId;
        if (!pid) return;
        if (this.isFirebase()) {
          await this.db.ref(`rooms/${code}/players/${pid}`).remove();
        } else if (this.demoRooms[code].players) {
          delete this.demoRooms[code].players[pid];
          this._emitDemo();
        }
      } else if (action === 'addBots') {
        await this._addBots(code);
      } else if (action === 'clearBots') {
        const players = this.rawRoom.players || {};
        if (this.isFirebase()) {
          const updates = {};
          Object.keys(players).forEach(pid => { if (players[pid].isBot) updates[`players/${pid}`] = null; });
          if (Object.keys(updates).length) await this.db.ref(`rooms/${code}`).update(updates);
        } else {
          Object.keys(players).forEach(pid => { if (players[pid].isBot) delete players[pid]; });
          this._emitDemo();
        }
      } else if (action === 'resetScores') {
        const players = this.rawRoom.players || {};
        const updates = {
          'meta/phase': 'lobby',
          'meta/round1SetIndex': 0,
          'meta/round2QuestionIndex': 0,
          'meta/phaseDurationSec': 0,
          'votes': null
        };
        Object.keys(players).forEach(pid => {
          updates[`players/${pid}/score`] = 0;
          updates[`players/${pid}/streak`] = 0;
          updates[`players/${pid}/round1Matched`] = null;
          updates[`players/${pid}/round2Answers`] = null;
          updates[`players/${pid}/round2Correct`] = null;
          updates[`players/${pid}/round3Text`] = '';
        });
        if (this.isFirebase()) {
          await this.db.ref(`rooms/${code}`).update(updates);
        } else {
          this.demoRooms[code].meta.phase = 'lobby';
          this.demoRooms[code].meta.round1SetIndex = 0;
          this.demoRooms[code].meta.round2QuestionIndex = 0;
          this.demoRooms[code].votes = {};
          Object.keys(players).forEach(pid => {
            Object.assign(players[pid], { score: 0, streak: 0, round1Matched: {}, round2Answers: {}, round2Correct: {}, round3Text: '' });
          });
          this._emitDemo();
        }
      } else if (action === 'startRound1') {
        const idx = Math.max(0, Math.min(r1Sets.length - 1, Number(extra.setIndex || 0)));
        const dur = Number((r1Sets[idx] && r1Sets[idx].timeLimitSec) || 75);
        await updateMeta({ phase: 'round1_play', round1SetIndex: idx, phaseStartedAtMs: Date.now(), phaseDurationSec: dur });
      } else if (action === 'showRound1Result') {
        await this._simulateBots(code);
        await updateMeta({ phase: 'round1_result', phaseStartedAtMs: Date.now(), phaseDurationSec: 0 });
      } else if (action === 'startRound2') {
        const idx = Math.max(0, Math.min(r2Qs.length - 1, Number(extra.questionIndex || 0)));
        const dur = Number((r2Qs[idx] && r2Qs[idx].timeLimitSec) || 30);
        await updateMeta({ phase: 'round2_play', round2QuestionIndex: idx, phaseStartedAtMs: Date.now(), phaseDurationSec: dur });
      } else if (action === 'revealRound2') {
        await this._simulateBots(code);
        await updateMeta({ phase: 'round2_reveal', phaseStartedAtMs: Date.now(), phaseDurationSec: 0 });
      } else if (action === 'showRound2Result') {
        await updateMeta({ phase: 'round2_result', phaseStartedAtMs: Date.now(), phaseDurationSec: 0 });
      } else if (action === 'startRound3Write') {
        const pIdx = Math.max(0, Math.min(r3Prompts.length - 1, Number(extra.promptIndex !== undefined ? extra.promptIndex : meta.round3PromptIndex || 0)));
        await updateMeta({ phase: 'round3_write', round3PromptIndex: pIdx, phaseStartedAtMs: Date.now(), phaseDurationSec: 180 });
      } else if (action === 'startRound3Vote') {
        await this._simulateBots(code);
        await updateMeta({ phase: 'round3_vote', phaseStartedAtMs: Date.now(), phaseDurationSec: 90 });
      } else if (action === 'showFinalAwards') {
        await this._simulateBots(code);
        await updateMeta({ phase: 'final_awards', phaseStartedAtMs: Date.now(), phaseDurationSec: 0 });
      } else if (action === 'simulateBotsNow') {
        await this._simulateBots(code);
      }
    }

    async _addBots(code) {
      const teamCount = Number((this.rawRoom.meta && this.rawRoom.meta.teamCount) || 6);
      const existing = this.rawRoom.players || {};
      const perTeam = Math.max(2, Math.floor(12 / teamCount));
      const updates = {};
      let idx = 0;
      for (let t = 1; t <= teamCount; t++) {
        for (let k = 0; k < perTeam && idx < BOT_NAMES.length; k++) {
          const name = BOT_NAMES[idx++] + '(봇)';
          if (Object.values(existing).some(p => p && p.name === name)) continue;
          const id = genId('bot');
          updates[`players/${id}`] = {
            name, teamId: t, isBot: true, score: 0, streak: 0,
            round1Matched: {}, round2Answers: {}, round2Correct: {}, round3Text: '',
            joinedAt: Date.now() + idx
          };
        }
      }
      if (this.isFirebase()) {
        if (Object.keys(updates).length) await this.db.ref(`rooms/${code}`).update(updates);
      } else {
        if (!this.demoRooms[code].players) this.demoRooms[code].players = {};
        Object.keys(updates).forEach(path => {
          const pid = path.split('/')[1];
          this.demoRooms[code].players[pid] = updates[path];
        });
        this._emitDemo();
      }
    }

    async _simulateBots(code) {
      const raw = this.rawRoom;
      if (!raw || !raw.players) return;
      const meta = raw.meta || {};
      const q = raw.questions || deepClone(global.DEFAULT_QUESTIONS);
      const phase = meta.phase;
      const bots = Object.keys(raw.players).filter(pid => raw.players[pid] && raw.players[pid].isBot);
      if (!bots.length) return;

      const updates = {};
      if (phase === 'round1_play') {
        const sIdx = Number(meta.round1SetIndex || 0);
        const setObj = (q.round1Sets || [])[sIdx];
        if (!setObj) return;
        const pairs = setObj.pairs || [];
        bots.forEach(pid => {
          const p = raw.players[pid];
          const matched = p.round1Matched || {};
          let addScore = 0;
          const targetCnt = Math.max(2, pairs.length - (Math.random() < 0.35 ? 1 : 0));
          for (let i = 0; i < targetCnt && i < pairs.length; i++) {
            const key = `${sIdx}:${pairs[i].id}`;
            if (!matched[key]) {
              updates[`players/${pid}/round1Matched/${key}`] = true;
              addScore += 85 + Math.floor(Math.random() * 35);
            }
          }
          if (addScore > 0) updates[`players/${pid}/score`] = Number(p.score || 0) + addScore;
        });
      } else if (phase === 'round2_play') {
        const qIdx = Number(meta.round2QuestionIndex || 0);
        const qObj = (q.round2Questions || [])[qIdx];
        if (!qObj) return;
        const ans = Number(qObj.answerIndex || 0);
        const cLen = (qObj.choices || []).length;
        bots.forEach(pid => {
          const p = raw.players[pid];
          const r2a = p.round2Answers || {};
          if (r2a[qIdx] !== undefined) return;
          const ok = Math.random() < 0.72;
          const chosen = ok ? ans : (ans + 1) % cLen;
          updates[`players/${pid}/round2Answers/${qIdx}`] = chosen;
          updates[`players/${pid}/round2Correct/${qIdx}`] = ok;
          if (ok) {
            const st = Number(p.streak || 0) + 1;
            const pts = 110 + Math.floor(Math.random() * 40) + Math.min(st * 10, 30);
            updates[`players/${pid}/streak`] = st;
            updates[`players/${pid}/score`] = Number(p.score || 0) + pts;
          } else {
            updates[`players/${pid}/streak`] = 0;
          }
        });
      } else if (phase === 'round3_write') {
        const pIdx = Number(meta.round3PromptIndex || 0);
        const samples = PROMPT_BOT_STORIES[pIdx % PROMPT_BOT_STORIES.length];
        let s = 0;
        bots.forEach(pid => {
          const p = raw.players[pid];
          if (!(p.round3Text || '').trim()) {
            updates[`players/${pid}/round3Text`] = samples[s++ % samples.length];
            updates[`players/${pid}/score`] = Number(p.score || 0) + 120;
          }
        });
      } else if (phase === 'round3_vote') {
        const candidates = Object.keys(raw.players).filter(pid => (raw.players[pid].round3Text || '').trim().length > 0);
        const existingVotes = raw.votes || {};
        bots.forEach(pid => {
          const p = raw.players[pid];
          const myVoted = Object.values(existingVotes).filter(v => v && v.voterId === pid).map(v => v.targetId);
          while (myVoted.length < 2) {
            const others = candidates.filter(cid => Number(raw.players[cid].teamId) !== Number(p.teamId) && !myVoted.includes(cid));
            if (!others.length) break;
            const pick = others[Math.floor(Math.random() * others.length)];
            myVoted.push(pick);
            updates[`votes/${pid}_${pick}`] = {
              voterId: pid,
              targetId: pick,
              badge: Math.random() < 0.5 ? 'creativity' : 'coherence'
            };
          }
        });
      }

      if (!Object.keys(updates).length) return;
      if (this.isFirebase()) {
        await this.db.ref(`rooms/${code}`).update(updates);
      } else {
        Object.keys(updates).forEach(path => {
          const parts = path.split('/');
          let cur = this.demoRooms[code];
          for (let i = 0; i < parts.length - 1; i++) {
            if (!cur[parts[i]]) cur[parts[i]] = {};
            cur = cur[parts[i]];
          }
          cur[parts[parts.length - 1]] = updates[path];
        });
        this._emitDemo();
      }
    }

    async studentAction(playerId, action, extra) {
      extra = extra || {};
      const code = this.roomCode;
      const raw = this.rawRoom;
      if (!code || !raw || !raw.players || !raw.players[playerId]) {
        return { ok: false, error: '참가 정보를 찾을 수 없어요. 다시 입장해 주세요.' };
      }

      const meta = raw.meta || {};
      const q = raw.questions || deepClone(global.DEFAULT_QUESTIONS);
      const p = raw.players[playerId];
      const updates = {};
      const res = { ok: true };

      if (action === 'round1Match' && meta.phase === 'round1_play') {
        const sIdx = Number(meta.round1SetIndex || 0);
        const key = `${sIdx}:${extra.pairId}`;
        const matched = p.round1Matched || {};
        if (extra.correct) {
          if (!matched[key]) {
            const st = Number(p.streak || 0) + 1;
            const elapsed = Math.floor((Date.now() - Number(meta.phaseStartedAtMs || Date.now())) / 1000);
            const speedBonus = Math.max(0, 30 - Math.floor(elapsed / 3));
            const comboBonus = Math.min((st - 1) * 10, 30);
            const pts = 80 + speedBonus + comboBonus;
            updates[`players/${playerId}/round1Matched/${key}`] = true;
            updates[`players/${playerId}/streak`] = st;
            updates[`players/${playerId}/score`] = Number(p.score || 0) + pts;
            res.pointsEarned = pts;
          }
        } else {
          updates[`players/${playerId}/streak`] = 0;
          res.pointsEarned = 0;
        }
      } else if (action === 'round2Answer' && meta.phase === 'round2_play') {
        const qIdx = Number(meta.round2QuestionIndex || 0);
        const qObj = (q.round2Questions || [])[qIdx];
        const r2a = p.round2Answers || {};
        if (qObj && r2a[qIdx] === undefined) {
          const choiceIdx = Number(extra.choiceIndex);
          const correct = choiceIdx === Number(qObj.answerIndex);
          updates[`players/${playerId}/round2Answers/${qIdx}`] = choiceIdx;
          updates[`players/${playerId}/round2Correct/${qIdx}`] = correct;
          if (correct) {
            const st = Number(p.streak || 0) + 1;
            const elapsed = Math.floor((Date.now() - Number(meta.phaseStartedAtMs || Date.now())) / 1000);
            const limit = Math.max(10, Number(meta.phaseDurationSec || 30));
            const speedBonus = Math.max(0, Math.floor(50 * Math.max(0, limit - elapsed) / limit));
            const comboBonus = Math.min((st - 1) * 15, 45);
            const pts = 100 + speedBonus + comboBonus;
            updates[`players/${playerId}/streak`] = st;
            updates[`players/${playerId}/score`] = Number(p.score || 0) + pts;
            res.pointsEarned = pts;
          } else {
            updates[`players/${playerId}/streak`] = 0;
            res.pointsEarned = 0;
          }
          res.correct = correct;
        }
      } else if (action === 'round3Submit' && meta.phase === 'round3_write') {
        const text = String(extra.text || '').trim().slice(0, 300);
        if (text.length < 5) {
          return { ok: false, error: '이야기를 조금 더 길게(5글자 이상) 써 주세요!' };
        }
        const firstSubmit = !(p.round3Text || '').trim();
        updates[`players/${playerId}/round3Text`] = text;
        if (firstSubmit) {
          updates[`players/${playerId}/score`] = Number(p.score || 0) + 120;
          res.pointsEarned = 120;
        }
      } else if (action === 'round3Vote' && meta.phase === 'round3_vote') {
        const targetId = extra.targetPlayerId;
        const target = raw.players[targetId];
        if (!target) return { ok: false, error: '대상 이야기를 찾을 수 없어요.' };
        if (Number(target.teamId) === Number(p.teamId)) {
          return { ok: false, error: '우리 모둠 이야기는 응원만! 다른 모둠 이야기에 투표해 주세요.' };
        }
        const votes = raw.votes || {};
        const myVotes = Object.values(votes).filter(v => v && v.voterId === playerId);
        if (myVotes.length >= 2) return { ok: false, error: '별빛 스티커 2개를 모두 사용했어요!' };
        if (myVotes.some(v => v.targetId === targetId)) return { ok: false, error: '이미 스티커를 보낸 이야기예요!' };

        updates[`votes/${playerId}_${targetId}`] = {
          voterId: playerId,
          targetId,
          badge: extra.badge === 'coherence' ? 'coherence' : 'creativity'
        };
      }

      if (Object.keys(updates).length) {
        if (this.isFirebase()) {
          await this.db.ref(`rooms/${code}`).update(updates);
        } else {
          Object.keys(updates).forEach(path => {
            const parts = path.split('/');
            let cur = this.demoRooms[code];
            for (let i = 0; i < parts.length - 1; i++) {
              if (!cur[parts[i]]) cur[parts[i]] = {};
              cur = cur[parts[i]];
            }
            cur[parts[parts.length - 1]] = updates[path];
          });
          this._emitDemo();
        }
      }
      return res;
    }
  }

  global.WingsBackend = new WingsBackend();
  global.WINGS_TEAM_META = TEAM_META;
})(window);
