/* Sirenize product site. No dependencies. */
(() => {
  "use strict";

  // Where demo requests go. Leave email empty to hide the email block in the "Want a demo?" dialog.
  const CONTACT = {
    email: "thesarahkhan@gmail.com",
    subject: "Sirenize demo",
    body: "Hi Sirenize team,\n\nI'd like to see a demo.\n\nName:\nOrganization:\nWhat I'd like to see:\n",
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  /** Runs `fn(visible)` whenever `el` enters or leaves the viewport. */
  const watch = (el, fn, options) => {
    const io = new IntersectionObserver(([entry]) => fn(entry.isIntersecting), options);
    io.observe(el);
  };

  // ───────────────────────────── Scroll: progress bar, nav state, reveals
  const scrollJobs = [];
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const vh = innerHeight;
      scrollJobs.forEach((job) => job(scrollY, vh));
    });
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);

  const nav = $("#nav");
  const progress = $("#progress");
  scrollJobs.push((y, vh) => {
    nav.classList.toggle("is-scrolled", y > 12);
    const max = document.documentElement.scrollHeight - vh;
    progress.style.transform = `scaleX(${max > 0 ? clamp(y / max, 0, 1) : 0})`;
  });

  const reveal = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("is-in");
        reveal.unobserve(e.target);
      });
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  $$("[data-reveal]").forEach((el) => reveal.observe(el));

  // Highlight the nav link of the section crossing the middle of the screen.
  const navLinks = $$(".nav__links a");
  const spy = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        const link = navLinks.find((a) => a.getAttribute("href") === `#${e.target.id}`);
        if (link) link.classList.toggle("is-current", e.isIntersecting);
      });
    },
    { rootMargin: "-50% 0px -50% 0px" },
  );
  navLinks.forEach((a) => {
    const target = $(a.getAttribute("href"));
    if (target) spy.observe(target);
  });

  // ───────────────────────────── Intro: the launch film plays full screen before the site appears
  (() => {
    const intro = $("#intro");
    const video = $("#introVideo");
    const film = $("#filmVideo");
    const dialog = $("#demoDialog");
    const soundBtn = $("#introSound");
    const soundLabel = $("#introSoundLabel");
    const playBtn = $("#introPlay");
    const POSTER = "assets/film-poster.jpg";

    let held = false; // the visitor paused it, or the browser refused to autoplay
    let covered = false; // the hero has scrolled up over it

    // Letterbox bars. Where the screen isn't the film's shape, a canvas behind the film carries the picture's
    // outermost pixels out to the edge of the screen, so each bar matches the picture all the way along it.
    // The canvas is one long strip: half of it holds one edge of the picture, half the opposite edge. CSS
    // stretches it over the whole screen and blurs it a little, which smooths out the grain of the video.
    const ambient = $("#introAmbient");
    const actx = ambient.getContext("2d");
    const DEPTH = 4; // rows of the picture taken from each edge
    const THICK = 16; // canvas pixels given to each edge
    const OVERSCAN = 48; // px the canvas hangs past the screen on every side (see .intro__ambient), so its blur has no visible end
    let still = null; // the poster image, once it has loaded

    const extend = () => {
      const posterShowing = still && !video.played.length;
      const src = posterShowing ? still : video.readyState >= 2 ? video : null;
      if (!actx || !src) return;
      const sw = src.videoWidth || src.naturalWidth;
      const sh = src.videoHeight || src.naturalHeight;
      const W = intro.clientWidth;
      const H = intro.clientHeight;
      if (!sw || !sh || !W || !H) return;

      const flat = W / H < sw / sh; // true: bars above and below. false: bars at the sides
      const run = flat ? sw : sh; // length of the picture's edge, in its own pixels
      const inner = run / 2; // canvas pixels along that edge
      const margin = (OVERSCAN / (flat ? W : H)) * inner; // the overscan, in canvas pixels
      const length = Math.round(inner + margin * 2);
      const cw = flat ? length : THICK * 2;
      const ch = flat ? THICK * 2 : length;
      if (ambient.width !== cw || ambient.height !== ch) {
        ambient.width = cw;
        ambient.height = ch;
      }
      // Each piece: [start along the edge in the picture, length there, start in the canvas, length there]
      const pieces = [
        [0, 2, 0, margin + 1], // the first pixels, run out into the overscan
        [run - 2, 2, margin + inner - 1, length - margin - inner + 1], // the last pixels, likewise
        [0, run, margin, inner], // the edge itself
      ];
      try {
        [0, 1].forEach((far) => {
          const from = far ? (flat ? sh : sw) - DEPTH : 0; // near edge (top or left) first, then the far one
          const to = far * THICK;
          pieces.forEach(([s, sLen, d, dLen]) => {
            if (flat) actx.drawImage(src, s, from, sLen, DEPTH, d, to, dLen, THICK);
            else actx.drawImage(src, from, s, DEPTH, sLen, to, d, THICK, dLen);
          });
        });
      } catch {
        /* a frame that can't be drawn just keeps the last bars */
      }
    };
    new ResizeObserver(extend).observe(intro);

    // A still frame stands in when the film isn't going to start by itself.
    const showPoster = () => {
      if (video.poster) return;
      video.poster = POSTER;
      const img = new Image();
      img.onload = () => {
        still = img;
        extend();
      };
      img.src = POSTER;
    };

    const paint = () => {
      const playing = !video.paused;
      intro.classList.toggle("is-playing", playing);
      intro.classList.toggle("is-loud", !video.muted);
      playBtn.setAttribute("aria-label", playing ? "Pause the film" : "Play the film");
      soundLabel.textContent = video.muted ? "Turn sound on" : "Mute";
    };

    // Plays only while it is on screen, and never over the dialog or in a background tab.
    const sync = () => {
      const want = !held && !covered && !document.hidden && !dialog.open;
      if (want && video.paused) {
        video.play().catch((err) => {
          if (err.name !== "NotAllowedError") return;
          held = true;
          showPoster();
          paint();
        });
      } else if (!want && !video.paused) {
        video.pause();
      }
    };

    if (reduced.matches) {
      held = true;
      video.removeAttribute("autoplay");
      video.pause();
      showPoster();
      video.load();
    }

    playBtn.addEventListener("click", () => {
      held = !video.paused;
      sync();
    });
    soundBtn.addEventListener("click", () => {
      video.muted = !video.muted;
      if (!video.muted) held = false;
      sync();
      paint();
    });
    video.addEventListener("play", () => {
      if (!film.paused) film.pause();
      paint();
    });
    video.addEventListener("pause", paint);
    document.addEventListener("visibilitychange", sync);
    dialog.addEventListener("close", sync);

    scrollJobs.push((y) => {
      const p = clamp(y / intro.offsetHeight, 0, 1);
      intro.parentElement.style.setProperty("--p", p.toFixed(3));
      intro.classList.toggle("is-away", p > 0.25);
      nav.classList.toggle("is-shown", p > 0.6);
      if (covered !== p > 0.9) {
        covered = p > 0.9;
        sync();
      }
    });

    // Redraw the bars with every frame the film shows.
    if ("requestVideoFrameCallback" in video) {
      const frame = () => {
        extend();
        video.requestVideoFrameCallback(frame);
      };
      video.requestVideoFrameCallback(frame);
    } else {
      setInterval(() => { if (!video.paused) extend(); }, 66);
    }
    video.addEventListener("loadeddata", extend);
    video.addEventListener("seeked", extend);

    paint();
    sync();
  })();

  // ───────────────────────────── Hero: the highlight runs along the phrases, then says the last one
  (() => {
    const strip = $("#strip");
    const box = $(".strip__box", strip);
    const tiles = $$(".strip__tile", strip);
    let i = 0;
    let timer = 0;

    const place = () => {
      const t = tiles[i];
      box.style.width = `${t.offsetWidth}px`;
      box.style.height = `${t.offsetHeight}px`;
      box.style.transform = `translate(${t.offsetLeft}px, ${t.offsetTop}px)`;
      tiles.forEach((el, n) => el.classList.toggle("is-on", n === i));
    };
    const said = (on) => {
      box.classList.toggle("is-said", on);
      tiles[i].classList.toggle("is-said", on);
    };
    const step = () => {
      const last = tiles.length - 1;
      if (box.classList.contains("is-said")) {
        said(false);
        i = 0;
        place();
        timer = setTimeout(step, 900);
      } else if (i === last) {
        said(true);
        timer = setTimeout(step, 1500);
      } else {
        i += 1;
        place();
        timer = setTimeout(step, i === last ? 700 : 520);
      }
    };

    place();
    new ResizeObserver(place).observe(strip);
    if (reduced.matches) {
      i = tiles.length - 1;
      place();
      return;
    }
    watch(strip, (visible) => {
      clearTimeout(timer);
      if (visible) timer = setTimeout(step, 700);
    });
  })();

  // ───────────────────────────── Why: "their voice" breaks up as it scrolls away; phrases drift
  (() => {
    const el = $("#fadeVoice");
    const grades = ["Redaction", "Redaction 70", "Redaction 50", "Redaction 35"];
    let ready = false;
    let current = 0;
    if (!reduced.matches && document.fonts) {
      Promise.all(grades.map((g) => document.fonts.load(`1em "${g}"`)))
        .then(() => { ready = true; onScroll(); })
        .catch(() => {});
    }
    scrollJobs.push((_, vh) => {
      if (!ready) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      // Sharp in the lower half of the screen, most broken near the top.
      const t = clamp((vh * 0.5 - r.top) / (vh * 0.36), 0, 1);
      const next = Math.min(grades.length - 1, Math.floor(t * grades.length));
      if (next === current) return;
      current = next;
      el.style.fontFamily = `"${grades[next]}", Georgia, serif`;
    });

    const said = $("#said");
    const phrases = $$(".said__phrase", said);
    if (reduced.matches) return;
    scrollJobs.push((_, vh) => {
      const r = said.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const mid = r.top + r.height / 2 - vh / 2;
      phrases.forEach((p) => p.style.setProperty("--shift", `${(mid * -0.22 * Number(p.dataset.speed)).toFixed(1)}px`));
    });
  })();

  // ───────────────────────────── Try it: the phrase board
  (() => {
    const demo = $("#demo");
    const board = $("#board");
    const box = $("#boardBox");
    const suggLabel = $("#suggLabel");
    const suggGrid = $("#suggGrid");
    const phraseGrid = $("#phraseGrid");
    const spoken = $("#spoken");
    const cam = $("#phoneCam");
    const soundBtn = $("#soundBtn");
    const chips = $$(".chip", demo);

    const PHRASES = ["I'm in pain", "Reposition me", "Wipe my mouth", "I need help", "I'm cold", "Call Maya", "Yes", "No"];
    const SCENES = {
      water: { label: "Gemini suggests", note: "sees a cup of water", phrases: ["I'm thirsty", "Hold my cup", "Thank you", "Not now"] },
      mask: { label: "Gemini suggests", note: "sees a breathing mask", phrases: ["Adjust my mask", "It's too tight", "Take it off", "I'm okay"] },
      blanket: { label: "Gemini suggests", note: "sees a blanket", phrases: ["Cover me, please", "I'm too warm", "Tuck my feet in", "Thank you"] },
      listen: { label: "Replies", note: "heard “Are you hungry?”", phrases: ["Yes, please", "Not yet", "Maybe later", "Something else"] },
      listenMore: { label: "Replies", note: "heard “Are you hungry?”", phrases: ["Just a drink", "I feel sick", "Ask me later", "Something else"] },
      none: { label: "", note: "", phrases: [] },
    };

    let tiles = [];
    let index = 0;
    let scene = "water";
    let saidTimer = 0;
    let loadTimer = 0;
    let sound = true;

    const makeTile = (text) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tile";
      b.tabIndex = -1;
      b.textContent = text;
      b.addEventListener("click", () => {
        index = tiles.indexOf(b);
        place();
        select();
      });
      return b;
    };

    const place = () => {
      const t = tiles[index];
      if (!t) return;
      const pad = 3;
      box.style.width = `${t.offsetWidth + pad * 2}px`;
      box.style.height = `${t.offsetHeight + pad * 2}px`;
      box.style.transform = `translate(${t.offsetLeft - pad}px, ${t.offsetTop - pad}px)`;
    };

    const clearSaid = () => {
      clearTimeout(saidTimer);
      box.classList.remove("is-said");
      tiles.forEach((t) => t.classList.remove("is-said"));
    };

    const renderScene = (name, { loading = true } = {}) => {
      scene = name;
      const s = SCENES[name];
      clearTimeout(loadTimer);
      clearSaid();
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.scene === name.replace("More", ""))));
      cam.classList.toggle("is-off", name === "none");
      $("span", cam).textContent = name.startsWith("listen") ? "Listening" : name === "none" ? "Camera idle" : "Camera";

      const fill = () => {
        suggLabel.textContent = "";
        if (s.label) {
          suggLabel.append(s.label, " ");
          const note = document.createElement("small");
          note.textContent = `· ${s.note}`;
          suggLabel.append(note);
        }
        suggGrid.replaceChildren(...s.phrases.map(makeTile));
        tiles = [...$$(".tile", suggGrid), ...$$(".tile", phraseGrid)];
        index = 0; // suggestions go to the front, so the likeliest phrase is already highlighted
        place();
      };

      if (!loading || reduced.matches || !s.phrases.length) return fill();
      suggLabel.textContent = name.startsWith("listen") ? "Thinking of replies…" : "Gemini is looking…";
      suggGrid.replaceChildren(
        ...s.phrases.map(() => {
          const t = makeTile("…");
          t.classList.add("is-loading");
          return t;
        }),
      );
      tiles = $$(".tile", phraseGrid);
      index = 0;
      place();
      loadTimer = setTimeout(fill, 750);
    };

    const say = (text) => {
      spoken.classList.remove("is-empty", "is-new");
      void spoken.offsetWidth; // restart the entrance animation
      spoken.classList.add("is-new");
      spoken.textContent = `“${/[.?!]$/.test(text) ? text : `${text}.`}”`;
      if (!sound || !("speechSynthesis" in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.rate = 0.95;
      speechSynthesis.speak(u);
    };

    const move = (dir) => {
      if (!tiles.length) return;
      clearSaid();
      index = (index + dir + tiles.length) % tiles.length;
      place();
    };

    const select = () => {
      const t = tiles[index];
      if (!t || t.classList.contains("is-loading")) return;
      if (t.textContent === "Something else") {
        renderScene(scene === "listen" ? "listenMore" : "listen");
        return;
      }
      clearSaid();
      box.classList.add("is-said");
      t.classList.add("is-said");
      say(t.textContent);
      saidTimer = setTimeout(clearSaid, 1400);
    };

    phraseGrid.replaceChildren(...PHRASES.map(makeTile));
    renderScene("water", { loading: false });
    new ResizeObserver(place).observe(board);
    if (document.fonts) document.fonts.ready.then(place);

    chips.forEach((c) => c.addEventListener("click", () => renderScene(c.dataset.scene)));
    soundBtn.addEventListener("click", () => {
      sound = !sound;
      soundBtn.setAttribute("aria-pressed", String(sound));
      if (!sound && "speechSynthesis" in window) speechSynthesis.cancel();
    });

    // ── Head movement. The same rule as the firmware decides what counts as a gesture:
    //    past 12° for 150 ms fires once, and nothing fires again until the head is back within 7°.
    const TILT_ON = 12;
    const TILT_OFF = 7;
    const HOLD_MS = 150;
    const glasses = $("#glasses");
    const vRoll = $("#vRoll");
    const vPitch = $("#vPitch");
    const eventEl = $("#readoutEvent");
    const sourceEl = $("#readoutSource");
    const canvas = $("#trace");
    const ctx = canvas.getContext("2d");

    let armed = true;
    let pending = null;
    let pendingSince = 0;
    let eventTimer = 0;

    const fire = (gesture) => {
      if (gesture === "LEFT") move(-1);
      else if (gesture === "RIGHT") move(1);
      else select();
      eventEl.textContent = gesture;
      eventEl.classList.add("is-on");
      clearTimeout(eventTimer);
      eventTimer = setTimeout(() => eventEl.classList.remove("is-on"), 350);
      if (motion.gesture) motion.gesture.fired = true;
    };

    const detect = (roll, pitch, now) => {
      const side = Math.abs(roll);
      if (!armed) {
        if (side < TILT_OFF && Math.abs(pitch) < TILT_OFF) armed = true;
        return;
      }
      let candidate = null;
      if (side >= TILT_ON || pitch >= TILT_ON) candidate = side >= pitch ? (roll > 0 ? "RIGHT" : "LEFT") : "NOD";
      if (candidate !== pending) {
        pending = candidate;
        pendingSince = now;
        return;
      }
      if (candidate && now - pendingSince >= HOLD_MS) {
        armed = false;
        pending = null;
        fire(candidate);
      }
    };

    // Buttons and keys play a head movement; the detector above turns it into LEFT / RIGHT / NOD.
    const PEAK = { LEFT: [-21, 0], RIGHT: [21, 0], NOD: [0, 22] };
    const motion = { roll: 0, pitch: 0, queue: [], gesture: null, device: null };
    const ease = (t) => 1 - (1 - t) ** 3;

    const queueGesture = (name) => {
      if (motion.device) return fire(name); // real tilt is in charge; buttons act directly
      if (reduced.matches) return fire(name);
      if (motion.queue.length < 2) motion.queue.push(name);
    };

    const simulate = (now) => {
      if (!motion.gesture && motion.queue.length) {
        motion.gesture = { name: motion.queue.shift(), start: now, fired: false, release: 0 };
      }
      const g = motion.gesture;
      let roll = 0;
      let pitch = 0;
      if (g) {
        const [pr, pp] = PEAK[g.name];
        let k;
        if (!g.release) {
          k = ease(clamp((now - g.start) / 110, 0, 1));
          if (g.fired || now - g.start > 900) g.release = now + 40;
        } else {
          k = 1 - ease(clamp((now - g.release) / 190, 0, 1));
          if (now - g.release > 190) motion.gesture = null;
        }
        roll = pr * k;
        pitch = pp * k;
      }
      // The small wobble of someone sitting still. It never reaches the threshold.
      const t = now / 1000;
      roll += Math.sin(t * 1.3) * 0.6 + Math.sin(t * 3.1) * 0.25;
      pitch += Math.sin(t * 0.9 + 1) * 0.5 + Math.sin(t * 2.3) * 0.2;
      return [roll, pitch];
    };

    const history = [];
    const fmt = (v) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}°`;

    const sizeCanvas = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawTrace = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const y = (deg) => h / 2 - (clamp(deg, -26, 26) / 26) * (h / 2 - 3);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = "rgba(242,242,240,0.22)";
      [TILT_ON, -TILT_ON].forEach((deg) => {
        ctx.beginPath();
        ctx.moveTo(0, y(deg));
        ctx.lineTo(w, y(deg));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.font = '10px "Departure Mono", ui-monospace, monospace';
      ctx.fillStyle = "rgba(242,242,240,0.36)";
      ctx.fillText("12°", 2, y(TILT_ON) - 4);
      const line = (key, color) => {
        ctx.beginPath();
        history.forEach((s, n) => {
          const x = w - (history.length - 1 - n) * 2.4;
          if (n === 0) ctx.moveTo(x, y(s[key]));
          else ctx.lineTo(x, y(s[key]));
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      line(1, "rgba(255,213,74,0.9)");
      line(0, "#3FB8A0");
    };

    let running = false;
    let lastText = 0;
    const frame = (now) => {
      if (!running) return;
      const [roll, pitch] = motion.device ? [motion.device.roll, motion.device.pitch] : simulate(now);
      motion.roll = roll;
      motion.pitch = pitch;
      detect(roll, pitch, now);
      glasses.style.transform = `rotateZ(${roll.toFixed(2)}deg) rotateX(${(-pitch * 1.4).toFixed(2)}deg) translateY(${(pitch * 0.7).toFixed(1)}px)`;
      history.push([roll, pitch]);
      if (history.length > 260) history.shift();
      drawTrace();
      if (now - lastText > 80) {
        lastText = now;
        vRoll.textContent = fmt(roll);
        vPitch.textContent = fmt(pitch);
      }
      requestAnimationFrame(frame);
    };

    let inView = false;
    watch(demo, (visible) => {
      inView = visible;
      if (visible && !running && !reduced.matches) {
        running = true;
        sizeCanvas();
        requestAnimationFrame(frame);
      } else if (!visible) {
        running = false;
      }
    }, { threshold: 0.15 });
    new ResizeObserver(() => { sizeCanvas(); drawTrace(); }).observe(canvas);

    $$("[data-gesture]", demo).forEach((b) => b.addEventListener("click", () => queueGesture(b.dataset.gesture)));

    // Arrow keys work whenever the demo is on screen. Space only nods once the demo has focus,
    // so it keeps scrolling the page everywhere else.
    const flash = (name) => {
      const b = $(`[data-gesture="${name}"]`, demo);
      b.classList.add("is-down");
      setTimeout(() => b.classList.remove("is-down"), 140);
    };
    addEventListener("keydown", (e) => {
      if (!inView || e.metaKey || e.ctrlKey || e.altKey || $("dialog[open]")) return;
      const inDemo = demo.contains(document.activeElement);
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (/^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(document.activeElement.tagName)) return;
        e.preventDefault();
        if (!inDemo) demo.focus({ preventScroll: true });
        const name = e.key === "ArrowLeft" ? "LEFT" : "RIGHT";
        flash(name);
        queueGesture(name);
      } else if ((e.key === " " || e.key === "Enter") && inDemo && document.activeElement === demo) {
        e.preventDefault();
        if (e.repeat) return;
        flash("NOD");
        queueGesture("NOD");
      }
    });

    // ── On a phone: tilt the phone itself. Same thresholds, smoothed like the firmware (alpha 0.2).
    const motionBtn = $("#motionBtn");
    const canTilt = "DeviceOrientationEvent" in window && matchMedia("(pointer: coarse)").matches;
    if (canTilt) motionBtn.hidden = false;

    const onOrientation = (e) => {
      const d = motion.device;
      if (!d || e.beta == null || e.gamma == null) return;
      if (d.samples < 12) {
        // The first few readings set "level", like the one-second calibration on the device.
        d.beta0 += e.beta / 12;
        d.gamma0 += e.gamma / 12;
        d.samples += 1;
        return;
      }
      const roll = e.gamma - d.gamma0;
      const pitch = d.beta0 - e.beta; // tipping the top of the phone away from you is a nod
      d.roll += 0.2 * (roll - d.roll);
      d.pitch += 0.2 * (pitch - d.pitch);
    };

    const stopTilt = () => {
      removeEventListener("deviceorientation", onOrientation);
      motion.device = null;
      motionBtn.textContent = "Use this phone's tilt instead";
      sourceEl.textContent = "Motion sensor · GY-521";
    };

    motionBtn.addEventListener("click", async () => {
      if (motion.device) return stopTilt();
      try {
        if (typeof DeviceOrientationEvent.requestPermission === "function") {
          const answer = await DeviceOrientationEvent.requestPermission();
          if (answer !== "granted") throw new Error("denied");
        }
      } catch {
        motionBtn.textContent = "Motion access was turned down. Use the buttons.";
        return;
      }
      motion.queue.length = 0;
      motion.gesture = null;
      motion.device = { roll: 0, pitch: 0, beta0: 0, gamma0: 0, samples: 0 };
      addEventListener("deviceorientation", onOrientation);
      motionBtn.textContent = "Stop using this phone's tilt";
      sourceEl.textContent = "This phone's motion sensor";
      if (!running) {
        running = true;
        sizeCanvas();
        requestAnimationFrame(frame);
      }
    });
  })();

  // ───────────────────────────── How it works: one layer lands per stretch of scroll
  (() => {
    const section = $("#how");
    const steps = $$(".step", section);
    const layers = $$(".layer", section);
    let active = -1;

    const pinned = () => getComputedStyle($(".how__sticky", section)).position === "sticky";
    const set = (n) => {
      if (n === active) return;
      active = n;
      steps.forEach((s, i) => s.classList.toggle("is-active", i === n));
      layers.forEach((l, i) => {
        l.classList.toggle("is-landed", i <= n);
        l.classList.toggle("is-active", i === n);
      });
    };
    const travel = () => section.offsetHeight - innerHeight;

    scrollJobs.push((y, vh) => {
      if (!pinned()) return set(steps.length - 1);
      const p = clamp((y - section.offsetTop + vh * 0.25) / (travel() + vh * 0.25), 0, 0.999);
      set(Math.floor(p * steps.length));
    });

    steps.forEach((s, i) => {
      $(".step__head", s).addEventListener("click", () => {
        if (!pinned()) return;
        // Jump to the middle of this step's stretch of scroll.
        const p = (i + 0.5) / steps.length;
        const y = section.offsetTop - innerHeight * 0.25 + p * (travel() + innerHeight * 0.25);
        scrollTo({ top: y, behavior: reduced.matches ? "auto" : "smooth" });
      });
    });
  })();

  // ───────────────────────────── The voice: record, clone, speak
  (() => {
    const phone = $("#voicePhone");
    const lines = $$(".voice__line");
    // phase: [how long it stays, which headline line it belongs to]
    const PHASES = [[4200, 0], [2700, 1], [1700, 1], [3800, 2]];
    let phase = 0;
    let timer = 0;
    let visible = false;

    $$(".bars", phone).forEach((bars) => {
      const count = bars.classList.contains("bars--small") ? 22 : 26;
      for (let i = 0; i < count; i += 1) {
        const bar = document.createElement("i");
        bar.style.setProperty("--h", (0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))).toFixed(2));
        bar.style.setProperty("--d", ((i * 0.37) % 0.9).toFixed(2));
        bars.append(bar);
      }
    });
    $$(".vb__read span", phone).forEach((w, i) => w.style.setProperty("--w", i));

    const show = (n) => {
      phase = n;
      phone.dataset.phase = n;
      lines.forEach((l, i) => l.classList.toggle("is-active", reduced.matches || i === PHASES[n][1]));
    };
    const next = () => {
      clearTimeout(timer);
      if (!visible || reduced.matches) return;
      timer = setTimeout(() => {
        show((phase + 1) % PHASES.length);
        next();
      }, PHASES[phase][0]);
    };

    show(reduced.matches ? 3 : 0);
    lines.forEach((l) =>
      l.addEventListener("click", () => {
        show(Number(l.dataset.phase));
        lines.forEach((x) => x.classList.toggle("is-active", x === l));
        next();
      }),
    );
    watch(phone, (v) => {
      visible = v;
      if (v && !reduced.matches) show(0);
      next();
    }, { threshold: 0.4 });
  })();

  // ───────────────────────────── Wear it your way
  (() => {
    const word = $("#wearWord");
    const FORMS = [["in", "glasses"], ["in a", "cap"], ["in an", "earpiece"], ["in a", "headband"], ["in a", "ring"]];
    if (reduced.matches) return;
    let i = 0;
    let timer = 0;
    const swap = () => {
      word.className = "wear__word is-out";
      setTimeout(() => {
        i = (i + 1) % FORMS.length;
        const [pre, noun] = FORMS[i];
        word.textContent = `${pre} `;
        const em = document.createElement("em");
        em.textContent = noun;
        word.append(em, ".");
        word.className = "wear__word is-pre";
        void word.offsetWidth;
        word.className = "wear__word is-in";
      }, 300);
    };
    watch(word, (visible) => {
      clearInterval(timer);
      if (visible) timer = setInterval(swap, 2200);
    });
  })();

  // ───────────────────────────── Film
  (() => {
    const video = $("#filmVideo");
    const play = $("#filmPlay");
    play.addEventListener("click", () => {
      play.hidden = true;
      video.controls = true;
      video.play().catch(() => {});
      video.focus();
    });
  })();

  // ───────────────────────────── "Want a demo?" dialog
  (() => {
    const dialog = $("#demoDialog");

    if (CONTACT.email) {
      const mailto = `mailto:${CONTACT.email}?subject=${encodeURIComponent(CONTACT.subject)}&body=${encodeURIComponent(CONTACT.body)}`;
      const addr = $("#contactAddr");
      addr.textContent = CONTACT.email;
      addr.href = mailto;
      $("#contactMail").href = mailto;
      $("#contactEmail").hidden = false;
      $("#dialogLinksLabel").textContent = "Read more first";

      const copy = $("#contactCopy");
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(CONTACT.email);
          copy.textContent = "Copied";
        } catch {
          copy.textContent = "Select it above";
        }
        setTimeout(() => { copy.textContent = "Copy"; }, 1800);
      });
    } else {
      $("#dialogLinksLabel").textContent = "Reach us through";
    }

    $$("[data-demo-open]").forEach((b) =>
      b.addEventListener("click", () => {
        $$("video").forEach((v) => v.pause());
        if ("speechSynthesis" in window) speechSynthesis.cancel();
        dialog.showModal();
      }),
    );
    // Close on a click outside the panel (the backdrop reports the dialog itself as the target).
    dialog.addEventListener("click", (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dialog.close();
    });
  })();

  onScroll();
})();
