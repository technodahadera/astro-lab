(function () {
  const Q = window.QUIZ;
  const Net = window.QuizNet;
  const root = document.getElementById("quiz-player");
  const STORE = "astro-quiz-player-v1";
  const SHAPES = Q.shapes;

  const state = {
    pin: "",
    nickname: "",
    playerId: "",
    phase: "join",
    game: null,
    personal: null,
    error: "",
    locked: false,
    offset: 0
  };

  let client = null;
  let clients = [];
  let helloTimer = null;
  let tickTimer = null;

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "p-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function load() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE) || "null");
    } catch (e) {
      return null;
    }
  }

  function save() {
    sessionStorage.setItem(STORE, JSON.stringify({
      pin: state.pin,
      nickname: state.nickname,
      playerId: state.playerId
    }));
  }

  function pinFromUrl() {
    const params = new URLSearchParams(location.search);
    return String(params.get("pin") || "").replace(/\D/g, "").slice(0, 6);
  }

  function send(leaf, data) {
    const list = clients.length ? clients : (client ? [client] : []);
    list.forEach((c) => Net.publish(c, state.pin, leaf, data, false));
  }

  function brokerFromUrl() {
    const params = new URLSearchParams(location.search);
    const id = String(params.get("broker") || "").trim();
    return id === "hivemq" || id === "emqx" ? id : "";
  }

  function hello() {
    if (!state.playerId || !state.pin) return;
    send("hello", {
      playerId: state.playerId,
      nickname: state.nickname
    });
  }

  function joinGame() {
    send("join", {
      playerId: state.playerId,
      nickname: state.nickname
    });
  }

  function remainingMs() {
    if (!state.game || !state.game.endsAt) return 0;
    return Math.max(0, state.game.endsAt - (Date.now() + state.offset));
  }

  function renderJoin() {
    root.innerHTML = `
      <section class="screen glass quiz-card">
        <p class="kicker">${escapeHtml(Q.lesson)}</p>
        <h1 class="section-title">נכנסים לחידון</h1>
        <p class="lead">הקלידו את קוד המשחק שמופיע על מסך הכיתה, וכינוי שיופיע בלוח.</p>
        <form id="join-form">
          <div class="field">
            <label for="pin-input">קוד המשחק</label>
            <input id="pin-input" inputmode="numeric" maxlength="6" value="${escapeHtml(state.pin)}" placeholder="6 ספרות" autocomplete="off">
          </div>
          <div class="field">
            <label for="nick-input">כינוי</label>
            <input id="nick-input" maxlength="16" value="${escapeHtml(state.nickname)}" placeholder="למשל: נועה" autocomplete="nickname">
          </div>
          <p class="error-text" id="join-error">${escapeHtml(state.error)}</p>
          <button class="btn btn-gold btn-block" type="submit">מצטרפים</button>
        </form>
      </section>
    `;
    document.getElementById("join-form").onsubmit = async (ev) => {
      ev.preventDefault();
      const pin = document.getElementById("pin-input").value.replace(/\D/g, "").slice(0, 6);
      const nickname = document.getElementById("nick-input").value.trim().slice(0, 16);
      if (pin.length !== 6) {
        state.error = "קוד המשחק הוא 6 ספרות.";
        render();
        return;
      }
      if (!nickname) {
        state.error = "צריך כינוי כדי להצטרף.";
        render();
        return;
      }
      state.pin = pin;
      state.nickname = nickname;
      if (!state.playerId) state.playerId = uid();
      save();
      state.phase = "connecting";
      state.error = "";
      render();
      await connectAndJoin();
    };
  }

  function renderWait(text) {
    const score = state.personal ? state.personal.score : 0;
    root.innerHTML = `
      <section class="screen glass quiz-card wait-card">
        <p class="kicker">${escapeHtml(state.nickname)}</p>
        <h1 class="section-title">${escapeHtml(text)}</h1>
        <p class="lead">הביטו במסך הכיתה. השאלה תופיע כאן כשהמנחה יתחיל.</p>
        <p class="muted">ניקוד: <strong>${score}</strong></p>
      </section>
    `;
  }

  function renderQuestion() {
    const g = state.game;
    const q = g.question;
    const answered = state.personal && state.personal.answered && state.personal.qIndex === g.qIndex;
    if (answered || state.locked) {
      renderFeedback();
      return;
    }
    const left = Math.ceil(remainingMs() / 1000);
    root.innerHTML = `
      <section class="screen quiz-play">
        <div class="q-meta">
          <span>שאלה ${g.qIndex + 1} / ${g.total}</span>
          <span id="phone-timer">${left}</span>
        </div>
        <h1 class="quiz-question phone-q">${escapeHtml(q.text)}</h1>
        <div class="answer-grid phone-answers">
          ${q.answers.map((text, i) => {
            const shape = SHAPES[i];
            return `<button type="button" class="answer-tile tap-answer" data-choice="${i}" style="--tile:${shape.color}">
              <span class="shape-mark">${shape.mark}</span>
              <span>${escapeHtml(text)}</span>
            </button>`;
          }).join("")}
        </div>
      </section>
    `;
    root.querySelectorAll(".tap-answer").forEach((btn) => {
      btn.onclick = () => submitAnswer(Number(btn.getAttribute("data-choice")));
    });
  }

  function submitAnswer(choice) {
    if (state.locked || !state.game || state.game.phase !== "question") return;
    state.locked = true;
    send("answer", {
      playerId: state.playerId,
      qIndex: state.game.qIndex,
      choice: choice
    });
    renderFeedback(true);
  }

  function renderFeedback(pending) {
    const p = state.personal || {};
    const g = state.game || {};
    let title = "התשובה נקלטה";
    let detail = "מחכים לשאר הכיתה…";
    let cls = "wait-card";
    if (!pending && p.lastCorrect === true) {
      title = "נכון!";
      detail = "+" + (p.lastPoints || 0) + " נקודות";
      cls = "ok-card";
    } else if (!pending && p.lastCorrect === false) {
      title = "לא נכון";
      detail = "בפעם הבאה זה יסתדר";
      cls = "bad-card";
    }
    const correctText = (g.question && p.correct != null) ? g.question.answers[p.correct] : "";
    root.innerHTML = `
      <section class="screen glass quiz-card ${cls}">
        <p class="kicker">${escapeHtml(state.nickname)}</p>
        <h1 class="section-title">${title}</h1>
        <p class="lead">${escapeHtml(detail)}</p>
        ${correctText ? `<p>התשובה הנכונה: <strong>${escapeHtml(correctText)}</strong></p>` : ""}
        <p>ניקוד: <strong>${p.score || 0}</strong></p>
        <p>מקום: <strong>${p.rank || "—"}</strong> מתוך ${p.totalPlayers || g.playerCount || "—"}</p>
      </section>
    `;
  }

  function renderPodium() {
    const p = state.personal || {};
    const place = p.rank || "—";
    root.innerHTML = `
      <section class="screen glass quiz-card podium-phone">
        <p class="kicker">החידון הסתיים</p>
        <h1 class="section-title">המקום שלך: ${place}</h1>
        <p class="lead">${escapeHtml(state.nickname)} · ${p.score || 0} נקודות</p>
        <p class="muted">כל הכבוד על ההשתתפות בחידון של מפגש 11.</p>
      </section>
    `;
  }

  function render() {
    if (state.phase === "join") return renderJoin();
    if (state.phase === "connecting") {
      root.innerHTML = `<section class="screen glass quiz-card"><p class="lead">מתחברים לחדר המשחק…</p></section>`;
      return;
    }
    if (state.phase !== "play" && state.phase !== "join" && state.phase !== "error") {
      root.innerHTML = `<section class="screen glass quiz-card"><p class="lead">מתחברים לחדר המשחק…</p></section>`;
      return;
    }
    if (state.phase === "error") {
      root.innerHTML = `
        <section class="screen glass quiz-card">
          <h1 class="section-title">לא הצלחנו להצטרף</h1>
          <p class="lead">${escapeHtml(state.error)}</p>
          <button class="btn" id="btn-back">חוזרים למסך הכניסה</button>
        </section>`;
      document.getElementById("btn-back").onclick = () => {
        state.phase = "join";
        render();
      };
      return;
    }
    const phase = state.game && state.game.phase;
    if (!phase || phase === "lobby" || phase === "boot") return renderWait("מחכים שהמנחה יתחיל");
    if (phase === "question") return renderQuestion();
    if (phase === "results" || phase === "leaderboard") return renderFeedback(false);
    if (phase === "podium") return renderPodium();
  }

  function applyGame(game) {
    if (!game || game.pin !== state.pin) return;
    if (game.now) state.offset = game.now - Date.now();
    const prevIndex = state.game ? state.game.qIndex : -1;
    const prevPhase = state.game ? state.game.phase : "";
    state.game = game;
    if (game.phase === "question" && (game.qIndex !== prevIndex || prevPhase !== "question")) {
      state.locked = false;
      if (state.personal) {
        state.personal.answered = false;
        state.personal.lastCorrect = null;
        state.personal.lastPoints = 0;
        state.personal.qIndex = game.qIndex;
        state.personal.correct = null;
      }
    }
    if (state.phase === "play" || (state.personal && state.personal.type === "joined") || (state.personal && state.personal.nickname)) {
      state.phase = "play";
    }
    render();
  }

  function applyPersonal(msg) {
    if (!msg) return;
    if (msg.type === "error") {
      state.error = msg.error || "ההצטרפות נכשלה";
      state.phase = "error";
      render();
      return;
    }
    state.personal = Object.assign({}, state.personal || {}, msg);
    if (msg.type === "joined" || msg.type === "sync" || msg.type === "result") state.phase = "play";
    if (msg.type === "result") {
      state.locked = true;
      state.personal.answered = true;
      state.personal.lastCorrect = msg.correct;
      state.personal.lastPoints = msg.points;
      state.personal.score = msg.score;
      state.personal.rank = msg.rank;
    }
    render();
  }

  let connectPromise = null;
  let wired = false;

  async function ensureClient() {
    if (clients.some((c) => c.connected)) return;
    if (connectPromise) {
      await connectPromise;
      return;
    }
    const clientId = "p-" + (state.playerId || "guest").slice(0, 18) + "-" + Math.random().toString(36).slice(2, 6);
    const preferred = brokerFromUrl();
    connectPromise = (preferred
      ? Net.connect(clientId, preferred).then((conn) => [conn]).catch(() => Net.connectAll(clientId))
      : Net.connectAll(clientId))
      .then((conns) => {
        clients = conns.map((c) => c.client);
        client = clients[0] || null;
        return conns;
      })
      .finally(() => {
        connectPromise = null;
      });
    await connectPromise;
  }

  async function connectAndJoin() {
    try {
      await ensureClient();
      const wire = (c) => {
        Net.listen(c, (topicName, data) => {
          if (topicName === Net.topic(state.pin, "state")) applyGame(data);
          if (topicName === Net.topic(state.pin, "player/" + state.playerId)) applyPersonal(data);
        });
        c.on("connect", () => {
          Net.subscribe(c, state.pin, "state");
          Net.subscribe(c, state.pin, "player/" + state.playerId);
          joinGame();
          hello();
        });
      };
      if (!wired) {
        wired = true;
        clients.forEach(wire);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") hello();
        });
      }
      clients.forEach((c) => {
        Net.subscribe(c, state.pin, "state");
        Net.subscribe(c, state.pin, "player/" + state.playerId);
      });
      joinGame();
      hello();
      if (helloTimer) clearInterval(helloTimer);
      helloTimer = setInterval(() => {
        if (!(state.personal && (state.personal.nickname || state.personal.type === "joined" || state.personal.type === "sync"))) {
          joinGame();
        }
        hello();
      }, 1500);
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = setInterval(() => {
        if (state.game && state.game.phase === "question" && !state.locked) {
          const el = document.getElementById("phone-timer");
          if (el) el.textContent = String(Math.ceil(remainingMs() / 1000));
        }
      }, 250);
    } catch (err) {
      state.phase = "error";
      state.error = "אין חיבור לחדר המשחק. בדקו אינטרנט ונסו שוב.";
      render();
    }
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

  const saved = load();
  state.pin = pinFromUrl() || (saved && saved.pin) || "";
  if (saved && saved.playerId && saved.nickname && saved.pin === state.pin) {
    state.playerId = saved.playerId;
    state.nickname = saved.nickname;
    state.phase = "connecting";
    render();
    connectAndJoin();
  } else {
    render();
    if (state.pin.length === 6) ensureClient().catch(() => {});
  }
  startStarfield();
})();
