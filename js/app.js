(function () {
  const S = window.SITE;
  const KEY = S.storageKey;
  const app = document.getElementById("app");
  const topbar = document.getElementById("topbar");
  const topMission = document.getElementById("topbar-mission");
  const topGroup = document.getElementById("topbar-group");
  const footer = document.getElementById("site-footer");
  const printRoot = document.getElementById("print-root");

  const defaultState = () => ({
    groupName: "",
    screen: "opening",
    missionId: 1,
    stepIndex: 0,
    unlockAll: false,
    passwordUnlocked: {},
    completed: {},
    missions: {}
  });

  function missionState(id) {
    if (!state.missions[id]) {
      state.missions[id] = {
        hypothesisChoice: "",
        hypothesisText: "",
        materials: {},
        observation: {},
        observationSaved: false
      };
    }
    return state.missions[id];
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      return Object.assign(defaultState(), JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  let state = load();
  let footerTaps = [];
  let pleiadesZoom = 1;
  let pinchStart = 0;
  let pinchZoom = 1;

  window.imgFallback = function (img) {
    img.classList.add("is-missing");
    if (img.parentElement) img.parentElement.classList.add("has-fallback");
  };

  function illust(src, emoji, cls, alt) {
    return `<div class="${cls}">
      <img src="${src}" alt="${alt || ""}" onerror="imgFallback(this)">
      <div class="illust-fallback" aria-hidden="true">${emoji}</div>
    </div>`;
  }

  function missionById(id) {
    return S.missions.find((m) => m.id === id);
  }

  function isUnlocked(id) {
    if (state.unlockAll || id === 1) return true;
    return !!(state.passwordUnlocked && state.passwordUnlocked[id]);
  }

  function canTryPassword(id) {
    if (id <= 1 || isUnlocked(id)) return false;
    if (state.unlockAll) return false;
    return !!state.completed[id - 1];
  }

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function allDone() {
    return S.missions.every((m) => state.completed[m.id]);
  }

  function go(screen, extra) {
    state.screen = screen;
    if (extra) Object.assign(state, extra);
    save();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function materialById(mission, id) {
    return mission.materials.find((m) => m.id === id);
  }

  function hookGallery(mission) {
    const images = mission.hookImages || [];
    if (!images.length) return "";
    return `<div class="hook-gallery">${images
      .map((im) => illust(im.src, im.emoji, "scene-illust", im.alt))
      .join("")}</div>`;
  }

  function revealVisual(mission) {
    const im = mission.revealImage;
    if (im) return illust(im.src, im.emoji, "scene-illust", im.alt);
    return illust(mission.steps[mission.steps.length - 1].image, mission.emoji, "scene-illust", mission.title);
  }

  function sceneVisual(mission, step) {
    if (step.image) {
      return illust(step.image, step.emoji || mission.emoji, "scene-illust", step.title);
    }
    const mats = (step.materials || []).map((id) => materialById(mission, id)).filter(Boolean);
    if (!mats.length) return illust(S.cover.src, mission.emoji, "scene-illust", mission.title);
    return `<div class="scene-illust compose">${mats
      .map((m) => illust(m.img, m.emoji, "mat-illust", m.name))
      .join("")}</div>`;
  }

  function header(mission) {
    topbar.hidden = false;
    topMission.textContent = mission ? mission.title : S.title;
    topGroup.textContent = state.groupName || "";
  }

  function renderOpening() {
    topbar.hidden = true;
    const hasProgress = !!(state.groupName && state.screen !== "opening");
    app.innerHTML = `<section class="screen glass hero">
      <div class="hero-copy">
        <p class="kicker">${escapeHtml(S.opening.kicker)}</p>
        <h1>${escapeHtml(S.title)}</h1>
        <div class="story">${S.opening.story.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}</div>
        <div class="field">
          <label for="group-name">${escapeHtml(S.opening.groupLabel)}</label>
          <input id="group-name" type="text" maxlength="40" placeholder="${escapeHtml(S.opening.groupPlaceholder)}" value="${escapeHtml(state.groupName)}">
        </div>
        <div class="btn-row">
          <button class="btn btn-gold btn-block" id="btn-start">${escapeHtml(state.groupName ? S.opening.resume : S.opening.start)}</button>
        </div>
      </div>
      ${illust(S.cover.src, S.cover.emoji, "cover-illust", S.cover.alt)}
    </section>`;
    document.getElementById("btn-start").onclick = () => {
      const name = document.getElementById("group-name").value.trim();
      if (!name) {
        document.getElementById("group-name").focus();
        return;
      }
      state.groupName = name;
      go(state.screen && state.screen !== "opening" ? state.screen : "map");
    };
    if (hasProgress) {
      /* resume label already handled */
    }
  }

  function renderMap() {
    header(null);
    topMission.textContent = S.map.title;
    const nodes = S.missions.map((m) => {
      const unlocked = isUnlocked(m.id);
      const done = !!state.completed[m.id];
      const tryPass = canTryPassword(m.id);
      const status = done ? S.map.done : unlocked ? S.map.open : S.map.locked;
      return `<button class="map-node ${done ? "is-done" : ""} ${unlocked ? "is-open" : ""}" data-id="${m.id}" ${unlocked || tryPass ? "" : "disabled"}>
        <div class="map-orb">${done ? `<img src="${S.badgeArt.src}" alt="${escapeHtml(m.badge)}" onerror="imgFallback(this)"><span class="illust-fallback">🏅</span>` : m.emoji}</div>
        <div>
          <strong>משימה ${m.id}: ${escapeHtml(m.title)}</strong>
          <div class="map-meta">${escapeHtml(m.short)} · ${escapeHtml(status)}</div>
        </div>
        <span>${unlocked ? "←" : "🔒"}</span>
      </button>`;
    }).join("");
    const cert = allDone()
      ? `<button class="btn btn-gold btn-block" id="btn-cert">${escapeHtml(S.map.certificate)}</button>`
      : "";
    app.innerHTML = `<section class="screen">
      <h2 class="section-title">${escapeHtml(S.map.title)}</h2>
      <p class="lead">שלום ${escapeHtml(state.groupName)}! התקדמו במסע לפי הסדר. המשימה הבאה נפתחת רק עם הסיסמה שהמורה ייתן.</p>
      <div class="map-path">${nodes}</div>
      <div class="btn-row">${cert}</div>
    </section>`;
    app.querySelectorAll(".map-node").forEach((btn) => {
      btn.onclick = () => {
        const id = Number(btn.dataset.id);
        if (!isUnlocked(id)) {
          if (canTryPassword(id)) {
            state.missionId = id;
            go("unlock");
          }
          return;
        }
        state.missionId = id;
        const ms = missionState(id);
        if (state.completed[id]) go("reveal");
        else if (ms.observationSaved) go("reveal");
        else go("hook");
      };
    });
    const certBtn = document.getElementById("btn-cert");
    if (certBtn) certBtn.onclick = () => go("finale");
  }

  function renderHook(mission) {
    header(mission);
    const ms = missionState(mission.id);
    app.innerHTML = `<section class="screen glass" style="padding:18px">
      <p class="kicker">משימה ${mission.id} · שאלת חקר</p>
      <h2 class="section-title">${escapeHtml(mission.title)}</h2>
      <p class="lead"><strong>${escapeHtml(mission.question)}</strong></p>
      <p class="lead">${escapeHtml(mission.hook)}</p>
      ${hookGallery(mission)}
      ${mission.pleiades ? pleiadesBlock() : ""}
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-back">למפה</button>
        <button class="btn" id="btn-next">להשערה שלנו</button>
      </div>
    </section>`;
    document.getElementById("btn-back").onclick = () => go("map");
    document.getElementById("btn-next").onclick = () => go("hypothesis");
    if (mission.pleiades) bindPleiades();
    void ms;
  }

  function renderHypothesis(mission) {
    header(mission);
    const ms = missionState(mission.id);
    app.innerHTML = `<section class="screen glass" style="padding:18px">
      <p class="kicker">משימה ${mission.id} · השערה</p>
      <h2 class="section-title">מה אתם משערים?</h2>
      <p class="lead">${escapeHtml(mission.question)}</p>
      <div class="choices" id="hyp-choices">
        ${mission.hypotheses.map((h) => `<button class="choice ${ms.hypothesisChoice === h.id ? "is-on" : ""}" data-id="${h.id}">${escapeHtml(h.text)}</button>`).join("")}
      </div>
      <div class="field">
        <label for="hyp-text">אפשר גם לכתוב במילים שלכם</label>
        <textarea id="hyp-text" placeholder="ההשערה של הקבוצה...">${escapeHtml(ms.hypothesisText)}</textarea>
      </div>
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-back">חזרה</button>
        <button class="btn" id="btn-next">לציוד ולחומרים</button>
      </div>
    </section>`;
    app.querySelectorAll("#hyp-choices .choice").forEach((btn) => {
      btn.onclick = () => {
        ms.hypothesisChoice = btn.dataset.id;
        save();
        renderHypothesis(mission);
      };
    });
    document.getElementById("hyp-text").oninput = (e) => {
      ms.hypothesisText = e.target.value;
      save();
    };
    document.getElementById("btn-back").onclick = () => go("hook");
    document.getElementById("btn-next").onclick = () => {
      ms.hypothesisText = document.getElementById("hyp-text").value;
      if (!ms.hypothesisChoice && !ms.hypothesisText.trim()) return;
      save();
      go("materials");
    };
  }

  function renderMaterials(mission) {
    header(mission);
    const ms = missionState(mission.id);
    const allChecked = mission.materials.every((m) => ms.materials[m.id]);
    app.innerHTML = `<section class="screen">
      <div class="glass" style="padding:18px;margin-bottom:12px">
        <p class="kicker">משימה ${mission.id} · חומרים וציוד</p>
        <h2 class="section-title">בודקים שיש לנו הכול</h2>
        <p class="muted">לחצו על כרטיס כדי לסמן: יש לנו ✓</p>
      </div>
      <div class="mat-grid">
        ${mission.materials.map((m) => `<button class="mat-card ${ms.materials[m.id] ? "is-on" : ""}" data-id="${m.id}">
          ${m.teacherOnly ? `<span class="badge-teacher">${escapeHtml(S.teacherOnly)}</span>` : ""}
          ${illust(m.img, m.emoji, "mat-illust", m.name)}
          <div class="mat-name">${escapeHtml(m.name)}</div>
          <div class="mat-qty">${escapeHtml(m.qty)}</div>
          <div class="check-mark">${ms.materials[m.id] ? S.materialsCheck : ""}</div>
        </button>`).join("")}
      </div>
      ${mission.printSpiral ? spiralCard() : ""}
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-back">חזרה</button>
        <button class="btn" id="btn-next" ${allChecked ? "" : "disabled"}>${escapeHtml(S.materialsContinue)}</button>
      </div>
    </section>`;
    app.querySelectorAll(".mat-card").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.id;
        ms.materials[id] = !ms.materials[id];
        save();
        renderMaterials(mission);
      };
    });
    document.getElementById("btn-back").onclick = () => go("hypothesis");
    document.getElementById("btn-next").onclick = () => {
      state.stepIndex = 0;
      go("step");
    };
    bindSpiralPrint();
  }

  function spiralSvg() {
    let d = "";
    for (let i = 0; i < 720; i++) {
      const t = i * 0.12;
      const r = 6 + t * 2.15;
      const x = 200 + r * Math.cos(t);
      const y = 200 + r * Math.sin(t);
      d += (i === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
    }
    return `<svg class="spiral-svg" viewBox="0 0 400 400" role="img" aria-label="תבנית ספירלה">
      <rect width="400" height="400" fill="#fff"/>
      <path d="${d}" fill="none" stroke="#111" stroke-width="2.2"/>
      <circle cx="200" cy="200" r="7" fill="none" stroke="#111" stroke-width="2"/>
    </svg>`;
  }

  function spiralCard() {
    return `<div class="glass spiral-card" style="margin-top:14px">
      <h3>${escapeHtml(S.spiralTitle)}</h3>
      <p class="muted">${escapeHtml(S.spiralHint)}</p>
      ${spiralSvg()}
      <div class="btn-row" style="justify-content:center">
        <button class="btn btn-gold" id="btn-print-spiral">${escapeHtml(S.printSpiral)}</button>
      </div>
    </div>`;
  }

  function bindSpiralPrint() {
    const btn = document.getElementById("btn-print-spiral");
    if (!btn) return;
    btn.onclick = () => {
      printRoot.hidden = false;
      printRoot.innerHTML = `<div class="print-sheet">
        <h1>${escapeHtml(S.spiralTitle)}</h1>
        <p>${escapeHtml(S.spiralHint)}</p>
        ${spiralSvg()}
      </div>`;
      document.body.classList.add("print-mode");
      window.print();
      setTimeout(() => {
        document.body.classList.remove("print-mode");
        printRoot.hidden = true;
        printRoot.innerHTML = "";
      }, 300);
    };
  }

  function renderStep(mission) {
    header(mission);
    const i = Math.max(0, Math.min(state.stepIndex, mission.steps.length - 1));
    state.stepIndex = i;
    const step = mission.steps[i];
    const pct = ((i + 1) / mission.steps.length) * 100;
    app.innerHTML = `<section class="screen glass" style="padding:18px">
      <p class="kicker">משימה ${mission.id} · שלב ${i + 1} מתוך ${mission.steps.length}</p>
      <div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
      <h2 class="section-title">${escapeHtml(step.title)}</h2>
      ${step.showSpiral ? spiralCard() : sceneVisual(mission, step)}
      <p class="lead">${escapeHtml(step.text)}</p>
      ${step.safety ? `<div class="safety">${escapeHtml(step.safety)}</div>` : ""}
      ${step.tip ? `<div class="tip">טיפ: ${escapeHtml(step.tip)}</div>` : ""}
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-back">${i === 0 ? "לציוד" : "לשלב הקודם"}</button>
        <button class="btn btn-gold" id="btn-next">${escapeHtml(S.stepDone)}</button>
      </div>
    </section>`;
    document.getElementById("btn-back").onclick = () => {
      if (i === 0) go("materials");
      else {
        state.stepIndex = i - 1;
        save();
        render();
      }
    };
    document.getElementById("btn-next").onclick = () => {
      if (i >= mission.steps.length - 1) go("observe");
      else {
        state.stepIndex = i + 1;
        save();
        render();
      }
    };
    bindSpiralPrint();
  }

  function sphereVolume(c) {
    const C = Number(c);
    if (!C || C <= 0) return 0;
    return (C * C * C) / (6 * Math.PI * Math.PI);
  }

  function pctChange(before, after) {
    const b = Number(before);
    const a = Number(after);
    if (!b) return null;
    return ((a - b) / b) * 100;
  }

  function renderObserve(mission) {
    header(mission);
    const ms = missionState(mission.id);
    const obs = ms.observation || {};
    const type = mission.observation.type;
    let body = "";

    if (type === "yesno-text") {
      body = `<div class="choices">
        <button class="choice ${obs.yesno === "yes" ? "is-on" : ""}" data-v="yes">${escapeHtml(mission.observation.yes)}</button>
        <button class="choice ${obs.yesno === "no" ? "is-on" : ""}" data-v="no">${escapeHtml(mission.observation.no)}</button>
      </div>`;
    } else if (type === "choice-text" || type === "skewer-compare") {
      body = `<div class="choices">${mission.observation.choices
        .map((c) => `<button class="choice ${obs.choice === c.id ? "is-on" : ""}" data-v="${c.id}">${escapeHtml(c.text)}</button>`)
        .join("")}</div>`;
    } else if (type === "streams-text") {
      body = `<div class="choices">${mission.observation.choices
        .map((c) => `<button class="choice ${obs.choice === c.id ? "is-on" : ""}" data-group="streams" data-v="${c.id}">${escapeHtml(c.text)}</button>`)
        .join("")}</div>
        <p class="lead" style="margin-top:14px">${escapeHtml(mission.observation.strongestPrompt)}</p>
        <div class="choices">${mission.observation.strongest
          .map((c) => `<button class="choice ${obs.strongest === c.id ? "is-on" : ""}" data-group="strongest" data-v="${c.id}">${escapeHtml(c.text)}</button>`)
          .join("")}</div>`;
    } else if (type === "mass-volume") {
      body = `<div class="stat-grid">
        <div class="field"><label>${escapeHtml(mission.observation.beforeC)}</label><input id="beforeC" type="number" min="0" step="0.1" value="${escapeHtml(obs.beforeC || "")}"></div>
        <div class="field"><label>${escapeHtml(mission.observation.afterC)}</label><input id="afterC" type="number" min="0" step="0.1" value="${escapeHtml(obs.afterC || "")}"></div>
        <div class="field"><label>${escapeHtml(mission.observation.beforeM)}</label><input id="beforeM" type="number" min="0" step="0.1" value="${escapeHtml(obs.beforeM || "")}"></div>
        <div class="field"><label>${escapeHtml(mission.observation.afterM)}</label><input id="afterM" type="number" min="0" step="0.1" value="${escapeHtml(obs.afterM || "")}"></div>
      </div>
      <div id="mv-live">${massVolumeLive(obs)}</div>`;
    } else if (type === "resolution-table") {
      const rows = obs.rows && obs.rows.length ? obs.rows : [{ d: "10", seen: "", actual: "" }];
      obs.rows = rows;
      body = `<div class="table-wrap"><table class="data" id="res-table">
        <thead><tr><th>מרחק (מ׳)</th><th>פנסים שנראו</th><th>מספר אמיתי</th></tr></thead>
        <tbody>${rows.map((r, idx) => `<tr>
          <td><input data-i="${idx}" data-k="d" type="number" min="0" step="0.5" value="${escapeHtml(r.d)}"></td>
          <td><input data-i="${idx}" data-k="seen" type="number" min="0" step="1" value="${escapeHtml(r.seen)}"></td>
          <td><input data-i="${idx}" data-k="actual" type="number" min="0" step="1" value="${escapeHtml(r.actual)}"></td>
        </tr>`).join("")}</tbody>
      </table></div>
      <div class="btn-row"><button class="btn btn-ghost" id="btn-add-row">הוספת שורה</button></div>
      <canvas class="chart" id="res-chart" width="640" height="180"></canvas>
      ${mission.pleiades ? pleiadesBlock() : ""}`;
    }

    app.innerHTML = `<section class="screen glass" style="padding:18px">
      <p class="kicker">משימה ${mission.id} · תצפית</p>
      <h2 class="section-title">מה ראינו?</h2>
      <p class="lead">${escapeHtml(mission.observation.prompt)}</p>
      ${body}
      <div class="field">
        <label for="obs-text">${escapeHtml(mission.observation.textLabel)}</label>
        <textarea id="obs-text">${escapeHtml(obs.text || "")}</textarea>
      </div>
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-back">לשלב האחרון</button>
        <button class="btn" id="btn-save">${escapeHtml(S.saveObservation)}</button>
      </div>
    </section>`;

    app.querySelectorAll(".choice").forEach((btn) => {
      btn.onclick = () => {
        if (type === "yesno-text") ms.observation.yesno = btn.dataset.v;
        else if (btn.dataset.group === "strongest") ms.observation.strongest = btn.dataset.v;
        else ms.observation.choice = btn.dataset.v;
        save();
        renderObserve(mission);
      };
    });
    const text = document.getElementById("obs-text");
    text.oninput = () => {
      ms.observation.text = text.value;
      save();
    };

    if (type === "mass-volume") {
      ["beforeC", "afterC", "beforeM", "afterM"].forEach((k) => {
        document.getElementById(k).oninput = (e) => {
          ms.observation[k] = e.target.value;
          save();
          document.getElementById("mv-live").innerHTML = massVolumeLive(ms.observation);
          animateBars();
        };
      });
      animateBars();
    }

    if (type === "resolution-table") {
      const table = document.getElementById("res-table");
      table.oninput = (e) => {
        const inp = e.target;
        if (!inp.dataset.k) return;
        ms.observation.rows[Number(inp.dataset.i)][inp.dataset.k] = inp.value;
        save();
        drawResChart(ms.observation.rows);
      };
      document.getElementById("btn-add-row").onclick = () => {
        ms.observation.rows.push({ d: "", seen: "", actual: "" });
        save();
        renderObserve(mission);
      };
      drawResChart(ms.observation.rows);
      if (mission.pleiades) bindPleiades();
    }

    document.getElementById("btn-back").onclick = () => {
      state.stepIndex = mission.steps.length - 1;
      go("step");
    };
    document.getElementById("btn-save").onclick = () => {
      ms.observation.text = text.value;
      if (!observationReady(mission, ms.observation)) return;
      ms.observationSaved = true;
      save();
      go("reveal");
    };
  }

  function observationReady(mission, obs) {
    const type = mission.observation.type;
    if (type === "yesno-text") return !!obs.yesno;
    if (type === "choice-text" || type === "skewer-compare" || type === "streams-text") return !!obs.choice;
    if (type === "mass-volume") return obs.beforeC && obs.afterC && obs.beforeM && obs.afterM;
    if (type === "resolution-table") return (obs.rows || []).some((r) => r.d && r.seen && r.actual);
    return true;
  }

  function massVolumeLive(obs) {
    const v1 = sphereVolume(obs.beforeC);
    const v2 = sphereVolume(obs.afterC);
    const pc = pctChange(obs.beforeC, obs.afterC);
    const pv = pctChange(v1, v2);
    const pm = pctChange(obs.beforeM, obs.afterM);
    const maxC = Math.max(Number(obs.beforeC) || 0, Number(obs.afterC) || 0, 1);
    const maxM = Math.max(Number(obs.beforeM) || 0, Number(obs.afterM) || 0, 1);
    const maxV = Math.max(v1, v2, 1);
    return `<div class="bars">
      <div class="bar-row"><span>היקף לפני / אחרי</span>
        <div class="bar-track"><div class="bar-fill" data-w="${((Number(obs.beforeC) || 0) / maxC) * 100}"></div></div>
        <div class="bar-track"><div class="bar-fill gold" data-w="${((Number(obs.afterC) || 0) / maxC) * 100}"></div></div>
      </div>
      <div class="bar-row"><span>מסה לפני / אחרי</span>
        <div class="bar-track"><div class="bar-fill" data-w="${((Number(obs.beforeM) || 0) / maxM) * 100}"></div></div>
        <div class="bar-track"><div class="bar-fill gold" data-w="${((Number(obs.afterM) || 0) / maxM) * 100}"></div></div>
      </div>
      <div class="bar-row"><span>נפח משוער לפני / אחרי</span>
        <div class="bar-track"><div class="bar-fill" data-w="${(v1 / maxV) * 100}"></div></div>
        <div class="bar-track"><div class="bar-fill gold" data-w="${(v2 / maxV) * 100}"></div></div>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat">שינוי בהיקף<b>${pc == null ? "—" : pc.toFixed(1) + "%"}</b></div>
      <div class="stat">שינוי בנפח המשוער<b>${pv == null || !v1 ? "—" : pv.toFixed(1) + "%"}</b></div>
      <div class="stat">שינוי במסה<b>${pm == null ? "—" : pm.toFixed(1) + "%"}</b></div>
      <div class="stat">נפח לפני / אחרי<b>${v1 ? v1.toFixed(0) : "—"} / ${v2 ? v2.toFixed(0) : "—"} סמ״ק</b></div>
    </div>
    <p class="muted">נפח כדור מתוך היקף: V = C³ / (6π²). שימו לב אם המסה כמעט לא השתנתה בזמן שהנפח קטן.</p>`;
  }

  function animateBars() {
    requestAnimationFrame(() => {
      document.querySelectorAll(".bar-fill").forEach((el) => {
        el.style.width = (el.dataset.w || 0) + "%";
      });
    });
  }

  function drawResChart(rows) {
    const canvas = document.getElementById("res-chart");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(120,210,255,0.25)";
    ctx.beginPath();
    ctx.moveTo(36, 12);
    ctx.lineTo(36, h - 24);
    ctx.lineTo(w - 10, h - 24);
    ctx.stroke();
    const pts = (rows || [])
      .map((r) => ({ d: Number(r.d), seen: Number(r.seen), actual: Number(r.actual) }))
      .filter((r) => r.d && (r.seen || r.actual));
    if (!pts.length) return;
    const maxD = Math.max(...pts.map((p) => p.d), 1);
    const maxN = Math.max(...pts.map((p) => Math.max(p.seen || 0, p.actual || 0)), 1);
    const x = (d) => 36 + (d / maxD) * (w - 56);
    const y = (n) => h - 24 - (n / maxN) * (h - 44);
    function line(key, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = x(p.d);
        const py = y(p[key] || 0);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    line("actual", "#f0c14a");
    line("seen", "#3ee0ff");
  }

  function hypothesisLabel(mission, ms) {
    const choice = mission.hypotheses.find((h) => h.id === ms.hypothesisChoice);
    const bits = [];
    if (choice) bits.push(choice.text);
    if (ms.hypothesisText) bits.push(ms.hypothesisText);
    return bits.join(" — ") || "לא נרשמה השערה";
  }

  function renderReveal(mission) {
    header(mission);
    const ms = missionState(mission.id);
    if (!ms.observationSaved && !state.completed[mission.id]) {
      go("observe");
      return;
    }
    app.innerHTML = `<section class="screen glass" style="padding:18px">
      <p class="kicker">משימה ${mission.id} · גילוי</p>
      <h2 class="section-title">${escapeHtml(S.revealTitle)}</h2>
      ${revealVisual(mission)}
      <div class="hyp-card"><strong>${escapeHtml(S.yourHypothesis)}:</strong> ${escapeHtml(hypothesisLabel(mission, ms))}</div>
      <p class="lead">${escapeHtml(mission.reveal.explanation)}</p>
      <div class="space-card"><strong>${escapeHtml(S.spaceLinkTitle)}</strong><p>${escapeHtml(mission.reveal.space)}</p></div>
      ${mission.id === 5 ? `<div class="tip">${escapeHtml(S.stellarium)}</div>${pleiadesBlock()}` : ""}
      <div class="btn-row">
        <button class="btn btn-gold" id="btn-next">לתג ולחוט המקשר</button>
      </div>
    </section>`;
    document.getElementById("btn-next").onclick = () => go("link");
    if (mission.id === 5) bindPleiades();
  }

  function renderLink(mission) {
    header(mission);
    state.completed[mission.id] = true;
    save();
    const next = missionById(mission.id + 1);
    app.innerHTML = `<section class="screen glass" style="padding:18px;text-align:center">
      <p class="kicker">תג חדש</p>
      ${illust(S.badgeArt.src, "🏅", "badge-illust", mission.badge)}
      <h2 class="section-title">${escapeHtml(mission.badge)}</h2>
      <div class="link-card" style="text-align:right">
        <strong>${escapeHtml(S.nextThread)}</strong>
        <p>${escapeHtml(mission.next.text)}</p>
      </div>
      <div class="btn-row" style="justify-content:center">
        <button class="btn btn-ghost" id="btn-map2">למפה</button>
        <button class="btn" id="btn-next">${next ? escapeHtml(S.nextMission) : escapeHtml(S.toFinale)}</button>
      </div>
    </section>`;
    document.getElementById("btn-map2").onclick = () => go("map");
    document.getElementById("btn-next").onclick = () => {
      if (!next) {
        go("finale");
        return;
      }
      state.missionId = next.id;
      if (isUnlocked(next.id)) go("hook");
      else go("unlock");
    };
  }

  function renderUnlock() {
    const targetId = state.missionId;
    const mission = missionById(targetId);
    if (!mission || isUnlocked(targetId)) {
      if (mission && isUnlocked(targetId)) go("hook");
      else go("map");
      return;
    }
    if (!canTryPassword(targetId)) {
      go("map");
      return;
    }
    header(mission);
    topMission.textContent = "משימה נעולה";
    app.innerHTML = `<section class="screen glass lock-card" id="lock-card" style="padding:22px;text-align:center">
      <div class="lock-orb" aria-hidden="true">🔒</div>
      <h2 class="section-title">${escapeHtml(S.lockTitle)}</h2>
      <p class="lead">משימה ${mission.id}: ${escapeHtml(mission.title)}</p>
      <div class="field">
        <label for="unlock-pass">${escapeHtml(S.lockPlaceholder)}</label>
        <input id="unlock-pass" type="text" autocomplete="off" maxlength="40" placeholder="${escapeHtml(S.lockPlaceholder)}">
      </div>
      <p class="lock-error" id="lock-error" hidden>${escapeHtml(S.lockError)}</p>
      <div class="btn-row" style="justify-content:center">
        <button class="btn btn-ghost" id="btn-back">למפה</button>
        <button class="btn btn-gold" id="btn-unlock">${escapeHtml(S.lockButton)}</button>
      </div>
    </section>`;
    const input = document.getElementById("unlock-pass");
    const err = document.getElementById("lock-error");
    async function tryUnlock() {
      const value = input.value.trim();
      const hash = await sha256Hex(value);
      if (hash !== S.unlockHashes[targetId]) {
        err.hidden = false;
        input.focus();
        input.select();
        return;
      }
      err.hidden = true;
      state.passwordUnlocked = state.passwordUnlocked || {};
      state.passwordUnlocked[targetId] = true;
      save();
      const card = document.getElementById("lock-card");
      card.classList.add("is-unlocked");
      card.querySelector(".lock-orb").textContent = "🔓";
      card.querySelector(".section-title").textContent = S.lockSuccess;
      setTimeout(() => go("hook"), 900);
    }
    document.getElementById("btn-back").onclick = () => go("map");
    document.getElementById("btn-unlock").onclick = tryUnlock;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") tryUnlock();
    });
    input.focus();
  }

  function renderFinale() {
    header(null);
    topMission.textContent = S.certificateTitle;
    const date = new Date().toLocaleDateString("he-IL");
    app.innerHTML = `<section class="screen">
      <div class="glass" style="padding:18px;margin-bottom:14px;text-align:center">
        <h2 class="section-title">${escapeHtml(S.finale.title)}</h2>
        <p class="lead">${escapeHtml(S.finale.text)}</p>
        <div class="badge-row">
          ${S.missions.map((m) => `<div class="badge-pill">${illust(S.badgeArt.src, m.emoji, "badge-illust", m.badge)}<div>${escapeHtml(m.badge)}</div></div>`).join("")}
        </div>
      </div>
      <div class="glass certificate" id="cert">
        ${illust(S.badgeArt.src, S.badgeArt.emoji, "badge-illust", S.badgeArt.alt)}
        <div class="kicker">${escapeHtml(S.org)}</div>
        <h2>${escapeHtml(S.certificateTitle)}</h2>
        <p>ניתנת לקבוצה</p>
        <div class="group-name">${escapeHtml(state.groupName)}</div>
        <p>${escapeHtml(S.certificateLine)}</p>
        <p>${escapeHtml(date)}</p>
      </div>
      <div class="btn-row">
        <button class="btn btn-ghost" id="btn-map">למפה</button>
        <button class="btn btn-gold" id="btn-print-cert">${escapeHtml(S.printCertificate)}</button>
      </div>
    </section>`;
    document.getElementById("btn-map").onclick = () => go("map");
    document.getElementById("btn-print-cert").onclick = () => {
      printRoot.hidden = false;
      printRoot.innerHTML = `<div class="print-sheet certificate print-cert">
        <img src="${S.badgeArt.src}" alt="" style="width:120px;height:120px;object-fit:contain;background:#0b1430;border-radius:50%">
        <p>${escapeHtml(S.org)}</p>
        <h1>${escapeHtml(S.certificateTitle)}</h1>
        <p>ניתנת לקבוצה</p>
        <h2>${escapeHtml(state.groupName)}</h2>
        <p>${escapeHtml(S.certificateLine)}</p>
        <p>${escapeHtml(date)}</p>
      </div>`;
      document.body.classList.add("print-mode");
      window.print();
      setTimeout(() => {
        document.body.classList.remove("print-mode");
        printRoot.hidden = true;
      }, 300);
    };
  }

  function pleiadesBlock() {
    return `<div class="pleiades-wrap">
      <h3>סימולציית הפליאדות</h3>
      <p class="muted">הזיזו את המחוון או צבטו כדי להגדיל את כוח הטלסקופ. בעין רואים כ־6–7 כוכבים בהירים; בהגדלה מתגלים עשרות.</p>
      <canvas class="pleiades" id="pleiades" width="700" height="360"></canvas>
      <div class="slider-row">
        <label for="zoom">כוח טלסקופ / זום: <span id="zoom-label">עין בלתי מזוינת</span></label>
        <input id="zoom" type="range" min="1" max="10" step="0.1" value="${pleiadesZoom}">
        <div class="muted" id="star-count"></div>
      </div>
    </div>`;
  }

  const PLEIADES = (function () {
    const bright = [
      { x: 0.50, y: 0.48, m: 2.9, n: "אלקיונה" },
      { x: 0.62, y: 0.58, m: 3.6, n: "אטלס" },
      { x: 0.38, y: 0.42, m: 3.7, n: "אלקטרה" },
      { x: 0.46, y: 0.36, m: 3.9, n: "מאיה" },
      { x: 0.42, y: 0.56, m: 4.1, n: "מרופה" },
      { x: 0.40, y: 0.30, m: 4.3, n: "טייגטה" },
      { x: 0.66, y: 0.62, m: 5.0, n: "פליונה" }
    ];
    const faint = [];
    let seed = 19;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    for (let i = 0; i < 70; i++) {
      faint.push({
        x: 0.28 + rnd() * 0.46,
        y: 0.22 + rnd() * 0.56,
        m: 5.4 + rnd() * 4.2
      });
    }
    return bright.concat(faint);
  })();

  function bindPleiades() {
    const canvas = document.getElementById("pleiades");
    const slider = document.getElementById("zoom");
    if (!canvas || !slider) return;
    const draw = () => drawPleiades(canvas, pleiadesZoom);
    slider.oninput = () => {
      pleiadesZoom = Number(slider.value);
      draw();
    };
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      pleiadesZoom = Math.min(10, Math.max(1, pleiadesZoom + (e.deltaY < 0 ? 0.3 : -0.3)));
      slider.value = String(pleiadesZoom);
      draw();
    }, { passive: false });
    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        pinchStart = touchDist(e.touches);
        pinchZoom = pleiadesZoom;
      }
    }, { passive: true });
    canvas.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && pinchStart) {
        e.preventDefault();
        const scale = touchDist(e.touches) / pinchStart;
        pleiadesZoom = Math.min(10, Math.max(1, pinchZoom * scale));
        slider.value = String(pleiadesZoom);
        draw();
      }
    }, { passive: false });
    draw();
  }

  function touchDist(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  function drawPleiades(canvas, zoom) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#02040c";
    ctx.fillRect(0, 0, w, h);
    const limit = 4.6 + (zoom - 1) * 0.55;
    let visible = 0;
    PLEIADES.forEach((s) => {
      if (s.m > limit) return;
      visible += 1;
      const x = s.x * w;
      const y = s.y * h;
      const r = Math.max(0.7, (6.2 - s.m) * (0.55 + zoom * 0.08));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.4, "rgba(180,230,255,0.7)");
      g.addColorStop(1, "rgba(180,230,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3, 0, Math.PI * 2);
      ctx.fill();
    });
    const label = document.getElementById("zoom-label");
    const count = document.getElementById("star-count");
    if (label) label.textContent = zoom < 1.6 ? "עין בלתי מזוינת" : "הגדלה ×" + zoom.toFixed(1);
    if (count) count.textContent = "כוכבים שנראים כעת: " + visible;
  }

  function render() {
    const screen = state.screen;
    const mission = missionById(state.missionId) || S.missions[0];
    if (screen === "opening") return renderOpening();
    if (!state.groupName) return renderOpening();
    if (screen === "map") return renderMap();
    if (screen === "finale") return renderFinale();
    if (screen === "unlock") return renderUnlock();
    if (!isUnlocked(mission.id) && screen !== "map") return renderMap();
    if (screen === "hook") return renderHook(mission);
    if (screen === "hypothesis") return renderHypothesis(mission);
    if (screen === "materials") return renderMaterials(mission);
    if (screen === "step") return renderStep(mission);
    if (screen === "observe") return renderObserve(mission);
    if (screen === "reveal") return renderReveal(mission);
    if (screen === "link") return renderLink(mission);
    renderMap();
  }

  document.getElementById("btn-map").onclick = () => {
    if (state.groupName) go("map");
  };

  footer.addEventListener("click", () => {
    const now = Date.now();
    footerTaps = footerTaps.filter((t) => now - t < 2500);
    footerTaps.push(now);
    if (footerTaps.length >= 7) {
      footerTaps = [];
      if (confirm(S.resetConfirm)) {
        localStorage.removeItem(KEY);
        state = defaultState();
        render();
      }
    }
  });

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
  if (state.groupName && state.screen === "opening") state.screen = "map";
  render();
})();
