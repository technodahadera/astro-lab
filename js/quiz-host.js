(function () {
  const Q = window.QUIZ;
  const Net = window.QuizNet;
  const root = document.getElementById("quiz-host");
  const STORE = "astro-quiz-host-v1";
  const SHAPES = Q.shapes;

  const state = {
    pin: "",
    phase: "boot",
    qIndex: 0,
    endsAt: 0,
    startedAt: 0,
    players: {},
    answers: {},
    muted: false,
    error: "",
    broker: "",
    brokerId: ""
  };

  let client = null;
  let clients = [];
  let tickTimer = null;
  let audioCtx = null;
  let musicTimer = null;

  function uid() {
    return "h-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function makePin() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function joinUrl() {
    const base = location.href.replace(/quiz-host\.html.*$/, "");
    return base + "quiz.html?pin=" + encodeURIComponent(state.pin);
  }

  function playerList() {
    return Object.keys(state.players).map((id) => state.players[id]);
  }

  function connectedPlayers() {
    const now = Date.now();
    return playerList().filter((p) => now - (p.lastSeen || 0) < 30000);
  }

  function ranked() {
    return playerList()
      .slice()
      .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
      .map((p, i) => Object.assign({}, p, { rank: i + 1 }));
  }

  function currentQuestion() {
    return Q.questions[state.qIndex];
  }

  function answeredCount() {
    return Object.keys(state.answers).length;
  }

  function counts() {
    const out = [0, 0, 0, 0];
    Object.keys(state.answers).forEach((id) => {
      const choice = state.answers[id].choice;
      if (choice >= 0 && choice < 4) out[choice] += 1;
    });
    return out;
  }

  function publicState() {
    const q = currentQuestion();
    const payload = {
      v: 1,
      pin: state.pin,
      phase: state.phase,
      qIndex: state.qIndex,
      total: Q.questions.length,
      now: Date.now(),
      endsAt: state.endsAt,
      startedAt: state.startedAt,
      playerCount: playerList().length,
      answeredCount: answeredCount(),
      question: q ? {
        text: q.text,
        answers: q.answers.slice(),
        activityTitle: q.activityTitle
      } : null
    };
    if (state.phase === "results" || state.phase === "leaderboard" || state.phase === "podium") {
      payload.correct = q ? q.correct : null;
      payload.counts = counts();
      payload.leaderboard = ranked().slice(0, 5).map((p) => ({
        nickname: p.nickname,
        score: p.score,
        rank: p.rank
      }));
    }
    if (state.phase === "podium") {
      payload.podium = ranked().slice(0, 3).map((p) => ({
        nickname: p.nickname,
        score: p.score,
        rank: p.rank
      }));
    }
    return payload;
  }

  function save() {
    sessionStorage.setItem(STORE, JSON.stringify({
      pin: state.pin,
      brokerId: state.brokerId,
      phase: state.phase,
      qIndex: state.qIndex,
      endsAt: state.endsAt,
      startedAt: state.startedAt,
      players: state.players,
      answers: state.answers,
      muted: state.muted
    }));
  }

  function load() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE) || "null");
    } catch (e) {
      return null;
    }
  }

  function eachClient(fn) {
    const list = clients.length ? clients : (client ? [client] : []);
    list.forEach(fn);
  }

  function publishState() {
    eachClient((c) => Net.publish(c, state.pin, "state", publicState(), true));
    save();
  }

  function sendPlayer(id, data) {
    eachClient((c) => Net.publish(c, state.pin, "player/" + id, data, false));
  }

  function rankOf(id) {
    const row = ranked().find((p) => p.id === id);
    return row ? row.rank : playerList().length;
  }

  function personalSnapshot(id) {
    const p = state.players[id];
    if (!p) return null;
    const ans = state.answers[id];
    const q = currentQuestion();
    return {
      type: "sync",
      phase: state.phase,
      qIndex: state.qIndex,
      nickname: p.nickname,
      score: p.score,
      rank: rankOf(id),
      answered: !!ans,
      lastCorrect: ans ? ans.correct : null,
      lastPoints: ans ? ans.points : 0,
      correct: (state.phase === "results" || state.phase === "leaderboard" || state.phase === "podium") && q ? q.correct : null,
      totalPlayers: playerList().length
    };
  }

  function beep(freq, dur, type, gain) {
    if (state.muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      g.gain.value = gain || 0.05;
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start();
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }

  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {}
  }

  function startMusic() {
    stopMusic();
    if (state.muted) return;
    musicTimer = setInterval(() => {
      if (state.phase === "question") beep(420, 0.12, "triangle", 0.03);
      else if (state.phase === "lobby") beep(330, 0.16, "sine", 0.025);
    }, 900);
  }

  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  function drawQr(el, text) {
    if (!el) return;
    if (typeof qrcode !== "function") {
      el.textContent = text;
      return;
    }
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createImgTag(8, 10);
    const img = el.querySelector("img");
    if (img) {
      img.alt = "קוד QR להצטרפות לחידון";
      img.style.width = "min(280px, 70vw)";
      img.style.height = "auto";
    }
  }

  function remainingMs() {
    return Math.max(0, state.endsAt - Date.now());
  }

  function scoreAnswer(player, choice, receivedAt) {
    const q = currentQuestion();
    const elapsed = Math.max(0, receivedAt - state.startedAt);
    const ratio = Math.min(1, elapsed / Q.questionMs);
    const correct = choice === q.correct;
    const points = correct ? Math.round((1 - ratio / 2) * Q.maxPoints) : 0;
    player.score += points;
    player.lastSeen = receivedAt;
    state.answers[player.id] = {
      choice: choice,
      correct: correct,
      points: points,
      at: receivedAt
    };
    sendPlayer(player.id, {
      type: "result",
      qIndex: state.qIndex,
      correct: correct,
      points: points,
      score: player.score,
      rank: rankOf(player.id),
      totalPlayers: playerList().length
    });
  }

  function startQuestion() {
    state.phase = "question";
    state.answers = {};
    state.startedAt = Date.now();
    state.endsAt = state.startedAt + Q.questionMs;
    publishState();
    beep(660, 0.18, "square", 0.04);
    render();
  }

  function showResults() {
    if (state.phase !== "question") return;
    state.phase = "results";
    publishState();
    playerList().forEach((p) => sendPlayer(p.id, personalSnapshot(p.id)));
    beep(520, 0.22, "triangle", 0.05);
    render();
  }

  function showLeaderboard() {
    state.phase = "leaderboard";
    publishState();
    render();
  }

  function nextFromLeaderboard() {
    if (state.qIndex >= Q.questions.length - 1) {
      state.phase = "podium";
      publishState();
      beep(784, 0.3, "sine", 0.06);
      render();
      return;
    }
    state.qIndex += 1;
    startQuestion();
  }

  function onJoin(msg) {
    const id = String(msg.playerId || "").slice(0, 64);
    const nickname = String(msg.nickname || "").trim().slice(0, 16);
    if (!id || !nickname) return;
    const existingNick = playerList().find((p) => p.nickname === nickname && p.id !== id);
    if (existingNick && !state.players[id]) {
      sendPlayer(id, { type: "error", error: "הכינוי כבר תפוס במשחק הזה. בחרו כינוי אחר." });
      return;
    }
    if (!state.players[id]) {
      if (state.phase !== "lobby" && state.phase !== "boot") {
        sendPlayer(id, { type: "error", error: "המשחק כבר התחיל. אי אפשר להצטרף עכשיו." });
        return;
      }
      state.players[id] = {
        id: id,
        nickname: nickname,
        score: 0,
        joinedAt: Date.now(),
        lastSeen: Date.now()
      };
      beep(880, 0.08, "sine", 0.04);
    } else {
      state.players[id].lastSeen = Date.now();
      if (state.phase === "lobby") state.players[id].nickname = nickname;
    }
    sendPlayer(id, { type: "joined", nickname: state.players[id].nickname });
    sendPlayer(id, personalSnapshot(id));
    publishState();
    render();
  }

  function onAnswer(msg) {
    if (state.phase !== "question") return;
    const id = String(msg.playerId || "");
    const player = state.players[id];
    if (!player || state.answers[id]) return;
    const choice = Number(msg.choice);
    if (!(choice >= 0 && choice <= 3)) return;
    if (Number(msg.qIndex) !== state.qIndex) return;
    scoreAnswer(player, choice, Date.now());
    publishState();
    render();
    if (answeredCount() >= connectedPlayers().length && connectedPlayers().length > 0) {
      showResults();
    }
  }

  function onHello(msg) {
    const id = String(msg.playerId || "");
    if (!state.players[id]) {
      onJoin(msg);
      return;
    }
    state.players[id].lastSeen = Date.now();
    sendPlayer(id, personalSnapshot(id));
  }

  function handleMessage(topicName, data) {
    const pin = state.pin;
    if (topicName === Net.topic(pin, "join")) onJoin(data);
    else if (topicName === Net.topic(pin, "answer")) onAnswer(data);
    else if (topicName === Net.topic(pin, "hello")) onHello(data);
  }

  function startTicker() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (state.phase === "question") {
        const left = remainingMs();
        const el = document.getElementById("timer-num");
        if (el) el.textContent = String(Math.ceil(left / 1000));
        const bar = document.getElementById("timer-bar");
        if (bar) bar.style.width = (left / Q.questionMs) * 100 + "%";
        if (left <= 0) showResults();
      }
    }, 200);
  }

  function renderLobby() {
    const people = playerList();
    root.innerHTML = `
      <section class="screen glass quiz-card lobby-card">
        <p class="kicker">${escapeHtml(Q.lesson)}</p>
        <h1 class="section-title">מצטרפים לחידון</h1>
        <p class="lead">סרקו את הקוד או היכנסו לאתר והקלידו את קוד המשחק.</p>
        <div class="lobby-grid">
          <div>
            <p class="pin-label">קוד המשחק</p>
            <p class="game-pin" id="game-pin">${escapeHtml(state.pin)}</p>
            <p class="join-url">${escapeHtml(joinUrl())}</p>
            <p class="muted">שחקנים מחוברים: <strong id="player-count">${people.length}</strong></p>
            <div class="btn-row">
              <button class="btn btn-gold" id="btn-start" ${people.length ? "" : "disabled"}>מתחילים בחידון</button>
            </div>
          </div>
          <div class="qr-box qr-box-lg" id="host-qr"></div>
        </div>
        <div class="nick-cloud" id="nick-cloud">
          ${people.length ? people.map((p) => `<span class="nick-pill">${escapeHtml(p.nickname)}</span>`).join("") : `<p class="muted">מחכים לשחקנים הראשונים…</p>`}
        </div>
      </section>
    `;
    drawQr(document.getElementById("host-qr"), joinUrl());
    const start = document.getElementById("btn-start");
    if (start) start.onclick = () => {
      if (!playerList().length) return;
      state.qIndex = 0;
      startQuestion();
    };
  }

  function answerButtons(q, reveal) {
    return `<div class="answer-grid host-answers">
      ${q.answers.map((text, i) => {
        const shape = SHAPES[i];
        const cls = reveal ? (i === q.correct ? " is-correct" : " is-wrong") : "";
        return `<div class="answer-tile${cls}" style="--tile:${shape.color}">
          <span class="shape-mark">${shape.mark}</span>
          <span>${escapeHtml(text)}</span>
        </div>`;
      }).join("")}
    </div>`;
  }

  function renderQuestion() {
    const q = currentQuestion();
    const left = Math.ceil(remainingMs() / 1000);
    root.innerHTML = `
      <section class="screen glass quiz-card">
        <div class="q-meta">
          <span>שאלה ${state.qIndex + 1} מתוך ${Q.questions.length}</span>
          <span>${escapeHtml(q.activityTitle)}</span>
        </div>
        <h1 class="quiz-question">${escapeHtml(q.text)}</h1>
        <div class="timer-wrap">
          <div class="timer-num" id="timer-num">${left}</div>
          <div class="timer-track"><div class="timer-bar" id="timer-bar"></div></div>
        </div>
        <p class="live-count">ענו עד עכשיו: <strong>${answeredCount()}</strong> / ${connectedPlayers().length || playerList().length}</p>
        ${answerButtons(q, false)}
        <div class="btn-row">
          <button class="btn btn-ghost" id="btn-end-q">מסיימים את השאלה עכשיו</button>
        </div>
      </section>
    `;
    document.getElementById("btn-end-q").onclick = showResults;
  }

  function renderResults() {
    const q = currentQuestion();
    const tally = counts();
    const max = Math.max(1, ...tally);
    root.innerHTML = `
      <section class="screen glass quiz-card">
        <p class="kicker">תוצאות שאלה ${state.qIndex + 1}</p>
        <h1 class="quiz-question">${escapeHtml(q.text)}</h1>
        <div class="bars">
          ${q.answers.map((text, i) => {
            const shape = SHAPES[i];
            const n = tally[i];
            const h = Math.round((n / max) * 100);
            return `<div class="bar-col ${i === q.correct ? "is-correct" : ""}">
              <div class="bar-n">${n}</div>
              <div class="bar" style="height:${Math.max(8, h)}%; background:${shape.color}"></div>
              <div class="bar-label"><span>${shape.mark}</span> ${escapeHtml(text)}</div>
            </div>`;
          }).join("")}
        </div>
        <p class="lead">התשובה הנכונה: <strong>${escapeHtml(q.answers[q.correct])}</strong></p>
        <div class="btn-row">
          <button class="btn btn-gold" id="btn-board">לטבלת המובילים</button>
        </div>
      </section>
    `;
    document.getElementById("btn-board").onclick = showLeaderboard;
  }

  function renderLeaderboard() {
    const top = ranked().slice(0, 5);
    const last = state.qIndex >= Q.questions.length - 1;
    root.innerHTML = `
      <section class="screen glass quiz-card">
        <p class="kicker">אחרי שאלה ${state.qIndex + 1}</p>
        <h1 class="section-title">חמשת המובילים</h1>
        <ol class="board-list">
          ${top.map((p) => `<li><span class="board-rank">${p.rank}</span><span class="board-name">${escapeHtml(p.nickname)}</span><span class="board-score">${p.score}</span></li>`).join("")}
        </ol>
        <div class="btn-row">
          <button class="btn btn-gold" id="btn-next">${last ? "לפודיום" : "לשאלה הבאה"}</button>
        </div>
      </section>
    `;
    document.getElementById("btn-next").onclick = nextFromLeaderboard;
  }

  function renderPodium() {
    const top = ranked().slice(0, 3);
    const order = [top[1], top[0], top[2]].filter(Boolean);
    root.innerHTML = `
      <section class="screen glass quiz-card podium-card">
        <div class="confetti" aria-hidden="true"></div>
        <p class="kicker">סיום החידון</p>
        <h1 class="section-title">הפודיום</h1>
        <div class="podium">
          ${order.map((p) => `<div class="podium-place place-${p.rank}">
            <div class="podium-medal">${p.rank === 1 ? "🥇" : p.rank === 2 ? "🥈" : "🥉"}</div>
            <strong>${escapeHtml(p.nickname)}</strong>
            <span>${p.score} נק׳</span>
            <div class="podium-block"></div>
          </div>`).join("")}
        </div>
        <ol class="board-list">
          ${ranked().slice(0, 5).map((p) => `<li><span class="board-rank">${p.rank}</span><span class="board-name">${escapeHtml(p.nickname)}</span><span class="board-score">${p.score}</span></li>`).join("")}
        </ol>
      </section>
    `;
  }

  function renderError() {
    root.innerHTML = `
      <section class="screen glass quiz-card">
        <h1 class="section-title">החידון לא הצליח להתחבר</h1>
        <p class="lead">${escapeHtml(state.error || "בדקו את החיבור לאינטרנט ונסו שוב.")}</p>
        <button class="btn" id="btn-retry">מנסים שוב</button>
      </section>
    `;
    document.getElementById("btn-retry").onclick = () => location.reload();
  }

  function render() {
    if (state.phase === "boot") {
      root.innerHTML = `<section class="screen glass quiz-card"><p class="lead">פותחים חדר חידון…</p></section>`;
      return;
    }
    if (state.phase === "error") return renderError();
    if (state.phase === "lobby") return renderLobby();
    if (state.phase === "question") return renderQuestion();
    if (state.phase === "results") return renderResults();
    if (state.phase === "leaderboard") return renderLeaderboard();
    if (state.phase === "podium") return renderPodium();
  }

  function startStarfield() {
    const canvas = document.getElementById("starfield");
    const ctx = canvas.getContext("2d");
    let stars = [];
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      stars = Array.from({ length: Math.floor((canvas.width * canvas.height) / 4500) }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.4 + 0.2,
        a: Math.random(),
        s: Math.random() * 0.015 + 0.003
      }));
    }
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stars.forEach((st) => {
        st.a += st.s;
        const alpha = 0.25 + Math.abs(Math.sin(st.a)) * 0.75;
        ctx.fillStyle = `rgba(220,240,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      });
      requestAnimationFrame(tick);
    }
    window.addEventListener("resize", resize);
    resize();
    tick();
  }

  async function boot() {
    const saved = load();
    if (saved && saved.pin) {
      state.pin = saved.pin;
      state.phase = saved.phase === "boot" ? "lobby" : saved.phase;
      state.qIndex = saved.qIndex || 0;
      state.endsAt = saved.endsAt || 0;
      state.startedAt = saved.startedAt || 0;
      state.players = saved.players || {};
      state.answers = saved.answers || {};
      state.muted = !!saved.muted;
      state.brokerId = saved.brokerId || "";
    } else {
      state.pin = makePin();
      state.phase = "boot";
    }
    render();
    try {
      const conns = await Net.connectAll(uid());
      clients = conns.map((c) => c.client);
      client = clients[0];
      state.broker = conns.map((c) => c.brokerId).join("+");
      state.brokerId = conns[0].brokerId;
      clients.forEach((c) => {
        Net.listen(c, handleMessage);
        const sub = () => {
          Net.subscribe(c, state.pin, "join");
          Net.subscribe(c, state.pin, "answer");
          Net.subscribe(c, state.pin, "hello");
          publishState();
        };
        c.on("connect", sub);
        sub();
      });
      if (state.phase === "boot") state.phase = "lobby";
      publishState();
      setInterval(() => {
        if (clients.some((c) => c.connected) || (client && client.connected)) publishState();
      }, 2500);
      if (state.phase === "question" && remainingMs() <= 0) showResults();
      startTicker();
      startMusic();
      render();
    } catch (err) {
      state.phase = "error";
      state.error = "הרשת חסמה את החיבור לחידון. צריך אינטרנט פתוח ל־HTTPS/WSS.";
      render();
    }
  }

  document.body.addEventListener("click", unlockAudio, { once: false });

  document.getElementById("btn-mute").onclick = () => {
    unlockAudio();
    state.muted = !state.muted;
    const btn = document.getElementById("btn-mute");
    btn.textContent = state.muted ? "🔇 שקט" : "🔊 צליל";
    btn.setAttribute("aria-pressed", state.muted ? "true" : "false");
    if (state.muted) stopMusic();
    else startMusic();
    save();
  };

  startStarfield();
  boot();
})();
