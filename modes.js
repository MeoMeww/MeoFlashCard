/* MeoCards — Chế độ học & trò chơi (hộp "Select Study Mode")
 * Phụ thuộc app.js (window.MeoCards). Route: #/set/:id/mode/:name
 */
(() => {
  "use strict";
  const M = window.MeoCards;
  const { Store, plainText, clozeTexts, esc, shuffle, toast, lsGet, lsSet, now, openDialog, usable, markUsed, $, $$ } = M;

  /* ===================== Tiện ích ===================== */
  const DAY = 86400000;
  const termText = (c) => plainText(c.term);
  const answerOf = (c) => {
    if (c.mc) { const ok = c.choices.filter((x) => x.correct && plainText(x.html)); return ok.map((x) => plainText(x.html)).join(" / "); }
    return plainText(c.definition) || clozeTexts(c.term).join(", ");
  };
  const answerHtml = (c) => {
    if (c.mc) return c.choices.filter((x) => x.correct && plainText(x.html)).map((x) => "✓ " + M.renderRich(x.html)).join("<br>");
    return M.renderRich(c.definition) || `<span class="cloze-reveal">${esc(clozeTexts(c.term).join(", "))}</span>`;
  };
  const promptHtml = (c) => M.renderRich(c.term, "hide");
  const norm = (s) => String(s || "").toLowerCase().normalize("NFC").replace(/[‘’“”]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
  const base = (ch) => ch.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  const isLetter = (ch) => /\p{L}/u.test(ch);
  const sameAnswer = (input, expected) => {
    const a = norm(input);
    if (!a) return false;
    const alts = String(expected).split(/\s*[\/;|]\s*|\s*,\s*/).map(norm).filter(Boolean);
    return a === norm(expected) || alts.includes(a);
  };
  const hasAnswer = (c) => !!answerOf(c);
  const mark = (set, c, ok) => Store.setProgress(set.id, c.id, ok ? "know" : "learning");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  /* ===================== Study focus (bộ lọc) ===================== */
  const FOCUS = [
    { id: "all", label: "All cards", fn: () => true },
    { id: "hard", label: "Struggling / Hard", fn: (c, p) => p[c.id]?.s === "learning" },
    { id: "new", label: "New / Unseen", fn: (c, p) => !p[c.id] },
    { id: "recent", label: "Recent (7d)", fn: (c, p, set) => (c.createdAt || set.createdAt || 0) > now() - 7 * DAY },
  ];
  const getFocus = () => lsGet("mc-focus", "all");
  const focusFilter = (set, id = getFocus()) => {
    const f = FOCUS.find((x) => x.id === id) || FOCUS[0];
    const p = Store.progress(set.id);
    return (c) => f.fn(c, p, set);
  };
  const focusCards = (set, id) => set.cards.filter(usable).filter(focusFilter(set, id));

  /* ===================== Danh sách chế độ ===================== */
  const STUDY = [
    { id: "flashcards", icon: "🗂", name: "Flashcards", desc: "Lật thẻ cổ điển, đánh dấu đã thuộc / chưa thuộc." },
    { id: "mc", icon: "☑", name: "Multiple Choice", desc: "Trả lời trắc nghiệm để kiểm tra nhanh." },
    { id: "writing", icon: "✎", name: "Writing", desc: "Gõ câu trả lời để nhớ lâu hơn." },
    { id: "match", icon: "☰", name: "Match List", desc: "Ghép thuật ngữ với định nghĩa trong danh sách." },
    { id: "audio", icon: "🎧", name: "Audio Review", desc: "Nghe thuật ngữ rồi mở đáp án — luyện không cần nhìn." },
    { id: "player", icon: "🎙", name: "Trình phát âm thanh", desc: "Nghe liên tục thẻ của bạn như podcast — chỉnh tốc độ, khoảng nghỉ, nghe nhiều bộ." },
  ];
  // Các chế độ ẩn khỏi danh sách nhưng vẫn mở được qua đường dẫn #/set/:id/mode/:name
  const HIDDEN = [
    { id: "drawing", icon: "🖌", name: "Drawing", desc: "" },
    { id: "custom", icon: "📋", name: "Custom Quiz", desc: "" },
  ];
  const GAME = [
    { id: "salad", icon: "A", name: "Word Salad", desc: "Sắp xếp lại các chữ cái bị xáo trộn thành thuật ngữ đúng." },
    { id: "hangman", icon: "⌨", name: "Hangman", desc: "Đoán từng chữ cái của thuật ngữ trước khi hết mạng." },
    { id: "ring", icon: "🔤", name: "Alphabet Ring", desc: "Đoán thuật ngữ theo chữ cái đầu và gợi ý." },
    { id: "attack", icon: "⏱", name: "Time Attack", desc: "Đua với đồng hồ: ghép càng nhiều thuật ngữ – định nghĩa càng tốt." },
  ];
  const ALL = [...STUDY, ...GAME, ...HIDDEN];

  /* ===================== Zen mode ===================== */
  const zenOn = () => !!lsGet("mc-zen", false);
  function applyZen(on) {
    lsSet("mc-zen", on);
    document.body.classList.toggle("zen", on);
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch {}
  }

  /* ===================== Hộp chọn chế độ ===================== */
  function openModeDialog(set) {
    let tab = lsGet("mc-mode-tab", "study");
    let focus = getFocus();
    const list = (arr) => arr.map((m) => `<button class="mode-row" value="mode:${m.id}">
        <span class="mode-ico">${m.icon}</span>
        <span class="mode-txt"><b>${m.name}</b><small>${m.desc}</small></span>
        <span class="mode-arrow">›</span></button>`).join("");
    openDialog(
      `<div class="mode-dialog">
        <div class="row" style="justify-content:space-between"><h2>Select Study Mode</h2><button class="btn small" value="cancel" type="submit">✕</button></div>
        <label class="zen-row"><span>⛶ Zen mode</span><span class="switch"><input type="checkbox" name="zen" ${zenOn() ? "checked" : ""}><span class="slider"></span></span></label>
        <div class="seg seg-wide" id="modeTabs">
          <button type="button" data-t="study" class="${tab === "study" ? "on" : ""}">Study Modes</button>
          <button type="button" data-t="game" class="${tab === "game" ? "on" : ""}">Game Modes</button>
        </div>
        <div class="focus-box">
          <div class="row" style="justify-content:space-between"><b>Study focus</b><span class="chip" id="focusCount"></span></div>
          <div class="row" id="focusChips">${FOCUS.map((f) => `<button type="button" class="focus-chip ${f.id === focus ? "on" : ""}" data-f="${f.id}">${f.label}${f.id === focus ? " ✓" : ""}</button>`).join("")}</div>
        </div>
        <div class="mode-list" id="modeList"></div>
      </div>`,
      (form, action) => {
        if (!action || !action.startsWith("mode:")) return false;
        applyZen(form.zen.checked);
        lsSet("mc-focus", focus);
        lsSet("mc-mode-tab", tab);
        const id = action.slice(5);
        if (!focusCards(set, focus).length) { toast("Không có thẻ nào khớp bộ lọc Study focus"); return false; }
        location.hash = `#/set/${set.id}/mode/${id}`;
      }
    );
    const form = $("#dialogForm");
    $("#dialog").classList.add("tall");
    $("#dialog").addEventListener("close", () => $("#dialog").classList.remove("tall"), { once: true });
    const drawList = () => { $("#modeList", form).innerHTML = list(tab === "study" ? STUDY : GAME); };
    const drawCount = () => { const n = focusCards(set, focus).length; $("#focusCount", form).textContent = `${n} ${n === 1 ? "card" : "cards"}`; };
    $("#modeTabs", form).onclick = (e) => {
      const b = e.target.closest("button[data-t]"); if (!b) return;
      tab = b.dataset.t; $$("#modeTabs button", form).forEach((x) => x.classList.toggle("on", x === b)); drawList();
    };
    $("#focusChips", form).onclick = (e) => {
      const b = e.target.closest("button[data-f]"); if (!b) return;
      focus = b.dataset.f;
      $$("#focusChips button", form).forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.textContent = FOCUS.find((f) => f.id === x.dataset.f).label + (on ? " ✓" : ""); });
      drawCount();
    };
    drawList(); drawCount();
  }
  // Mọi nút có data-modes="<setId>" đều mở hộp chọn chế độ
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-modes]");
    if (!b) return;
    e.preventDefault();
    const set = Store.get(b.dataset.modes);
    if (set) openModeDialog(set);
  });

  /* ===================== Khung chung cho một chế độ ===================== */
  function open(app, set, id) {
    const mode = ALL.find((m) => m.id === id);
    if (!mode) { location.hash = "#/"; return; }
    document.body.classList.toggle("zen", zenOn());
    const filter = focusFilter(set);
    if (id === "flashcards") return M.viewStudy(app, set, filter);
    if (id === "mc") return M.viewQuiz(app, set, null, filter);
    markUsed(set);
    app.classList.add("mode-wide");
    const cards = shuffle(set.cards.filter(usable).filter(filter));
    app.innerHTML = `
      <div class="mode-head">
        <a class="back-btn" href="#/" title="Về thư viện">←</a>
        <div class="mode-head-title"><div class="mode-name">${mode.icon} ${mode.name}</div><div class="mode-set">${esc(set.title || "(Chưa đặt tên)")}</div></div>
        <div class="mode-head-right">
          <div class="mode-progress"><div id="barText">${cards.length} cards</div><div class="progress"><div id="bar"></div></div></div>
          <a class="icon-btn" href="#/set/${set.id}/edit" title="Sửa bộ thẻ">✎</a>
          ${zenOn() ? `<button class="icon-btn" id="btnZenOff" title="Thoát Zen mode">⛶</button>` : ""}
          <button class="icon-btn" data-modes="${set.id}" title="Đổi chế độ">⚙</button>
        </div>
      </div>
      <div id="stage"></div>`;
    if ($("#btnZenOff")) $("#btnZenOff").onclick = () => { applyZen(false); open(app, set, id); };
    const ctx = {
      set, cards, mode, app,
      stage: $("#stage"),
      bar: (i, n) => { const b = $("#bar"), t = $("#barText"); if (b) b.style.width = (n ? (i / n) * 100 : 0) + "%"; if (t) t.textContent = n ? `${Math.min(i + 1, n)} / ${n} cards` : ""; },
      mark: (c, ok) => mark(set, c, ok),
      restart: () => open(app, set, id),
      timers: [],
      after(fn, ms) { const t = setTimeout(fn, ms); this.timers.push(t); return t; },
      every(fn, ms) { const t = setInterval(fn, ms); this.timers.push(t); return t; },
      onKey: null,
    };
    const keyHandler = (e) => {
      if (!ctx.onKey) return;
      // chặn hành vi mặc định của Enter (bấm nút đang focus) để không "nhảy 2 bước" trong cùng một lần bấm
      if (e.key === "Enter" && !(e.shiftKey && e.target.closest("textarea"))) e.preventDefault();
      ctx.onKey(e);
    };
    document.addEventListener("keydown", keyHandler);
    M.setCleanup(() => {
      document.removeEventListener("keydown", keyHandler);
      ctx.timers.forEach(clearInterval);
      if (window.speechSynthesis) speechSynthesis.cancel();
      VI_AI.stop();
      if (ctx.onCleanup) ctx.onCleanup();
    });
    if (!cards.length) { empty(ctx, "Không có thẻ nào khớp bộ lọc Study focus."); return; }
    MODES[id](ctx);
  }
  function empty(ctx, msg) {
    ctx.stage.innerHTML = `<div class="empty"><div class="big">🧩</div><p>${esc(msg)}</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-modes="${ctx.set.id}">Chọn chế độ khác</button><a class="btn" href="#/set/${ctx.set.id}/edit">Sửa bộ thẻ</a></div></div>`;
  }
  function result(ctx, { score, total, label = "correct", extra = "", wrong = [] }) {
    ctx.bar(1, 1);
    ctx.onKey = null;
    ctx.stage.innerHTML = `<div class="result-box">${total ? M.praiseHtml(pct(score, total), ctx.set.id + ":" + ctx.mode.id) : ""}<div class="score">${total ? pct(score, total) + "%" : score}</div>
      <p>${total ? `${score}/${total} ${label}` : label}</p>${extra}
      <div class="row" style="justify-content:center">
        <button class="btn primary" id="again">Play again</button>
        <button class="btn" data-modes="${ctx.set.id}">Other modes</button>
        <a class="btn" href="#/">Library</a></div></div>`;
    $("#again").onclick = ctx.restart;
    if (wrong.length) {
      const el = document.createElement("div");
      el.className = "wrong-list";
      el.innerHTML = `<div class="field-label" style="margin:14px 0 6px">Needs review (${wrong.length})</div>` +
        wrong.map((c) => `<div class="wrong-item"><div class="rich">${M.renderRich(c.term)}</div><div class="rich muted">${answerHtml(c)}</div></div>`).join("");
      $(".result-box").append(el);
    }
  }
  // Bảng "đáp án" + nút tiếp — dùng chung
  const feedback = (ok, c, note = "") => {
    setTimeout(() => fillIPA(c), 0);
    return `<div class="fb ${ok ? "ok" : "bad"}">
      <b>${ok ? "✓ Chính xác!" : "✗ Chưa đúng"}</b> ${note}
      <div class="rich" style="margin-top:6px">${answerHtml(c)}</div>
      <div class="ipa" id="ipaBox"></div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary" id="nextBtn">Tiếp → <small>(Enter)</small></button></div></div>`;
  };

  /* ===================== Phiên âm (IPA) — Free Dictionary API, có cache ===================== */
  const IPA_CACHE_KEY = "mc-ipa-cache";
  const ipaCache = lsGet(IPA_CACHE_KEY, {});
  const saveIpaCache = () => { const keys = Object.keys(ipaCache); if (keys.length > 2000) keys.slice(0, 500).forEach((k) => delete ipaCache[k]); lsSet(IPA_CACHE_KEY, ipaCache); };
  // Mặt nào của thẻ là tiếng Anh (chỉ chữ Latin không dấu) thì tra phiên âm mặt đó, ưu tiên mặt đáp án
  const englishSide = (c) => {
    const isEn = (t) => /^[A-Za-z][A-Za-z' .-]{0,60}$/.test(t) && !/\s(và|là|của|một|những|sự)\s/i.test(t);
    const a = answerOf(c).split(/\s*\/\s*/)[0].trim(), t = termText(c).trim();
    return isEn(a) ? a : isEn(t) ? t : "";
  };
  async function lookupWord(w) {
    const key = w.toLowerCase();
    if (ipaCache[key] !== undefined) return ipaCache[key];
    let res = null;
    try {
      const r = await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(key));
      if (r.ok) {
        const j = await r.json();
        const ph = (j[0]?.phonetics || []);
        const text = (ph.find((p) => p.text && p.audio) || ph.find((p) => p.text) || {}).text || j[0]?.phonetic || "";
        const audio = (ph.find((p) => p.audio) || {}).audio || "";
        res = { text, audio };
      } else if (r.status === 404) res = { text: "", audio: "" };
    } catch { return null; } // lỗi mạng: không cache
    if (res) { ipaCache[key] = res; saveIpaCache(); }
    return res;
  }
  // Từ điển thường không có phiên âm cho dạng số nhiều / chia động từ → thử dạng gốc
  const baseForms = (w) => {
    const out = [];
    const l = w.toLowerCase();
    if (/ies$/.test(l)) out.push(l.replace(/ies$/, "y"));
    if (/(ches|shes|xes|sses|zes)$/.test(l)) out.push(l.replace(/es$/, ""));
    if (/es$/.test(l)) out.push(l.replace(/es$/, "e"), l.replace(/es$/, ""));
    if (/s$/.test(l) && !/ss$/.test(l)) out.push(l.replace(/s$/, ""));
    if (/ing$/.test(l)) out.push(l.replace(/ing$/, ""), l.replace(/ing$/, "e"));
    if (/ed$/.test(l)) out.push(l.replace(/ed$/, ""), l.replace(/d$/, ""));
    return [...new Set(out)].filter((x) => x.length >= 3 && x !== l);
  };
  async function lookupWithBase(w) {
    const r = await lookupWord(w);
    if (r && r.text) return r;
    for (const b of baseForms(w)) {
      const rb = await lookupWord(b);
      if (rb && rb.text) return { text: rb.text, audio: rb.audio, note: `(gốc: ${b})` };
    }
    return r;
  }
  async function getIPA(phrase) {
    const words = phrase.split(/\s+/).filter(Boolean);
    if (words.length === 1) return lookupWithBase(phrase);
    const whole = await lookupWord(phrase);
    if (whole && whole.text) return whole;
    if (words.length > 5) return whole;
    const parts = await Promise.all(words.map(lookupWithBase));
    if (parts.some((p) => !p || !p.text)) return whole;
    return { text: "/" + parts.map((p) => p.text.replace(/^\/|\/$/g, "")).join(" ") + "/", audio: "", note: parts.some((p) => p.note) ? "(ghép từng từ)" : "" };
  }
  async function fillIPA(c) {
    const box = document.getElementById("ipaBox");
    if (!box) return;
    const word = englishSide(c);
    if (!word) return;
    box.innerHTML = `<span class="muted" style="font-size:14px">đang tra phiên âm…</span>`;
    const r = await getIPA(word);
    const el = document.getElementById("ipaBox");
    if (!el || el !== box) return;
    // không có phiên âm → vẫn cho nút nghe (giọng máy)
    box.innerHTML = `<span class="ipa-word">${esc(word)}</span> ${r && r.text ? `<span class="ipa-text">${esc(r.text)}</span>` : ""} ${r && r.note ? `<span class="muted" style="font-size:13px">${esc(r.note)}</span>` : ""} <button type="button" class="btn small" id="ipaPlay" title="Nghe phát âm">🔊 Nghe</button>`;
    document.getElementById("ipaPlay").onclick = () => {
      if (r && r.audio) { new Audio(r.audio).play().catch(() => speakEn(word)); } else speakEn(word);
    };
  }
  const speakEn = (t) => { if (!window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "en-US"; u.rate = 0.9; speechSynthesis.speak(u); };
  const bindNext = (ctx, fn) => { $("#nextBtn").onclick = fn; $("#nextBtn").focus(); ctx.onKey = (e) => { if (e.key === "Enter") { e.preventDefault(); fn(); } }; };

  /* ===================== Các dạng câu hỏi (dùng lại trong Writing & Custom Quiz) ===================== */
  // Mỗi hàm render 1 câu vào `el`, trả Promise<boolean> đúng/sai. opts.timeLimit (giây, 0 = không)
  function withTimer(ctx, el, seconds, onExpire) {
    if (!seconds) return () => {};
    let left = seconds;
    const t = document.createElement("div");
    t.className = "qtimer";
    el.prepend(t);
    const draw = () => { t.textContent = `⏱ ${left}s`; t.classList.toggle("warn", left <= 5); };
    draw();
    const iv = ctx.every(() => { left--; draw(); if (left <= 0) { clearInterval(iv); onExpire(); } }, 1000);
    return () => clearInterval(iv);
  }
  // Khung 2 cột kiểu Flashcards World: trái = thẻ câu hỏi, phải = phần trả lời
  const twoCol = (c, side, label = "Question · Term") => `<div class="w2 quiz-q">
      <div class="w2-card"><div class="w2-label">${label}</div><div class="prompt rich">${promptHtml(c)}</div></div>
      <div class="w2-side">${side}<div id="after"></div></div></div>`;
  function qWriting(ctx, el, c, opts = {}) {
    return new Promise((resolve) => {
      el.innerHTML = twoCol(c, `<div class="w2-title">Your answer:</div>
        <textarea class="text w2-input" id="ans" rows="3" placeholder="Type your answer here..." autocomplete="off"></textarea>
        <button class="btn primary w2-submit" id="chk">Submit →</button>
        <button class="btn w2-giveup" id="giveup">Không biết — hiện đáp án</button>
        <div class="hint">Enter để kiểm tra · Shift + Enter xuống dòng</div>`);
      const inp = $("#ans", el); inp.focus();
      let done = false;
      const finish = (ok, note) => {
        if (done) return; done = true; stop();
        inp.disabled = true; $("#chk", el).disabled = true; $("#giveup", el).disabled = true;
        $("#after", el).innerHTML = feedback(ok, c, note);
        bindNext(ctx, () => resolve(ok));
      };
      const stop = withTimer(ctx, $(".w2-side", el), opts.timeLimit, () => finish(false, "(hết giờ)"));
      $("#chk", el).onclick = () => finish(sameAnswer(inp.value, answerOf(c)), inp.value.trim() ? `Bạn trả lời: <i>${esc(inp.value.trim())}</i>` : "");
      $("#giveup", el).onclick = () => finish(false);
      ctx.onKey = (e) => { if (e.key === "Enter" && !e.shiftKey && !done) { e.preventDefault(); $("#chk", el).click(); } };
    });
  }
  function mcOptions(ctx, c) {
    if (c.mc) {
      const opts = c.choices.filter((x) => plainText(x.html));
      return opts.length >= 2 && opts.some((x) => x.correct) ? shuffle(opts.map((x) => ({ html: M.renderRich(x.html), correct: x.correct }))) : null;
    }
    const ans = answerOf(c);
    if (!ans) return null;
    const seen = new Set([norm(ans)]);
    const d = [];
    for (const o of shuffle(ctx.set.cards.filter(usable))) {
      if (o === c || o.mc) continue;
      const a = answerOf(o); const k = norm(a);
      if (!k || seen.has(k)) continue;
      seen.add(k); d.push({ html: answerHtml(o), correct: false });
      if (d.length >= 3) break;
    }
    if (!d.length) return null;
    return shuffle([{ html: answerHtml(c), correct: true }, ...d]);
  }
  function qMC(ctx, el, c, opts = {}) {
    return new Promise((resolve) => {
      const options = opts.options || mcOptions(ctx, c);
      if (!options) return qWriting(ctx, el, c, opts).then(resolve);
      el.innerHTML = twoCol(c, `<div class="w2-title">Chọn đáp án đúng:</div>
        <div class="quiz-options">${options.map((o, k) => `<button class="quiz-opt rich" data-k="${k}"><b>${k + 1}.</b> ${o.html}</button>`).join("")}</div>`);
      let done = false;
      const finish = (k, note) => {
        if (done) return; done = true; stop();
        const ok = k >= 0 && options[k].correct;
        $$(".quiz-opt", el).forEach((b, j) => { b.disabled = true; if (options[j].correct) b.classList.add("correct"); else if (j === k) b.classList.add("wrong"); });
        $("#after", el).innerHTML = feedback(ok, c, note);
        bindNext(ctx, () => resolve(ok));
      };
      const stop = withTimer(ctx, $(".w2-side", el), opts.timeLimit, () => finish(-1, "(hết giờ)"));
      $$(".quiz-opt", el).forEach((b) => (b.onclick = () => finish(+b.dataset.k)));
      ctx.onKey = (e) => { const n = parseInt(e.key, 10); if (!done && n >= 1 && n <= options.length) finish(n - 1); };
    });
  }
  function qTrueFalse(ctx, el, c, opts = {}) {
    return new Promise((resolve) => {
      const pool = ctx.set.cards.filter((o) => o !== c && usable(o) && hasAnswer(o) && norm(answerOf(o)) !== norm(answerOf(c)));
      const truth = !pool.length || Math.random() < 0.5;
      const shown = truth ? c : pool[Math.floor(Math.random() * pool.length)];
      el.innerHTML = twoCol(c, `<div class="w2-title">Đúng hay sai?</div>
        <div class="tf-def rich">= ${answerHtml(shown)}</div>
        <div class="row" style="margin-top:14px"><button class="btn primary" id="tfT" style="flex:1;justify-content:center">✓ Đúng <small>(1)</small></button><button class="btn" id="tfF" style="flex:1;justify-content:center">✗ Sai <small>(2)</small></button></div>`);
      let done = false;
      const finish = (ans, note) => {
        if (done) return; done = true; stop();
        const ok = ans === truth;
        $("#tfT", el).disabled = $("#tfF", el).disabled = true;
        $("#after", el).innerHTML = feedback(ok, c, note || (truth ? "" : "Định nghĩa đó thuộc thẻ khác."));
        bindNext(ctx, () => resolve(ok));
      };
      const stop = withTimer(ctx, $(".w2-side", el), opts.timeLimit, () => finish(null, "(hết giờ)"));
      $("#tfT", el).onclick = () => finish(true);
      $("#tfF", el).onclick = () => finish(false);
      ctx.onKey = (e) => { if (done) return; if (e.key === "1") finish(true); if (e.key === "2") finish(false); };
    });
  }

  // Chạy tuần tự một danh sách câu hỏi [{card, type}] rồi hiện kết quả
  async function runQuestions(ctx, list, opts = {}) {
    let score = 0; const wrong = [];
    for (let i = 0; i < list.length; i++) {
      ctx.bar(i, list.length);
      const { card, type } = list[i];
      const el = document.createElement("div");
      ctx.stage.innerHTML = "";
      ctx.stage.append(el);
      const fn = type === "mc" ? qMC : type === "tf" ? qTrueFalse : qWriting;
      const ok = await fn(ctx, el, card, opts);
      if (!ctx.stage.isConnected) return; // người dùng đã rời trang
      ctx.mark(card, ok);
      if (ok) score++; else wrong.push(card);
    }
    result(ctx, { score, total: list.length, wrong });
  }

  /* ===================== MODES ===================== */
  const MODES = {};

  // --- Writing ---
  MODES.writing = (ctx) => {
    ctx.stage.classList.add("big-q");
    const list = ctx.cards.filter(hasAnswer).map((card) => ({ card, type: "writing" }));
    if (!list.length) return empty(ctx, "Thẻ cần có Definition (hoặc ô trống [...]) để luyện viết.");
    runQuestions(ctx, list);
  };

  // --- Custom Quiz ---
  MODES.custom = (ctx) => {
    ctx.stage.classList.add("big-q");
    const pool = ctx.cards.filter(hasAnswer);
    if (pool.length < 1) return empty(ctx, "Cần thẻ có Definition để tạo bài kiểm tra.");
    const prev = lsGet("mc-custom", { n: 10, t: 0, mc: true, w: true, tf: true });
    openDialog(
      `<h2>📋 Custom Quiz</h2>
      <label class="field-label">Số câu hỏi (tối đa ${pool.length})</label>
      <input class="text" type="number" name="n" min="1" max="${pool.length}" value="${Math.min(prev.n, pool.length)}">
      <label class="field-label">Thời gian mỗi câu (giây, 0 = không giới hạn)</label>
      <input class="text" type="number" name="t" min="0" max="300" value="${prev.t}">
      <label class="field-label">Dạng câu hỏi</label>
      <label class="row"><input type="checkbox" name="mc" ${prev.mc ? "checked" : ""}> Trắc nghiệm</label>
      <label class="row"><input type="checkbox" name="w" ${prev.w ? "checked" : ""}> Gõ câu trả lời</label>
      <label class="row"><input type="checkbox" name="tf" ${prev.tf ? "checked" : ""}> Đúng / Sai</label>
      <div class="actions"><button class="btn" value="cancel">Huỷ</button><button class="btn primary" value="ok">Bắt đầu</button></div>`,
      (form) => {
        const types = ["mc", "w", "tf"].filter((k) => form[k].checked);
        if (!types.length) { toast("Chọn ít nhất một dạng câu hỏi"); return false; }
        const cfg = { n: Math.max(1, Math.min(pool.length, +form.n.value || 10)), t: Math.max(0, +form.t.value || 0), mc: form.mc.checked, w: form.w.checked, tf: form.tf.checked };
        lsSet("mc-custom", cfg);
        const map = { mc: "mc", w: "writing", tf: "tf" };
        const list = shuffle(pool).slice(0, cfg.n).map((card) => ({ card, type: map[types[Math.floor(Math.random() * types.length)]] }));
        runQuestions(ctx, list, { timeLimit: cfg.t });
      }
    ).then((v) => { if (!v) location.hash = `#/set/${ctx.set.id}/edit`; });
  };

  // --- Match List ---
  MODES.match = (ctx) => {
    const cards = ctx.cards.filter(hasAnswer);
    if (cards.length < 2) return empty(ctx, "Cần ít nhất 2 thẻ có Definition.");
    const ROUND = 6;
    let i = 0, mistakes = 0, matched = 0;
    const t0 = now();
    const wrongSet = new Set();
    const round = () => {
      const group = cards.slice(i, i + ROUND);
      if (!group.length) {
        const secs = Math.round((now() - t0) / 1000);
        return result(ctx, { score: cards.length - wrongSet.size, total: cards.length, label: "pairs matched on first try", extra: `<p class="muted">⏱ ${secs}s · ${mistakes} mistake${mistakes === 1 ? "" : "s"}</p>`, wrong: cards.filter((c) => wrongSet.has(c.id)) });
      }
      ctx.bar(i, cards.length);
      const left = shuffle(group), right = shuffle(group);
      ctx.stage.innerHTML = `<div class="muted" style="font-size:13px;margin-bottom:8px">Ghép ${group.length} cặp · ${i + group.length}/${cards.length}</div>
        <div class="match-grid">
          <div class="match-col">${left.map((c) => `<button class="match-item rich" data-side="t" data-id="${c.id}">${promptHtml(c)}</button>`).join("")}</div>
          <div class="match-col">${right.map((c) => `<button class="match-item rich" data-side="d" data-id="${c.id}">${answerHtml(c)}</button>`).join("")}</div>
        </div>`;
      let sel = null, doneIn = 0;
      ctx.stage.onclick = (e) => {
        const b = e.target.closest(".match-item"); if (!b || b.classList.contains("done")) return;
        if (sel && sel.dataset.side === b.dataset.side) { sel.classList.remove("sel"); sel = b; b.classList.add("sel"); return; }
        if (!sel) { sel = b; b.classList.add("sel"); return; }
        const a = sel; sel = null; a.classList.remove("sel");
        if (a.dataset.id === b.dataset.id) {
          a.classList.add("done"); b.classList.add("done");
          const c = group.find((x) => x.id === a.dataset.id); matched++; doneIn++;
          if (!wrongSet.has(c.id)) ctx.mark(c, true);
          if (doneIn === group.length) { i += group.length; ctx.after(round, 500); }
        } else {
          mistakes++;
          [a, b].forEach((x) => { x.classList.add("bad"); ctx.after(() => x.classList.remove("bad"), 500); });
          const c1 = group.find((x) => x.id === a.dataset.id), c2 = group.find((x) => x.id === b.dataset.id);
          [c1, c2].forEach((c) => { if (!wrongSet.has(c.id)) { wrongSet.add(c.id); ctx.mark(c, false); } });
        }
      };
    };
    round();
  };

  // --- Drawing ---
  MODES.drawing = (ctx) => {
    let i = 0, score = 0; const wrong = [];
    const show = () => {
      if (i >= ctx.cards.length) return result(ctx, { score, total: ctx.cards.length, label: "cards marked correct", wrong });
      const c = ctx.cards[i];
      ctx.bar(i, ctx.cards.length);
      ctx.stage.innerHTML = `<div class="quiz-q"><div class="muted" style="font-size:13px;margin-bottom:8px">Thẻ ${i + 1}/${ctx.cards.length} · Vẽ câu trả lời rồi so với đáp án</div>
        <div class="prompt rich">${promptHtml(c)}</div>
        <canvas id="pad" class="pad"></canvas>
        <div class="row" style="margin-top:10px"><button class="btn" id="clr">🧹 Xoá</button><span class="row" style="font-size:13px">Nét: <input type="range" id="pen" min="2" max="14" value="4"></span><button class="btn primary" id="reveal" style="margin-left:auto">Hiện đáp án</button></div>
        <div id="after"></div></div>`;
      const cv = $("#pad"), cx = cv.getContext("2d");
      const fit = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = 280 * devicePixelRatio; cx.scale(devicePixelRatio, devicePixelRatio); cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#1f2430"; };
      fit();
      let drawing = false, last = null;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      cv.onpointerdown = (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = (e) => { if (!drawing) return; const p = pos(e); cx.lineWidth = +$("#pen").value; cx.beginPath(); cx.moveTo(last.x, last.y); cx.lineTo(p.x, p.y); cx.stroke(); last = p; };
      cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
      $("#clr").onclick = () => cx.clearRect(0, 0, cv.width, cv.height);
      $("#reveal").onclick = () => {
        $("#reveal").disabled = true;
        $("#after").innerHTML = `<div class="fb ok" style="margin-top:12px"><b>Đáp án</b><div class="rich" style="font-size:22px;margin-top:6px">${answerHtml(c)}</div>
          <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn learning" id="no">✗ Tôi vẽ sai <small>(1)</small></button><button class="btn know" id="yes">✓ Tôi vẽ đúng <small>(2)</small></button></div></div>`;
        const grade = (ok) => { ctx.mark(c, ok); if (ok) score++; else wrong.push(c); i++; show(); };
        $("#yes").onclick = () => grade(true); $("#no").onclick = () => grade(false);
        ctx.onKey = (e) => { if (e.key === "2") grade(true); if (e.key === "1") grade(false); };
      };
      ctx.onKey = (e) => { if (e.key === "Enter") $("#reveal").click(); };
    };
    show();
  };

  /* ===================== Giọng AI tiếng Việt (Piper chạy ngay trong trình duyệt) =====================
   * Dùng khi máy không có sẵn giọng tiếng Việt (vd. Chrome trên Windows). Mô hình vi_VN-vais1000-medium (~60 MB)
   * chỉ tải 1 lần, trình duyệt lưu lại (OPFS) nên các lần sau dùng được cả khi offline. */
  const VI_AI = {
    voiceId: "vi_VN-vais1000-medium",
    sizeMB: 60,
    lib: null, loading: null, queue: Promise.resolve(), cache: new Map(), audio: null, endAudio: null,
    onProgress: null, // (pct) => void — để hiển thị tiến độ tải mô hình
    get ready() { return !!lsGet("mc-vi-ai-ready", false); },
    async load() {
      if (this.lib) return this.lib;
      this.loading = this.loading || import("https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm");
      try { this.lib = await this.loading; } catch (e) { this.loading = null; throw e; }
      return this.lib;
    },
    // tạo âm thanh cho đoạn văn (có cache, chạy lần lượt để không làm treo máy)
    synth(text) {
      const key = String(text || "").trim();
      if (!key) return Promise.resolve(null);
      if (this.cache.has(key)) return this.cache.get(key);
      const job = (this.queue = this.queue.catch(() => {}).then(async () => {
        const lib = await this.load();
        const wav = await lib.predict({ text: key, voiceId: this.voiceId }, (p) => {
          if (p && p.total && this.onProgress) this.onProgress(Math.round((p.loaded / p.total) * 100));
        });
        if (!this.ready) lsSet("mc-vi-ai-ready", true);
        if (this.onProgress) this.onProgress(100);
        return URL.createObjectURL(wav);
      }));
      this.cache.set(key, job);
      job.catch(() => this.cache.delete(key));
      if (this.cache.size > 400) { const [k, v] = this.cache.entries().next().value; this.cache.delete(k); v.then((u) => u && URL.revokeObjectURL(u)).catch(() => {}); }
      return job;
    },
    // phát; Promise xong khi đọc hết hoặc bị dừng
    play(url, rate = 1) {
      this.stop();
      if (!url) return Promise.resolve();
      return new Promise((resolve) => {
        const a = new Audio(url);
        a.playbackRate = Math.max(0.5, Math.min(2, rate));
        try { a.preservesPitch = true; } catch {}
        this.audio = a;
        const done = () => { if (this.audio === a) { this.audio = null; this.endAudio = null; } resolve(); };
        this.endAudio = done;
        a.onended = done; a.onerror = done;
        a.play().catch(done);
      });
    },
    async say(text, rate = 1) { return this.play(await this.synth(text), rate); },
    stop() { if (this.audio) { try { this.audio.pause(); } catch {} } const f = this.endAudio; this.audio = null; this.endAudio = null; if (f) f(); },
  };
  const hasNativeVoice = (l) => speechSynthesis.getVoices().some((x) => x.lang.replace("_", "-").toLowerCase().split("-")[0] === l.split("-")[0].toLowerCase());

  // --- Audio Review ---
  MODES.audio = (ctx) => {
    if (!window.speechSynthesis) return empty(ctx, "Trình duyệt này không hỗ trợ đọc văn bản (Web Speech).");
    let i = 0, score = 0; const wrong = [];
    const LANGS = [["vi-VN", "Tiếng Việt"], ["en-US", "English (US)"], ["en-GB", "English (UK)"]];
    let lang = lsGet("mc-tts-lang", "en-US");
    if (!LANGS.some((l) => l[0] === lang)) lang = "en-US";
    let side = lsGet("mc-tts-side", "term"); // đọc mặt nào: term | definition
    const voices = () => speechSynthesis.getVoices();
    const voiceFor = (l) => voices().find((x) => x.lang.replace("_", "-").toLowerCase() === l.toLowerCase()) || voices().find((x) => x.lang.toLowerCase().startsWith(l.split("-")[0]));
    const readText = (c) => (side === "definition" ? answerOf(c) : termText(c)).replace(/^[a-z. /()]+\|\s*/i, "");
    const speak = (text) => {
      speechSynthesis.cancel(); VI_AI.stop();
      if (lang === "vi-VN" && voices().length && !hasNativeVoice("vi-VN")) { VI_AI.say(text, 1).catch(() => toast("Không tải được giọng AI tiếng Việt")); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      const v = voiceFor(lang);
      if (v) u.voice = v;
      u.rate = 0.9;
      speechSynthesis.speak(u);
    };
    const show = () => {
      if (i >= ctx.cards.length) return result(ctx, { score, total: ctx.cards.length, label: "cards marked correct", wrong });
      const c = ctx.cards[i];
      ctx.bar(i, ctx.cards.length);
      const noVi = lang === "vi-VN" && voices().length && !voiceFor("vi-VN");
      ctx.stage.innerHTML = `<div class="quiz-q" style="text-align:center">
        <div class="row" style="justify-content:space-between"><span class="muted" style="font-size:13px">Thẻ ${i + 1}/${ctx.cards.length}</span>
          <span class="row" style="font-size:13px">
            <label class="row">Đọc <select class="text" id="side" style="width:auto;padding:4px 8px"><option value="term" ${side === "term" ? "selected" : ""}>Term</option><option value="definition" ${side === "definition" ? "selected" : ""}>Definition</option></select></label>
            <label class="row">Giọng <select class="text" id="lang" style="width:auto;padding:4px 8px">${LANGS.map(([v, n]) => `<option value="${v}" ${v === lang ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          </span></div>
        ${noVi ? `<div class="muted" style="font-size:13px;margin-top:6px">Máy này không có sẵn giọng tiếng Việt → dùng <b>Giọng AI tiếng Việt</b> chạy ngay trên máy${VI_AI.ready ? "" : ` (lần đầu tải ~${VI_AI.sizeMB} MB, chờ một chút)`}.</div>` : ""}
        <div style="font-size:64px;margin:24px 0 10px">🎧</div>
        <button class="btn primary" id="play">🔊 Nghe lại <small>(Space)</small></button>
        <div class="muted" style="font-size:13px;margin:8px 0 16px">Nghe thuật ngữ, nhớ câu trả lời rồi mở đáp án.</div>
        <button class="btn" id="reveal">Hiện đáp án <small>(Enter)</small></button>
        <div id="after" style="text-align:left"></div></div>`;
      $("#lang").onchange = (e) => { lang = e.target.value; lsSet("mc-tts-lang", lang); show(); };
      $("#side").onchange = (e) => { side = e.target.value; lsSet("mc-tts-side", side); show(); };
      $("#play").onclick = () => speak(readText(c));
      $("#reveal").onclick = () => {
        $("#reveal").disabled = true;
        $("#after").innerHTML = `<div class="fb ok" style="margin-top:12px"><div class="rich" style="font-size:20px"><b>${M.renderRich(c.term)}</b></div><div class="rich" style="font-size:20px;margin-top:6px">${answerHtml(c)}</div>
          <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn learning" id="no">✗ Chưa thuộc <small>(1)</small></button><button class="btn know" id="yes">✓ Đã thuộc <small>(2)</small></button></div></div>`;
        const grade = (ok) => { ctx.mark(c, ok); if (ok) score++; else wrong.push(c); i++; show(); };
        $("#yes").onclick = () => grade(true); $("#no").onclick = () => grade(false);
        ctx.onKey = (e) => { if (e.key === "2") grade(true); else if (e.key === "1") grade(false); else if (e.code === "Space") { e.preventDefault(); speak(readText(c)); } };
      };
      ctx.onKey = (e) => { if (e.key === "Enter") $("#reveal").click(); else if (e.code === "Space") { e.preventDefault(); speak(readText(c)); } };
      ctx.after(() => speak(readText(c)), 300);
    };
    if (!voices().length) speechSynthesis.onvoiceschanged = () => { if (i === 0) show(); };
    show();
  };

  // --- Trình phát âm thanh (Audio Player): tự đọc liên tục thẻ của một hoặc nhiều bộ ---
  const PL_DEFAULT = { gap1: 2, gap2: 2, rate: 0.8, font: "m", content: "td", order: "new", bg: true, loop: true, examples: false, unknown: false, langT: "en-US", langD: "vi-VN", missing2: "ai" };
  const PL_GAPS = [0, 1, 2, 3, 5, 8];
  const PL_RATES = [[0.5, "Rất chậm"], [0.7, "Chậm"], [0.8, "Bình thường"], [1.0, "Rõ ràng"], [1.2, "Nhanh"], [1.5, "Rất nhanh"]];
  const PL_FONTS = [["s", "Nhỏ"], ["m", "Vừa"], ["l", "Lớn"], ["xl", "XL"]];
  const PL_CONTENT = [["td", "Thuật ngữ → Định nghĩa"], ["dt", "Định nghĩa → Thuật ngữ"], ["t", "Chỉ thuật ngữ"], ["d", "Chỉ định nghĩa"]];
  const PL_ORDER = [["new", "Hiển thị thẻ mới trước"], ["orig", "Thứ tự gốc"], ["random", "Ngẫu nhiên"], ["unknown", "Thẻ chưa thuộc trước"]];
  const PL_LANGS = [["en-US", "English (US)"], ["en-GB", "English (UK)"], ["vi-VN", "Tiếng Việt"], ["vi-AI", "Tiếng Việt (giọng AI)"]];
  // Chữ để đọc: bỏ tiền tố loại từ ("n. |"), tuỳ chọn bỏ ví dụ (chữ nghiêng) và đường link
  const plSpeakText = (html, withExamples) => {
    const div = document.createElement("div");
    div.innerHTML = M.renderRich(html || "");
    $$(".cloze", div).forEach((x) => x.replaceWith(x.textContent));
    if (!withExamples) $$("i, em", div).forEach((x) => x.remove());
    $$("br", div).forEach((x) => x.replaceWith(". "));
    return div.textContent.replace(/https?:\/\/\S+/g, "").replace(/^[a-z. /()]+\|\s*/i, "").replace(/(\.\s*){2,}/g, ". ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").trim();
  };
  // Chrome dừng các câu dài > ~15 giây → chia nhỏ theo câu / dấu phẩy
  const plChunks = (text) => {
    const out = [];
    for (const s of text.split(/(?<=[.!?;:])\s+/)) {
      if (s.length <= 180) { if (s.trim()) out.push(s); continue; }
      let cur = "";
      for (const w of s.split(/(?<=,)\s+|\s+/)) { if ((cur + " " + w).length > 180) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
      if (cur) out.push(cur);
    }
    return out;
  };

  MODES.player = (ctx) => {
    if (!window.speechSynthesis) return empty(ctx, "Trình duyệt này không hỗ trợ đọc văn bản (Web Speech).");
    const opt = { ...PL_DEFAULT, ...lsGet("mc-player", {}) };
    const save = () => lsSet("mc-player", opt);
    let setIds = [ctx.set.id];
    let items = [], idx = 0, playing = false, token = 0, phase = "";
    const focusLabel = (FOCUS.find((f) => f.id === getFocus()) || FOCUS[0]).label;
    const voices = () => speechSynthesis.getVoices();
    // Chọn giọng đúng ngôn ngữ, ưu tiên giọng tự nhiên (Edge "Natural/Online", Google); KHÔNG lấy giọng ngôn ngữ khác
    const voiceScore = (x) => (/natural|online|neural/i.test(x.name) ? 3 : 0) + (/google/i.test(x.name) ? 2 : 0) + (x.localService ? 0 : 1);
    const voiceFor = (l) => {
      const lang = (x) => x.lang.replace("_", "-").toLowerCase();
      const same = voices().filter((x) => lang(x) === l.toLowerCase());
      const pool = same.length ? same : voices().filter((x) => lang(x).split("-")[0] === l.split("-")[0].toLowerCase());
      return pool.sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
    };
    const missingLangs = () => voices().length ? [...new Set([opt.langT, opt.langD])].filter((l) => l !== "vi-AI" && !voiceFor(l)) : [];
    // Cách đọc cho một ngôn ngữ: giọng của máy | "ai" (giọng AI tiếng Việt) | "skip" (không đọc) | null (để trình duyệt tự chọn)
    const engineFor = (lang) => {
      if (lang === "vi-AI") return "ai";
      const v = voiceFor(lang);
      if (v) return v;
      if (!voices().length) return null;
      if (lang.startsWith("vi") && opt.missing2 === "ai") return "ai";
      return opt.missing2 === "default" ? null : "skip";
    };
    const usesAI = () => [opt.langT, opt.langD].some((l) => engineFor(l) === "ai");
    const aiRate = () => Math.max(0.5, Math.min(2, opt.rate + 0.2)); // 0.8x "Bình thường" ≈ tốc độ tự nhiên của giọng AI
    const aiStatus = (pct) => { $$(".pl-ai-status").forEach((el) => { el.textContent = pct >= 100 ? "" : `⏳ Đang tải giọng AI tiếng Việt… ${pct}% (chỉ tải 1 lần)`; }); };
    VI_AI.onProgress = aiStatus;
    const LANG_NAME = Object.fromEntries(PL_LANGS);

    const buildItems = () => {
      const list = [];
      for (const sid of setIds) {
        const s = Store.get(sid); if (!s) continue;
        const p = Store.progress(s.id);
        s.cards.filter(usable).filter(focusFilter(s)).forEach((c, k) => { if (!opt.unknown || p[c.id]?.s !== "know") list.push({ c, s, k, known: p[c.id]?.s === "know" }); });
      }
      // nghe nhiều bộ: phát lần lượt từng bộ; trong mỗi bộ sắp theo thứ tự đã chọn
      const si = (x) => setIds.indexOf(x.s.id);
      if (opt.order === "new") list.sort((a, b) => si(a) - si(b) || (b.c.createdAt || 0) - (a.c.createdAt || 0) || b.k - a.k);
      else if (opt.order === "random") return shuffle(list);
      else if (opt.order === "unknown") list.sort((a, b) => si(a) - si(b) || (a.known - b.known) || a.k - b.k);
      return list;
    };

    /* ---------- Màn hình cài đặt ---------- */
    const sel = (id, arr, val) => `<select class="text pl-select" id="${id}">${arr.map(([v, n]) => `<option value="${v}" ${String(v) === String(val) ? "selected" : ""}>${n}</option>`).join("")}</select>`;
    const chips = (id, arr, val, fmt) => `<div class="pl-chips" id="${id}">${arr.map(([v, n]) => `<button type="button" class="pl-chip ${String(v) === String(val) ? "on" : ""}" data-v="${v}">${fmt ? fmt(v, n) : n}</button>`).join("")}</div>`;
    const toggle = (id, label, on, note = "") => `<label class="pl-toggle"><span>${label}${note ? `<small>${note}</small>` : ""}</span><span class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><span class="slider"></span></span></label>`;
    const settings = () => {
      stop();
      ctx.onKey = null;
      items = buildItems();
      const names = setIds.map((id) => Store.get(id)?.title || "(Chưa đặt tên)");
      ctx.bar(0, 0);
      $("#barText").textContent = `${items.length} cards`;
      ctx.stage.innerHTML = `<div class="pl-settings">
        <div class="pl-info"><b>${setIds.length > 1 ? `${setIds.length} bộ thẻ` : esc(names[0])}</b>
          <div>${setIds.length > 1 ? esc(names.join(" · ")) : ""}</div>
          <div>${esc(focusLabel)} · ${items.length} thẻ</div></div>
        <button type="button" class="btn pl-multi" id="plMulti">☰ Nghe nhiều bộ${setIds.length > 1 ? ` (${setIds.length})` : ""}</button>
        <div class="pl-grid">
          <label class="pl-field"><b>Khoảng nghỉ giữa Thuật ngữ &amp; Định nghĩa</b>${sel("plGap1", PL_GAPS.map((g) => [g, g ? g + " giây" : "Không nghỉ"]), opt.gap1)}</label>
          <label class="pl-field"><b>Khoảng nghỉ giữa các thẻ</b>${sel("plGap2", PL_GAPS.map((g) => [g, g ? g + " giây" : "Không nghỉ"]), opt.gap2)}</label>
        </div>
        <div class="pl-field"><b>Tốc độ đọc</b>${chips("plRate", PL_RATES, opt.rate, (v, n) => `${Number(v).toFixed(1)}x ${n}`)}</div>
        <div class="pl-field"><b>Cỡ chữ khi ôn tập</b>${chips("plFont", PL_FONTS, opt.font)}</div>
        <div class="pl-grid">
          <label class="pl-field"><b>Nội dung đọc</b>${sel("plContent", PL_CONTENT, opt.content)}</label>
          <label class="pl-field"><b>☰ Thứ tự thẻ</b>${sel("plOrder", PL_ORDER, opt.order)}</label>
          <label class="pl-field"><b>Giọng đọc thuật ngữ</b>${sel("plLangT", PL_LANGS, opt.langT)}</label>
          <label class="pl-field"><b>Giọng đọc định nghĩa</b>${sel("plLangD", PL_LANGS, opt.langD)}</label>
        </div>
        ${missingLangs().length ? `<div class="${missingLangs().every((l) => l.startsWith("vi")) && opt.missing2 === "ai" ? "pl-note" : "pl-warn"}">${missingLangs().every((l) => l.startsWith("vi"))
          ? `Trình duyệt này không có sẵn giọng Tiếng Việt → app dùng <b>Giọng AI tiếng Việt</b> chạy ngay trên máy (miễn phí${VI_AI.ready ? ", đã tải sẵn" : `, lần đầu tải ~${VI_AI.sizeMB} MB rồi dùng được cả khi offline`}).`
          : `⚠ Trình duyệt này <b>không có giọng ${missingLangs().map((l) => LANG_NAME[l]).join(", ")}</b>.`}
          <label class="pl-field" style="margin-top:8px"><b>Khi máy thiếu giọng</b>${sel("plMissing", [["ai", "Dùng giọng AI tiếng Việt (khuyên dùng)"], ["skip", "Không đọc phần đó – chỉ hiển thị"], ["default", "Đọc bằng giọng mặc định của máy (sai giọng)"]], opt.missing2)}</label></div>` : ""}
        <div class="row pl-voices">${[opt.langT, opt.langD].filter((l, i, a) => a.indexOf(l) === i).map((l) => { const e = engineFor(l); return `<span class="chip">${LANG_NAME[l]}: ${e === "ai" ? "Giọng AI (Piper)" : e && e !== "skip" ? esc(e.name) : e === "skip" ? "không đọc" : "mặc định"}</span>`; }).join("")}
          <button type="button" class="btn small" id="plTest">🔊 Nghe thử</button><span class="pl-ai-status muted"></span></div>
        <div class="pl-toggles">
          ${toggle("plBg", "Chạy trong nền", opt.bg, "Tiếp tục đọc khi chuyển tab / tắt màn hình (tuỳ trình duyệt)")}
          ${toggle("plLoop", "Lặp lại danh sách phát liên tục", opt.loop)}
          ${toggle("plEx", "Bao gồm ví dụ", opt.examples, "Đọc cả phần ví dụ (chữ nghiêng) trong định nghĩa")}
          ${toggle("plUnknown", "Chỉ thẻ chưa thuộc", opt.unknown)}
        </div>
        <button type="button" class="btn primary pl-start" id="plStart" ${items.length ? "" : "disabled"}>▶ BẮT ĐẦU</button>
        ${items.length ? "" : `<div class="muted" style="text-align:center">Không có thẻ nào khớp lựa chọn.</div>`}
      </div>`;
      const bindSel = (id, key, num) => ($("#" + id).onchange = (e) => { opt[key] = num ? +e.target.value : e.target.value; save(); if (key === "order") settings(); });
      bindSel("plGap1", "gap1", true); bindSel("plGap2", "gap2", true); bindSel("plContent", "content"); bindSel("plOrder", "order"); bindSel("plLangT", "langT"); bindSel("plLangD", "langD");
      if ($("#plMissing")) $("#plMissing").onchange = (e) => { opt.missing2 = e.target.value; save(); settings(); };
      $("#plLangT").onchange = (e) => { opt.langT = e.target.value; save(); settings(); };
      $("#plLangD").onchange = (e) => { opt.langD = e.target.value; save(); settings(); };
      $("#plTest").onclick = () => {
        const it = items[0]; token++; const tok = token; speechSynthesis.cancel(); VI_AI.stop();
        const t = it ? plSpeakText(it.c.term, true) : "Hello"; const d = it ? plSpeakText(it.c.definition, false) || answerOf(it.c) : "Xin chào";
        speak(t, opt.langT, tok).then(() => speak(d, opt.langD, tok));
      };
      const bindChips = (id, key, num) => ($("#" + id).onclick = (e) => {
        const b = e.target.closest(".pl-chip"); if (!b) return;
        opt[key] = num ? +b.dataset.v : b.dataset.v; save();
        $$(`#${id} .pl-chip`).forEach((x) => x.classList.toggle("on", x === b));
      });
      bindChips("plRate", "rate", true); bindChips("plFont", "font");
      const bindTog = (id, key, redraw) => ($("#" + id).onchange = (e) => { opt[key] = e.target.checked; save(); if (redraw) settings(); });
      bindTog("plBg", "bg"); bindTog("plLoop", "loop"); bindTog("plEx", "examples"); bindTog("plUnknown", "unknown", true);
      $("#plMulti").onclick = pickSets;
      $("#plStart").onclick = () => { idx = 0; player(); play(); };
      ctx.onKey = (e) => { if (e.key === "Enter" && items.length) $("#plStart").click(); };
    };
    const pickSets = () => {
      const all = Store.sets().filter((s) => s.cards.some(usable));
      openDialog(`<h2>☰ Nghe nhiều bộ</h2>
        <small class="muted">Chọn các bộ thẻ muốn nghe liên tiếp. Bộ lọc Study focus vẫn được áp dụng.</small>
        <div class="row" style="gap:8px"><button type="button" class="btn small" id="plAll">Chọn tất cả</button><button type="button" class="btn small" id="plNone">Bỏ chọn</button></div>
        <div class="pl-setlist">${all.map((s) => `<label class="row"><input type="checkbox" name="s" value="${s.id}" ${setIds.includes(s.id) ? "checked" : ""}> <span style="flex:1">${esc(s.title || "(Chưa đặt tên)")}</span><span class="chip">${s.cards.filter(usable).length}</span></label>`).join("")}</div>
        <div class="actions"><button class="btn" value="cancel">Huỷ</button><button class="btn primary" value="ok">Xong</button></div>`,
        (form) => {
          const ids = $$("input[name=s]:checked", form).map((x) => x.value);
          if (!ids.length) { toast("Hãy chọn ít nhất một bộ thẻ"); return false; }
          // giữ bộ đang mở lên đầu, các bộ khác theo thứ tự trong thư viện
          setIds = [...ids.filter((id) => id === ctx.set.id), ...ids.filter((id) => id !== ctx.set.id)];
          settings();
        });
      const form = $("#dialogForm");
      $("#plAll", form).onclick = () => $$("input[name=s]", form).forEach((x) => (x.checked = true));
      $("#plNone", form).onclick = () => $$("input[name=s]", form).forEach((x) => (x.checked = false));
    };

    /* ---------- Màn hình phát ---------- */
    const player = () => {
      ctx.stage.innerHTML = `<div class="pl-player font-${opt.font}">
        <div class="pl-meta"><span id="plSet"></span><span class="pl-ai-status"></span><span id="plPos"></span></div>
        <div class="pl-card">
          <div class="pl-side" id="plTerm"><small>THUẬT NGỮ</small><div class="rich"></div></div>
          <div class="pl-side" id="plDef"><small>ĐỊNH NGHĨA</small><div class="rich"></div></div>
        </div>
        <div class="pl-controls">
          <button type="button" class="pl-btn" id="plPrev" title="Thẻ trước (←)">⏮</button>
          <button type="button" class="pl-btn big" id="plPlay" title="Phát / tạm dừng (Space)">▶</button>
          <button type="button" class="pl-btn" id="plNext" title="Thẻ sau (→)">⏭</button>
        </div>
        <div class="row" style="justify-content:center;gap:8px">
          <span class="chip">${Number(opt.rate).toFixed(1)}x</span><span class="chip">${opt.loop ? "🔁 Lặp lại" : "Không lặp"}</span>
          <button type="button" class="btn small" id="plSettings">⚙ Cài đặt</button>
        </div>
      </div>`;
      $("#plPlay").onclick = () => (playing ? pause() : play());
      $("#plPrev").onclick = () => jump(-1);
      $("#plNext").onclick = () => jump(1);
      $("#plSettings").onclick = settings;
      ctx.onKey = (e) => {
        if (e.code === "Space") { e.preventDefault(); playing ? pause() : play(); }
        else if (e.key === "ArrowRight") jump(1);
        else if (e.key === "ArrowLeft") jump(-1);
      };
      render();
    };
    const render = () => {
      const it = items[idx]; if (!it || !$("#plTerm")) return;
      $("#plTerm .rich").innerHTML = M.renderRich(it.c.term);
      $("#plDef .rich").innerHTML = answerHtml(it.c);
      const showDef = opt.content !== "t" || phase === "done";
      $("#plDef").style.display = opt.content === "t" ? "none" : "";
      $("#plTerm").style.display = opt.content === "d" ? "none" : "";
      $("#plTerm").classList.toggle("reading", phase === "t");
      $("#plDef").classList.toggle("reading", phase === "d");
      $("#plDef").classList.toggle("dim", showDef && opt.content === "td" && (phase === "t" || phase === "gap"));
      $("#plTerm").classList.toggle("dim", opt.content === "dt" && (phase === "d" || phase === "gap"));
      $("#plSet").textContent = setIds.length > 1 ? it.s.title : "";
      $("#plPos").textContent = `${idx + 1} / ${items.length}`;
      $("#plPlay").textContent = playing ? "⏸" : "▶";
      ctx.bar(idx, items.length);
      if ("mediaSession" in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({ title: termText(it.c), artist: answerOf(it.c), album: it.s.title || "MeoCards" });
          navigator.mediaSession.playbackState = playing ? "playing" : "paused";
        } catch {}
      }
    };

    /* ---------- Bộ máy đọc ---------- */
    const speakOne = (text, lang, tok) => new Promise((resolve) => {
      if (tok !== token || !text) return resolve();
      const eng = engineFor(lang);
      // máy không có giọng cho ngôn ngữ này → không đọc sai giọng, chỉ dừng một lúc để giữ nhịp
      const silent = () => ctx.after(resolve, Math.max(1200, (text.length * 70) / opt.rate));
      if (eng === "skip") return silent();
      if (eng === "ai") {
        VI_AI.synth(text)
          .then((url) => (tok === token ? VI_AI.play(url, aiRate()) : null))
          .then(resolve, (e) => { console.warn("Giọng AI lỗi", e); toast("Không tải được giọng AI tiếng Việt – kiểm tra kết nối mạng"); silent(); });
        return;
      }
      const v = eng;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang.startsWith("vi") ? "vi-VN" : lang;
      try { if (v) u.voice = v; } catch {}
      u.rate = opt.rate;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(safety); resolve(); } };
      // một số trình duyệt không bắn sự kiện onend → hẹn giờ dự phòng
      const safety = setTimeout(fin, (text.length * 90) / opt.rate + 4000);
      u.onend = fin; u.onerror = fin;
      speechSynthesis.speak(u);
    });
    const speak = async (text, lang, tok) => { for (const part of plChunks(text)) { if (tok !== token) return; await speakOne(part, lang, tok); } };
    const partsOf = (it) => {
      const T = { side: "t", text: plSpeakText(it.c.term, true), lang: opt.langT };
      const D = { side: "d", text: plSpeakText(it.c.mc ? it.c.choices.filter((x) => x.correct).map((x) => x.html).join(" / ") : it.c.definition, opt.examples) || answerOf(it.c), lang: opt.langD };
      return { td: [T, D], dt: [D, T], t: [T], d: [D] }[opt.content] || [T, D];
    };
    // tạo sẵn âm thanh giọng AI cho thẻ hiện tại và 2 thẻ kế tiếp → không phải chờ giữa các thẻ
    const prefetch = (from) => {
      if (!usesAI()) return;
      for (let j = from; j < Math.min(items.length, from + 3); j++) for (const pt of partsOf(items[j])) if (engineFor(pt.lang) === "ai") plChunks(pt.text).forEach((c) => VI_AI.synth(c).catch(() => {}));
    };
    // Chrome tải danh sách giọng chậm → đợi tối đa 1,5 giây trước khi đọc
    const voicesReady = () => voices().length ? Promise.resolve() : new Promise((r) => { const t = setTimeout(r, 1500); speechSynthesis.addEventListener?.("voiceschanged", () => { clearTimeout(t); r(); }, { once: true }); });
    const wait = (sec, tok) => new Promise((r) => { if (!sec || tok !== token) return r(); ctx.after(r, sec * 1000); });
    const run = async (tok) => {
      while (tok === token) {
        if (idx >= items.length) {
          if (opt.loop && items.length) { idx = 0; if (opt.order === "random") items = shuffle(items); continue; }
          return finish();
        }
        const it = items[idx];
        const parts = partsOf(it);
        prefetch(idx);
        for (let k = 0; k < parts.length; k++) {
          phase = parts[k].side; render();
          await speak(parts[k].text, parts[k].lang, tok);
          if (tok !== token) return;
          if (k < parts.length - 1) { phase = "gap"; render(); await wait(opt.gap1, tok); if (tok !== token) return; }
        }
        phase = "done"; render();
        await wait(opt.gap2 || 0.3, tok);
        if (tok !== token) return;
        idx++;
      }
    };
    const stop = () => { token++; playing = false; phase = ""; speechSynthesis.cancel(); VI_AI.stop(); };
    const play = () => {
      if (!items.length) return;
      if (idx >= items.length) idx = 0;
      token++; speechSynthesis.cancel(); VI_AI.stop(); playing = true; phase = "";
      render();
      const tok = token;
      voicesReady().then(() => tok === token && run(tok));
    };
    const pause = () => { stop(); render(); };
    const jump = (d) => {
      const was = playing; stop();
      idx = Math.max(0, Math.min(items.length - 1, idx + d));
      if (was) play(); else render();
    };
    const finish = () => {
      playing = false; phase = "";
      ctx.bar(1, 1);
      ctx.onKey = null;
      ctx.stage.innerHTML = `<div class="result-box"><div class="score">🎧</div><p>Đã phát hết ${items.length} thẻ</p>
        <div class="row" style="justify-content:center"><button class="btn primary" id="again">▶ Phát lại</button><button class="btn" id="plSet2">⚙ Cài đặt</button><button class="btn" data-modes="${ctx.set.id}">Chế độ khác</button></div></div>`;
      $("#again").onclick = () => { idx = 0; player(); play(); };
      $("#plSet2").onclick = settings;
    };

    // Tạm dừng khi rời tab nếu tắt "Chạy trong nền"
    const onVis = () => { if (document.hidden && playing && !opt.bg) pause(); };
    document.addEventListener("visibilitychange", onVis);
    // danh sách giọng thường tải chậm → vẽ lại màn cài đặt khi có
    const onVoices = () => { if ($(".pl-settings")) settings(); };
    speechSynthesis.addEventListener?.("voiceschanged", onVoices);
    if ("mediaSession" in navigator) {
      const ms = navigator.mediaSession;
      const h = { play: () => play(), pause: () => pause(), nexttrack: () => jump(1), previoustrack: () => jump(-1) };
      for (const [k, fn] of Object.entries(h)) try { ms.setActionHandler(k, fn); } catch {}
    }
    ctx.onCleanup = () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
      speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
      VI_AI.onProgress = null;
      if ("mediaSession" in navigator) { for (const k of ["play", "pause", "nexttrack", "previoustrack"]) try { navigator.mediaSession.setActionHandler(k, null); } catch {} try { navigator.mediaSession.metadata = null; } catch {} }
    };
    settings();
  };

  // --- Word Salad ---
  MODES.salad = (ctx) => {
    const cards = ctx.cards.filter((c) => termText(c).replace(/[^\p{L}\p{N}]/gu, "").length >= 2);
    if (!cards.length) return empty(ctx, "Cần thẻ có Term là chữ (ít nhất 2 ký tự).");
    let i = 0, score = 0; const wrong = [];
    const show = () => {
      if (i >= cards.length) return result(ctx, { score, total: cards.length, wrong });
      const c = cards[i];
      ctx.bar(i, cards.length);
      const words = termText(c).split(/\s+/);
      const letters = shuffle(words.join("").split("").filter((ch) => /[\p{L}\p{N}]/u.test(ch)).map((ch, k) => ({ ch, k })));
      let picked = [];
      ctx.stage.innerHTML = `<div class="quiz-q"><div class="muted" style="font-size:13px;margin-bottom:8px">Câu ${i + 1}/${cards.length} · Sắp xếp các chữ cái thành thuật ngữ</div>
        <div class="muted rich" style="margin-bottom:10px">Gợi ý: ${answerHtml(c) || "<i>(không có)</i>"} <span class="chip">${words.map((w) => w.length).join(" + ")} chữ</span></div>
        <div class="salad-answer" id="sa"></div>
        <div class="salad-pool" id="sp"></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="undo">⌫ Xoá <small>(Backspace)</small></button><button class="btn" id="clear">Xoá hết</button><button class="btn primary" id="chk" style="margin-left:auto">Kiểm tra <small>(Enter)</small></button><button class="btn" id="giveup">Bỏ qua</button></div>
        <div id="after"></div></div>`;
      const draw = () => {
        $("#sa").innerHTML = picked.map((p) => `<button class="tile on" data-k="${p.k}">${esc(p.ch)}</button>`).join("") || `<span class="muted">Bấm các chữ cái bên dưới…</span>`;
        $("#sp").innerHTML = letters.map((p) => `<button class="tile ${picked.includes(p) ? "used" : ""}" data-k="${p.k}" ${picked.includes(p) ? "disabled" : ""}>${esc(p.ch)}</button>`).join("");
      };
      draw();
      let done = false;
      $("#sp").onclick = (e) => { const b = e.target.closest(".tile"); if (!b || done) return; picked.push(letters.find((p) => p.k === +b.dataset.k)); draw(); };
      $("#sa").onclick = (e) => { const b = e.target.closest(".tile"); if (!b || done) return; picked = picked.filter((p) => p.k !== +b.dataset.k); draw(); };
      $("#undo").onclick = () => { picked.pop(); draw(); };
      $("#clear").onclick = () => { picked = []; draw(); };
      const finish = (ok) => {
        if (done) return; done = true;
        ctx.mark(c, ok); if (ok) score++; else wrong.push(c);
        $("#after").innerHTML = feedback(ok, c, `Thuật ngữ: <b>${esc(termText(c))}</b>`);
        bindNext(ctx, () => { i++; show(); });
      };
      $("#chk").onclick = () => finish(norm(picked.map((p) => p.ch).join("")) === norm(words.join("")));
      $("#giveup").onclick = () => finish(false);
      ctx.onKey = (e) => {
        if (done) return;
        if (e.key === "Enter") $("#chk").click();
        else if (e.key === "Backspace") { e.preventDefault(); $("#undo").click(); }
        else if (e.key.length === 1) { const p = letters.find((x) => !picked.includes(x) && base(x.ch) === base(e.key)); if (p) { picked.push(p); draw(); } }
      };
    };
    show();
  };

  // --- Hangman ---
  MODES.hangman = (ctx) => {
    const guessable = (ch) => /^[a-z]$/.test(base(ch));
    const cards = ctx.cards.filter((c) => [...termText(c)].some(guessable));
    if (!cards.length) return empty(ctx, "Cần thẻ có Term chứa chữ cái A–Z.");
    const KEYS = "abcdefghijklmnopqrstuvwxyz".split("");
    const LIVES = 6;
    const PARTS = ["😀", "😐", "😟", "😨", "😰", "😱", "💀"];
    let i = 0, score = 0; const wrong = [];
    const show = () => {
      if (i >= cards.length) return result(ctx, { score, total: cards.length, label: "words guessed", wrong });
      const c = cards[i];
      ctx.bar(i, cards.length);
      const word = termText(c);
      const guessed = new Set();
      let lives = LIVES, done = false;
      ctx.stage.innerHTML = `<div class="quiz-q" style="text-align:center"><div class="muted" style="font-size:13px;margin-bottom:8px;text-align:left">Từ ${i + 1}/${cards.length}</div>
        <div class="muted rich" style="text-align:left">Gợi ý: ${answerHtml(c) || "<i>(không có)</i>"}</div>
        <div class="hang-face" id="face"></div><div class="muted" id="lives"></div>
        <div class="hang-word" id="word"></div>
        <div class="keys" id="keys">${KEYS.map((k) => `<button class="key" data-k="${k}">${k.toUpperCase()}</button>`).join("")}</div>
        <div id="after" style="text-align:left"></div></div>`;
      const revealed = () => [...word].map((ch) => !guessable(ch) || guessed.has(base(ch)) ? ch : "_");
      const draw = () => {
        $("#word").innerHTML = revealed().map((ch) => `<span class="hw ${ch === " " ? "sp" : ""}">${ch === " " ? "" : esc(ch)}</span>`).join("");
        $("#face").textContent = PARTS[LIVES - lives];
        $("#lives").textContent = "❤".repeat(lives) + "♡".repeat(LIVES - lives);
        $$("#keys .key").forEach((b) => { const k = b.dataset.k; if (guessed.has(k)) { b.disabled = true; b.classList.add([...word].some((ch) => base(ch) === k) ? "hit" : "miss"); } });
      };
      const finish = (ok) => {
        done = true; ctx.mark(c, ok); if (ok) score++; else wrong.push(c);
        $$("#keys .key").forEach((b) => (b.disabled = true));
        $("#word").innerHTML = [...word].map((ch) => `<span class="hw ${ch === " " ? "sp" : ""}">${ch === " " ? "" : esc(ch)}</span>`).join("");
        $("#after").innerHTML = feedback(ok, c, ok ? `Còn ${lives} mạng` : "Hết mạng rồi!");
        bindNext(ctx, () => { i++; show(); });
      };
      const guess = (k) => {
        if (done || guessed.has(k) || !KEYS.includes(k)) return;
        guessed.add(k);
        if (![...word].some((ch) => base(ch) === k)) lives--;
        draw();
        if (!revealed().includes("_")) finish(true);
        else if (lives <= 0) finish(false);
      };
      $("#keys").onclick = (e) => { const b = e.target.closest(".key"); if (b) guess(b.dataset.k); };
      ctx.onKey = (e) => { if (!done && e.key.length === 1) guess(base(e.key)); };
      draw();
    };
    show();
  };

  // --- Alphabet Ring ---
  MODES.ring = (ctx) => {
    const cards = ctx.cards.filter((c) => hasAnswer(c) && /[a-z]/.test(base(termText(c)[0] || "")));
    if (!cards.length) return empty(ctx, "Cần thẻ có Term bắt đầu bằng chữ cái (A–Z) và có Definition.");
    const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
    const byL = {};
    cards.forEach((c) => { const l = base(termText(c)[0]); (byL[l] ||= []).push(c); });
    const order = LETTERS.filter((l) => byL[l]);
    const state = {}; // l -> ok/bad
    let i = 0, score = 0; const wrong = [];
    const show = () => {
      if (i >= order.length) return result(ctx, { score, total: order.length, label: "letters correct", wrong });
      const l = order[i];
      const c = byL[l][Math.floor(Math.random() * byL[l].length)];
      ctx.bar(i, order.length);
      ctx.stage.innerHTML = `<div class="quiz-q">
        <div class="ring">${LETTERS.map((x) => `<span class="rl ${!byL[x] ? "none" : ""} ${state[x] || ""} ${x === l ? "cur" : ""}">${x.toUpperCase()}</span>`).join("")}</div>
        <div class="muted" style="font-size:13px;margin:12px 0 6px">Thuật ngữ bắt đầu bằng chữ <b style="font-size:18px">${l.toUpperCase()}</b> · ${termText(c).length} ký tự</div>
        <div class="prompt rich">${answerHtml(c)}</div>
        <div class="row"><input class="text" id="ans" placeholder="${l.toUpperCase()}…" autocomplete="off" style="flex:1"><button class="btn primary" id="chk">Kiểm tra</button><button class="btn" id="giveup">Bỏ qua</button></div>
        <div id="after"></div></div>`;
      const inp = $("#ans"); inp.focus();
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        state[l] = ok ? "ok" : "bad"; ctx.mark(c, ok); if (ok) score++; else wrong.push(c);
        inp.disabled = true;
        $("#after").innerHTML = feedback(ok, c, `Thuật ngữ: <b>${esc(termText(c))}</b>`);
        bindNext(ctx, () => { i++; show(); });
      };
      $("#chk").onclick = () => finish(norm(inp.value) === norm(termText(c)));
      $("#giveup").onclick = () => finish(false);
      ctx.onKey = (e) => { if (e.key === "Enter" && !done) { e.preventDefault(); $("#chk").click(); } };
    };
    show();
  };

  // --- Time Attack ---
  MODES.attack = (ctx) => {
    const cards = ctx.cards.filter(hasAnswer);
    if (cards.length < 2) return empty(ctx, "Cần ít nhất 2 thẻ có Definition.");
    const TOTAL = 60;
    let left = TOTAL, score = 0, asked = 0, streak = 0, best = 0;
    const wrongSet = new Set();
    let queue = shuffle(cards);
    ctx.stage.innerHTML = `<div class="attack-top"><span class="chip" id="score">Điểm 0</span><span class="chip" id="streak">🔥 0</span><span class="qtimer" id="clock">⏱ ${TOTAL}s</span></div><div id="q"></div>`;
    const end = () => {
      ctx.timers.forEach(clearInterval);
      result(ctx, { score: `${score}`, total: 0, label: `points · ${asked} questions · best streak ${best}`, extra: `<p class="muted">${asked - wrongSet.size}/${asked} correct</p>`, wrong: cards.filter((c) => wrongSet.has(c.id)) });
    };
    ctx.every(() => { left--; const el = $("#clock"); if (!el) return; el.textContent = `⏱ ${left}s`; el.classList.toggle("warn", left <= 10); if (left <= 0) end(); }, 1000);
    let locked = false;
    const next = () => {
      if (!queue.length) queue = shuffle(cards);
      const c = queue.pop();
      const options = mcOptions(ctx, c) || [{ html: answerHtml(c), correct: true }];
      locked = false;
      $("#q").innerHTML = `<div class="quiz-q"><div class="prompt rich">${promptHtml(c)}</div>
        <div class="quiz-options">${options.map((o, k) => `<button class="quiz-opt rich" data-k="${k}"><b>${k + 1}.</b> ${o.html}</button>`).join("")}</div></div>`;
      const pick = (k) => {
        if (locked) return; locked = true; asked++;
        const ok = options[k].correct;
        $$(".quiz-opt").forEach((b, j) => { b.disabled = true; if (options[j].correct) b.classList.add("correct"); else if (j === k) b.classList.add("wrong"); });
        if (ok) { streak++; best = Math.max(best, streak); score += 10 + Math.min(streak - 1, 5) * 2; ctx.mark(c, true); }
        else { streak = 0; wrongSet.add(c.id); ctx.mark(c, false); }
        $("#score").textContent = "Điểm " + score; $("#streak").textContent = "🔥 " + streak;
        ctx.after(next, ok ? 350 : 900);
      };
      $$(".quiz-opt").forEach((b) => (b.onclick = () => pick(+b.dataset.k)));
      ctx.onKey = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= options.length) pick(n - 1); };
    };
    next();
  };

  window.MeoModes = { open, openModeDialog, STUDY, GAME, FOCUS, focusCards };
  document.body.classList.toggle("zen", zenOn());
})();
