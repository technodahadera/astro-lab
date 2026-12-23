(function () {
  const S = window.SITE;
  const KEY = S.storageKey;
  const root = document.getElementById("teacher-app");

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function driveId(url) {
    const m = String(url).match(/\/d\/([^/]+)/);
    return m ? m[1] : null;
  }

  function youtubeId(url) {
    const m = String(url).match(/(?:youtu\.be\/|v=)([^&?/]+)/);
    return m ? m[1] : null;
  }

  function videoBlock(url) {
    if (!url) return `<p class="muted">אין סרטון למשימה זו.</p>`;
    const yt = youtubeId(url);
    const dr = driveId(url);
    let embed = "";
    if (yt) {
      embed = `<iframe class="video-frame" src="https://www.youtube.com/embed/${yt}" allowfullscreen title="סרטון"></iframe>`;
    } else if (dr) {
      embed = `<iframe class="video-frame" src="https://drive.google.com/file/d/${dr}/preview" allowfullscreen title="סרטון"></iframe>`;
    }
    return `${embed}<p><a class="chip-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">פתיחת הסרטון בקישור המקורי</a></p>`;
  }

  function studentUrl() {
    const here = location.href.replace(/teacher\.html.*$/, "");
    if (here.indexOf("http") === 0) return here;
    return S.studentUrl;
  }

  function drawQr(el, text) {
    if (typeof qrcode !== "function") {
      el.textContent = text;
      return;
    }
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createImgTag(6, 8);
    const img = el.querySelector("img");
    if (img) {
      img.alt = "קוד QR לאתר התלמידים";
      img.style.width = "220px";
      img.style.height = "220px";
    }
  }

  const TEACHER_PASSWORDS = [
    { to: 2, from: 1, password: "מסלול" },
    { to: 3, from: 2, password: "שמש" },
    { to: 4, from: 3, password: "ננס" },
    { to: 5, from: 4, password: "כוכב" }
  ];

  function render() {
    const progress = load();
    const url = studentUrl();
    root.innerHTML = `
      <section class="screen glass teacher-card">
        <p class="kicker">למורה בלבד</p>
        <h1 class="section-title">יומן משימות האסטרונאוט</h1>
        <p class="lead">מערך מס׳ 11 – אסטרונומיה במעבדה. כאן מטרות, תשובות, בטיחות והסרטונים המקוריים. אחרי כל פעילות מקרינים סיכום במסך הכיתה, דנים, ואז נותנים לתלמידים את הסיסמה לפתיחת המשימה הבאה.</p>
        <div class="btn-row">
          <button class="btn btn-gold" id="btn-unlock">פתיחת כל המשימות במכשיר זה</button>
          <button class="btn btn-ghost" id="btn-reset">איפוס התקדמות</button>
        </div>
        <p class="muted" id="unlock-status">${progress.unlockAll ? "כל המשימות פתוחות במכשיר זה." : "המשימות נפתחות אצל התלמידים רק עם סיסמת המעבר."}</p>
      </section>

      <section class="screen glass teacher-card">
        <h2>חידון סיכום חי</h2>
        <p class="lead">בסוף מפגש 11 מקרינים את מסך המנחה. התלמידים סורקים את קוד ה־QR או נכנסים עם קוד המשחק, ועונים מהטלפון.</p>
        <div class="btn-row">
          <a class="btn btn-gold" href="quiz-host.html">פתיחת חידון המנחה</a>
          <a class="btn btn-ghost" href="quiz.html">דף הצטרפות לתלמידים</a>
        </div>
      </section>

      <section class="screen glass teacher-card">
        <h2>סיסמאות מעבר בין משימות</h2>
        <p class="lead">אחרי הסיכום והדיון, אמרו לכיתה את הסיסמה. התלמידים מקלידים אותה כדי לפתוח את המשימה הבאה.</p>
        <ul>
          ${TEACHER_PASSWORDS.map((p) => `<li>ממשימה ${p.from} למשימה ${p.to}: <strong>${escapeHtml(p.password)}</strong></li>`).join("")}
        </ul>
      </section>

      <section class="screen glass teacher-card">
        <h2>קוד QR לאתר התלמידים</h2>
        <p class="lead">${escapeHtml(url)}</p>
        <div class="qr-box" id="qr"></div>
      </section>

      <section class="screen glass teacher-card">
        <h2>סטלריום · פליאדות</h2>
        <p class="lead">${escapeHtml(S.stellarium)}</p>
      </section>

      ${S.missions.map((m) => `
        <article class="screen glass teacher-card">
          <p class="kicker">משימה ${m.id}</p>
          <h2>${escapeHtml(m.title)}</h2>
          <p><strong>שאלת חקר:</strong> ${escapeHtml(m.question)}</p>
          <h3>מטרות</h3>
          <ul>${m.teacher.goals.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}</ul>
          <h3>תשובות והסבר</h3>
          <p>${escapeHtml(m.teacher.answers)}</p>
          <p>${escapeHtml(m.reveal.explanation)}</p>
          <div class="space-card"><strong>${escapeHtml(S.spaceLinkTitle)}</strong><p>${escapeHtml(m.reveal.space)}</p></div>
          <h3>בטיחות</h3>
          <div class="safety">${escapeHtml(m.teacher.safety)}</div>
          <h3>הערות למורה</h3>
          <p>${escapeHtml(m.teacher.notes)}</p>
          <h3>השערות אפשריות (לא לחשוף מראש)</h3>
          <ul>${m.hypotheses.map((h) => `<li>${escapeHtml(h.text)}</li>`).join("")}</ul>
          <h3>חומרים</h3>
          <ul>${m.materials.map((mat) => `<li>${escapeHtml(mat.name)} — ${escapeHtml(mat.qty)}${mat.teacherOnly ? " · למורה בלבד" : ""}</li>`).join("")}</ul>
          <h3>סרטון מקורי</h3>
          ${videoBlock(m.video)}
        </article>
      `).join("")}
    `;

    drawQr(document.getElementById("qr"), url);

    document.getElementById("btn-unlock").onclick = () => {
      const data = Object.assign({
        groupName: "",
        screen: "map",
        missionId: 1,
        stepIndex: 0,
        completed: {},
        missions: {}
      }, load());
      data.unlockAll = true;
      data.passwordUnlocked = { 2: true, 3: true, 4: true, 5: true };
      save(data);
      document.getElementById("unlock-status").textContent = "כל המשימות פתוחות במכשיר זה.";
    };

    document.getElementById("btn-reset").onclick = () => {
      if (!confirm(S.resetConfirm)) return;
      localStorage.removeItem(KEY);
      document.getElementById("unlock-status").textContent = "ההתקדמות אופסה במכשיר זה.";
    };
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

  startStarfield();
  render();
})();
