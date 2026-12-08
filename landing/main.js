/* =========================================================
   樂活在地通 · Landing interactions (v2)
   ========================================================= */

(function () {
  "use strict";

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------------- hero screenshot preview ---------------- */

  const SHOTS = {
    main: {
      src: "./assets/screenshots/app-main.png",
      alt: "樂活在地通桌機主畫面，左側喝水圓環與群組，右側家庭聊天室與 AI 藥袋卡、提醒卡與活動卡"
    },
    dual: {
      src: "./assets/screenshots/demo-dual.png",
      alt: "雙視窗 Demo，左側長輩端送出求助，右側家人端同步顯示紅色 SOS 雷達卡"
    },
    onboarding: {
      src: "./assets/screenshots/onboarding-pin.png",
      alt: "長輩免密碼註冊後顯示的大型 6 位數專屬連結碼卡片"
    },
    water: {
      src: "./assets/screenshots/water.png",
      alt: "手機版喝水管家，保溫杯水波顯示今日喝水進度與達標金幣"
    },
    snake: {
      src: "./assets/screenshots/snake.png",
      alt: "手機版 165 防詐知識貪吃蛇，立體方向鍵、計分板與防詐問答"
    }
  };

  const heroShot = $("#heroShot");
  const heroScreen = $("#heroScreen");
  const shotButtons = $$(".shot-btn[data-shot]");
  let currentShot = "main";
  let switchTimer = null;

  function setShot(key, sourceButton) {
    const shot = SHOTS[key];
    if (!shot || !heroShot || !heroScreen || currentShot === key) return;

    currentShot = key;
    heroScreen.classList.add("is-switching");

    const button = sourceButton || shotButtons.find((item) => item.dataset.shot === key);
    shotButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });

    const loader = new Image();
    let committed = false;
    const commit = () => {
      if (committed) return;
      committed = true;
      heroShot.src = shot.src;
      heroShot.alt = shot.alt;
      window.clearTimeout(switchTimer);
      switchTimer = window.setTimeout(() => heroScreen.classList.remove("is-switching"), 80);
      loader.onload = null;
      loader.onerror = null;
    };
    loader.onload = commit;
    loader.onerror = () => heroScreen.classList.remove("is-switching");
    loader.src = shot.src;

    if (loader.complete && loader.naturalWidth > 0) commit();
  }

  shotButtons.forEach((button) => {
    button.addEventListener("click", () => setShot(button.dataset.shot, button));
  });

  const warmShots = () => {
    Object.keys(SHOTS).forEach((key) => {
      if (key === currentShot) return;
      const image = new Image();
      image.src = SHOTS[key].src;
    });
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(warmShots, { timeout: 2600 });
  } else {
    window.setTimeout(warmShots, 1600);
  }

  /* ---------------- nav / scroll progress ---------------- */

  const nav = $("#siteNav");
  const progress = $("#scrollProgress");
  const navLinks = $$(".nav-links a");

  function updateScrollUI() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progress) {
      progress.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollTop / max))})`;
    }
    if (nav) nav.classList.toggle("is-scrolled", scrollTop > 24);
  }

  let scrollQueued = false;
  window.addEventListener(
    "scroll",
    () => {
      if (scrollQueued) return;
      scrollQueued = true;
      window.requestAnimationFrame(() => {
        updateScrollUI();
        scrollQueued = false;
      });
    },
    { passive: true }
  );
  updateScrollUI();

  /* ---------------- active nav section ---------------- */

  const sections = ["philosophy", "roles", "features", "video", "accessibility"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((link) => {
            link.classList.toggle("is-active", link.getAttribute("href") === `#${entry.target.id}`);
          });
        });
      },
      { rootMargin: "-42% 0px -52% 0px", threshold: 0 }
    );
    sections.forEach((section) => sectionObserver.observe(section));
  }

  /* ---------------- gloss micro-interaction ---------------- */

  $$(".gloss-card").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });

  /* ---------------- real font-size preview ---------------- */

  const a11yPreview = $("#a11yPreview");
  const a11ySizeLabel = $("#a11ySizeLabel");
  const sizeButtons = $$("[data-size]");

  function setPreviewSize(size) {
    const value = String(size);
    if (a11yPreview) a11yPreview.dataset.size = value;
    if (a11ySizeLabel) a11ySizeLabel.textContent = value === "20" ? "特大字 · 20px" : "大字 · 16px";
    sizeButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.size === value));
    });
  }

  sizeButtons.forEach((button) => {
    button.addEventListener("click", () => setPreviewSize(button.dataset.size));
  });

  /* ---------------- speech synthesis demo ---------------- */

  const speechBtn = $("#speechBtn");
  const speechStatus = $("#speechStatus");
  const speechLabel = $("#speechBtnLabel");
  const SAMPLE_TEXT =
    "阿公早安。今天天氣比較涼，出門記得加一件外套。早上七點的血壓藥，記得飯後吃。喝水慢慢喝，不用急，今天已經喝了兩瓶，很棒喔。";

  function pickMandarinVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    return (
      voices.find((voice) => /zh[-_]TW/i.test(voice.lang)) ||
      voices.find((voice) => /^zh/i.test(voice.lang)) ||
      null
    );
  }

  function resetSpeechButton() {
    if (!speechBtn) return;
    speechBtn.classList.remove("is-speaking");
    if (speechLabel) speechLabel.textContent = "試聽慢速關懷語音";
  }

  if (speechBtn) {
    speechBtn.addEventListener("click", () => {
      if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") {
        if (speechStatus) speechStatus.textContent = "此瀏覽器不支援語音合成，建議改用 Chrome、Edge 或 Safari 試聽。";
        return;
      }

      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(SAMPLE_TEXT);
      utterance.lang = "zh-TW";
      utterance.rate = 0.72;
      utterance.pitch = 0.98;
      const voice = pickMandarinVoice();
      if (voice) utterance.voice = voice;

      utterance.onstart = () => {
        speechBtn.classList.add("is-speaking");
        if (speechLabel) speechLabel.textContent = "正在朗讀，請聽…";
        if (speechStatus) speechStatus.textContent = "正在以慢速國語朗讀關懷提醒，可再次點擊停止。";
      };

      utterance.onend = () => {
        resetSpeechButton();
        if (speechStatus) speechStatus.textContent = "朗讀完成。這就是長輩在 App 裡聽見的陪伴節奏。";
      };

      utterance.onerror = (event) => {
        resetSpeechButton();
        if (speechStatus) {
          speechStatus.textContent =
            event.error === "canceled"
              ? "已停止朗讀，可以再按一次重新試聽。"
              : "語音播放失敗，請確認裝置音量或改用其他瀏覽器。";
        }
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  /* ---------------- product film fallback ---------------- */

  const video = $("#introVideo");
  const videoFallback = $("#videoFallback");
  let videoChecked = false;

  async function initVideo() {
    if (!video || !videoFallback || videoChecked) return;
    videoChecked = true;
    const src = "./assets/video/intro.mp4";

    try {
      const response = await fetch(src, { method: "HEAD", cache: "no-store" });
      if (!response.ok) return; // keep the designed fallback

      video.hidden = false;
      video.src = src;
      video.addEventListener(
        "loadeddata",
        () => {
          videoFallback.classList.add("is-hidden");
        },
        { once: true }
      );
      video.addEventListener(
        "error",
        () => {
          video.hidden = true;
          videoFallback.classList.remove("is-hidden");
        },
        { once: true }
      );
      video.load();
    } catch (error) {
      // Offline preview or file:// – the designed fallback stays visible.
    }
  }

  initVideo();

  /* ---------------- GSAP motion ---------------- */

  function initMotion() {
    const gsap = window.gsap;
    if (!gsap || reduceMotion.matches) return;

    if (window.ScrollTrigger) {
      gsap.registerPlugin(window.ScrollTrigger);
    }

    const ease = "power3.out";

    gsap.from(".hero-copy > *", {
      y: 28,
      opacity: 0,
      duration: 0.95,
      stagger: 0.085,
      ease,
      delay: 0.08,
      clearProps: "transform"
    });

    gsap.from(".hero-visual", {
      y: 46,
      opacity: 0,
      scale: 0.97,
      duration: 1.15,
      ease,
      delay: 0.18,
      clearProps: "transform"
    });

    if (window.ScrollTrigger) {
      $$("[data-reveal]").forEach((element) => {
        gsap.from(element, {
          y: 38,
          opacity: 0,
          duration: 0.95,
          ease,
          clearProps: "transform",
          scrollTrigger: {
            trigger: element,
            start: "top 88%",
            once: true
          }
        });
      });

      gsap.from(".role-card", {
        y: 44,
        opacity: 0,
        duration: 0.9,
        stagger: 0.12,
        ease,
        clearProps: "transform",
        scrollTrigger: {
          trigger: ".role-flow",
          start: "top 84%",
          once: true
        }
      });
    }

    gsap.to(".device-stage", {
      y: -12,
      duration: 4.8,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut"
    });

    gsap.to(".live-chip", {
      y: -7,
      duration: 3.4,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut"
    });

    gsap.to(".device-ring", {
      rotate: 360,
      duration: 70,
      repeat: -1,
      ease: "none",
      transformOrigin: "50% 50%"
    });
  }

  initMotion();

  /* ---------------- reduced motion ---------------- */

  const onMotionPreferenceChange = () => {
    if (reduceMotion.matches && window.ScrollTrigger) {
      window.ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    }
  };
  reduceMotion.addEventListener?.("change", onMotionPreferenceChange);
})();
