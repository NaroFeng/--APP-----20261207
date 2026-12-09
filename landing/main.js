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
      alt: "樂活在地通提醒中心：超大即時時鐘與農曆、今日提醒與喝水摘要、時段分組用藥提醒"
    },
    water: {
      src: "./assets/screenshots/water.png",
      alt: "手機版喝水管家，保溫杯水波顯示今日喝水進度與達標金幣"
    },
    snake: {
      src: "./assets/screenshots/snake.png",
      alt: "手機版 165 防詐知識貪吃蛇，立體方向鍵、計分板與防詐問答"
    },
    town: {
      src: "./assets/screenshots/town.png",
      alt: "我的生活．小鎮明信片：紀錄每日生活次數合成金門建築並分享明信片"
    }
  };

  const heroShot = $("#heroShot");
  const heroScreen = $("#heroScreen");
  const heroDevice = $(".device");
  const shotButtons = $$(".shot-btn[data-shot]");
  let currentShot = "main";
  let switchTimer = null;

  /* auto switch the hero frame ratio by the screenshot natural aspect ratio */
  function applyDeviceOrientation(image) {
    if (!heroDevice || !image) return;
    const width = image.naturalWidth || 0;
    const height = image.naturalHeight || 0;
    if (!width || !height) return;
    const portrait = height > width;
    heroDevice.classList.toggle("is-portrait", portrait);
    heroDevice.classList.toggle("is-landscape", !portrait);
  }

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
      applyDeviceOrientation(loader);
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

  /* initial orientation: portrait / landscape frame on first paint */
  function initHeroOrientation() {
    if (!heroShot || !heroDevice) return;

    heroShot.addEventListener("load", () => applyDeviceOrientation(heroShot));

    if (!heroShot.getAttribute("src") && SHOTS[currentShot]) {
      heroShot.src = SHOTS[currentShot].src;
    }

    if (heroShot.complete && heroShot.naturalWidth > 0) {
      applyDeviceOrientation(heroShot);
      return;
    }

    const probe = new Image();
    probe.onload = () => applyDeviceOrientation(probe);
    probe.onerror = () => {};
    probe.src = SHOTS[currentShot].src;
  }

  initHeroOrientation();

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

  const sections = ["video"]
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

  /* ---------------- product film ---------------- */

  const introVideo = $("#introVideo");
  const videoFallback = $("#videoFallback");
  const videoStage = $("#videoStage");

  function initVideo() {
    if (!introVideo || !videoFallback) return;

    const videoShell = introVideo.closest(".video-shell");

    const showVideo = () => {
      introVideo.hidden = false;
      introVideo.style.display = "block";
      if (videoStage) videoStage.hidden = false;
      videoFallback.hidden = false;
      videoFallback.style.display = "";
      if (videoShell) {
        videoShell.classList.add("has-video");
        videoShell.classList.toggle("is-portrait", introVideo.videoHeight > introVideo.videoWidth);
      }
    };

    const showPoster = () => {
      introVideo.hidden = true;
      introVideo.style.display = "none";
      if (videoStage) videoStage.hidden = true;
      videoFallback.hidden = false;
      videoFallback.style.display = "";
      if (videoShell) videoShell.classList.remove("has-video", "is-portrait");
    };

    // 預設顯示海報封面；確認 ./assets/video/intro.mp4 存在且可播放後，在圖框右側展開播放器。
    showPoster();

    introVideo.addEventListener("loadedmetadata", showVideo, { once: true });
    introVideo.addEventListener("canplay", showVideo, { once: true });
    introVideo.addEventListener("error", showPoster, { once: true });

    try {
      introVideo.preload = "metadata";
      introVideo.src = "./assets/video/intro.mp4";
      introVideo.load();
    } catch (error) {
      showPoster();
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
