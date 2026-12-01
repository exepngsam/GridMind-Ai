import '@fontsource-variable/oswald';
import '@fontsource-variable/montserrat';
import '@/styles/litho.css';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { ShieldCheck } from 'lucide-react';
import { SolutionCardVisual, SolutionCardVariant } from '@/components/SolutionCardVisual';
import { SiteMode, useGridStore } from '@/store/useGridStore';
import { LithoController, LithoParticleCanvas } from '@/three/LithoParticleCanvas';

gsap.registerPlugin(ScrollTrigger, SplitText);

interface LandingPageProps {
  onSelectMode?: (mode: SiteMode) => Promise<void> | void;
}

const CAPABILITY_COLUMNS = [
  {
    title: 'Forecast',
    items: ['XGBoost Load ML', '24h Solar PV Curves', 'P10–P90 Confidence Bands'],
  },
  {
    title: 'Optimize',
    items: ['OR-Tools Linear Solver', 'Peak Shaving Dispatch', "Jain's Fairness Index"],
  },
  {
    title: 'Validate',
    items: ['Deterministic Safety Gate', '380–1,140 kW Ceilings', 'Zero Transformer Overloads'],
  },
  {
    title: 'Monitor',
    items: ['1 Hz WebSocket Telemetry', '3D Substation Digital Twin', 'Stress Simulation Lab'],
  },
];

interface GuildModuleItem {
  name: string;
  outline?: boolean;
  role: string;
  to: string;
}

const GUILD_ROWS: Array<{
  duration: number;
  reverse?: boolean;
  first?: boolean;
  items: GuildModuleItem[];
}> = [
  {
    duration: 32,
    first: true,
    items: [
      { name: 'OVERVIEW', role: 'Control Room', to: '/overview' },
      { name: 'LIVE MONITOR', outline: true, role: '1 Hz Stream', to: '/live' },
      { name: 'DIGITAL TWIN', role: 'WebGL 3D Bus', to: '/twin' },
      { name: 'SIM LAB', outline: true, role: 'Stress Scenarios', to: '/simulation' },
    ],
  },
  {
    duration: 35,
    reverse: true,
    items: [
      { name: 'FORECAST', role: 'XGBoost ML', to: '/forecast' },
      { name: 'SCHEDULER', outline: true, role: '24h EV Queue', to: '/scheduler' },
      { name: 'OPTIMIZATION', role: 'OR-Tools LP', to: '/optimization' },
      { name: 'RENEWABLES', outline: true, role: 'Solar + BESS', to: '/renewables' },
    ],
  },
  {
    duration: 30,
    items: [
      { name: 'ANALYTICS', role: 'Cost & Carbon', to: '/analytics' },
      { name: 'AI COPILOT', outline: true, role: 'Ops Assistant', to: '/copilot' },
      { name: 'SETTINGS', role: 'Site Modes', to: '/settings' },
      { name: 'VALIDATOR', outline: true, role: 'Hard Limits', to: '/overview' },
    ],
  },
];

export function LandingPage({ onSelectMode }: LandingPageProps) {
  const navigate = useNavigate();
  const overview = useGridStore((s) => s.overview);
  const reducedMotion = useGridStore((s) => s.reducedMotion);

  const [selectedMode, setSelectedMode] = useState<SiteMode>('residential');
  const [entering, setEntering] = useState(false);
  const [loaderHidden, setLoaderHidden] = useState(reducedMotion);
  const [solStats, setSolStats] = useState({ ports: 30, peakCut: 22, fairness: 0.94, uptime: 100 });
  const [solVisible, setSolVisible] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleWrapRef = useRef<HTMLDivElement>(null);
  const descRef = useRef<HTMLParagraphElement>(null);
  const loaderRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLUListElement>(null);
  const solRef = useRef<HTMLElement>(null);

  const ctrlRef = useRef<LithoController | null>(null);
  const introPlayedRef = useRef(false);
  const menuTlRef = useRef<gsap.core.Timeline | null>(null);
  const cursorStateRef = useRef({ targetSize: 16, currentSize: 16, x: -40, y: -40 });

  async function enterMode(mode: SiteMode, targetRoute = '/overview') {
    setEntering(true);
    try {
      await onSelectMode?.(mode);
      navigate(targetRoute);
    } finally {
      setEntering(false);
    }
  }

  // Fit H1 dynamically to full container width & cap at 26% viewport height
  const fitTitle = useCallback(() => {
    const h1 = titleRef.current;
    const container = titleWrapRef.current;
    if (!h1 || !container) return;

    const prevSize = h1.style.fontSize;
    h1.style.display = 'inline-block';
    h1.style.fontSize = '100px';
    const measured = h1.getBoundingClientRect().width;
    h1.style.display = '';
    h1.style.fontSize = prevSize;

    const styles = window.getComputedStyle(container);
    const padX = parseFloat(styles.paddingLeft || '16') + parseFloat(styles.paddingRight || '16');
    const available = Math.max(240, container.clientWidth - padX);
    const fitPx = Math.min((100 * available) / Math.max(1, measured), window.innerHeight * 0.26);
    h1.style.setProperty('--fit', `${fitPx.toFixed(1)}px`);
  }, []);

  // Build intro timeline once loading completes (or run immediately on reducedMotion)
  const playIntro = useCallback(
    (ctrl: LithoController | null) => {
      if (introPlayedRef.current) return;
      introPlayedRef.current = true;

      if (reducedMotion) {
        setLoaderHidden(true);
        if (headerRef.current) headerRef.current.style.opacity = '1';
        if (contentRef.current) contentRef.current.style.opacity = '1';
        if (titleRef.current) titleRef.current.style.opacity = '1';
        if (descRef.current) descRef.current.style.opacity = '1';
        if (ctrl) {
          ctrl.introUniform.value = 1;
          ctrl.camera.position.z = 12;
        }
        return;
      }

      const tl = gsap.timeline();
      if (loaderRef.current) {
        loaderRef.current.style.pointerEvents = 'none';
      }
      const loaderText = loaderRef.current?.querySelector('h3');
      if (loaderText) {
        const splitLoader = new SplitText(loaderText, { type: 'chars' });
        tl.to(splitLoader.chars, {
          y: 200,
          autoAlpha: 0,
          duration: 0.65,
          ease: 'back.in(1.4)',
          stagger: { amount: 0.35 },
        });
      }
      if (loaderRef.current) {
        tl.to(
          loaderRef.current,
          {
            autoAlpha: 0,
            duration: 0.3,
            onComplete: () => setLoaderHidden(true),
          },
          '>-0.15'
        );
      } else {
        setLoaderHidden(true);
      }

      if (contentRef.current) {
        tl.to(contentRef.current, { autoAlpha: 1, duration: 0.5 }, 0.35);
      }
      if (ctrl) {
        tl.to(ctrl.camera.position, { z: 12, duration: 2.6, ease: 'power4.out' }, 0.35);
        tl.to(ctrl.introUniform, { value: 1, duration: 2.6, ease: 'power4.out' }, 0.85);
      }

      if (titleRef.current) {
        const splitTitle = new SplitText(titleRef.current, {
          type: 'lines,words',
          linesClass: 'overflow-hidden',
          wordsClass: 'inline-block',
        });
        tl.set(titleRef.current, { opacity: 1 }, 1.15);
        tl.from(
          splitTitle.words,
          {
            y: 200,
            rotate: 15,
            duration: 1,
            stagger: 0.1,
            ease: 'power4.out',
          },
          1.15
        );
      }

      if (descRef.current) {
        const splitDesc = new SplitText(descRef.current, {
          type: 'words,chars',
          wordsClass: 'inline-block whitespace-nowrap',
        });
        tl.set(descRef.current, { opacity: 1 }, 1.35);
        tl.from(
          splitDesc.chars,
          {
            y: 50,
            rotate: 15,
            autoAlpha: 0,
            duration: 0.5,
            stagger: { amount: 0.45 },
            ease: 'power4.out',
            onComplete: () => splitDesc.revert(),
          },
          1.35
        );
      }

      if (headerRef.current) {
        tl.fromTo(
          headerRef.current,
          { opacity: 0, y: -50 },
          { opacity: 1, y: 0, duration: 0.9, ease: 'power4.out' },
          1.35
        );
      }
    },
    [reducedMotion]
  );

  const handleShapeProgress = useCallback(
    (pct: number) => {
      if (reducedMotion) {
        playIntro(ctrlRef.current);
        return;
      }
      if (!counterRef.current) {
        if (pct >= 100) playIntro(ctrlRef.current);
        return;
      }
      gsap.to(counterRef.current, {
        duration: 0.45,
        innerText: pct,
        snap: { innerText: 1 },
        ease: 'power2.out',
        overwrite: 'auto',
        onComplete: () => {
          if (pct >= 100) {
            playIntro(ctrlRef.current);
          }
        },
      });
    },
    [playIntro, reducedMotion]
  );

  const handleControllerReady = useCallback(
    (ctrl: LithoController) => {
      ctrlRef.current = ctrl;

      // Setup ScrollTrigger morph + 3D object path + dust rotation once controller exists
      const isMobile = window.innerWidth <= 768;
      const sectionH = window.innerHeight * (isMobile ? 1.3 : 1.5);
      const scalePos = isMobile ? 0.5 : 1;

      if (contentRef.current) {
        gsap.to(ctrl.progressUniform, {
          value: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: contentRef.current,
            scrub: reducedMotion ? true : 1,
            start: 'top top',
            end: `+=${sectionH * 2}`,
          },
        });

        const pathTl = gsap.timeline({
          scrollTrigger: {
            trigger: contentRef.current,
            scrub: reducedMotion ? true : 1,
            start: 'top top',
            end: `+=${(sectionH * 2 * 7) / 6}`,
          },
        });
        pathTl
          .fromTo(
            ctrl.cloud.position,
            { x: 0, y: 2.45 * scalePos, z: 0 },
            { x: 0, y: -1.1 * scalePos, z: 0, duration: 1, ease: 'power3.inOut' }
          )
          .to(ctrl.cloud.position, {
            x: 5.3 * scalePos,
            y: -0.4 * scalePos,
            z: 0,
            duration: 1,
            ease: 'power3.inOut',
          });

        gsap.to(ctrl.dust.rotation, {
          x: Math.PI * 2,
          y: Math.PI * 2,
          ease: 'none',
          scrollTrigger: {
            trigger: contentRef.current,
            scrub: reducedMotion ? true : 1,
            start: 'top top',
            end: 'bottom bottom',
          },
        });
      }

      if (reducedMotion || (counterRef.current && Number(counterRef.current.textContent) >= 100)) {
        playIntro(ctrl);
      }
    },
    [playIntro, reducedMotion]
  );

  const handleWebGLFallback = useCallback(() => {
    playIntro(null);
  }, [playIntro]);

  // Main GSAP setup: FitTitle, 25% fonts step, ScrollSmoother, ScrollTrigger reveals, marquees, dropdown, failsafe
  useEffect(() => {
    const ctx = gsap.context(() => {
      // Fit headline after fonts load & on resize
      document.fonts.ready.then(() => {
        fitTitle();
        handleShapeProgress(25);
      });
      window.addEventListener('resize', fitTitle);

      // SplitText scroll reveals for .words-splitted blocks
      const isMobile = window.innerWidth <= 768;
      const revealEls = gsap.utils.toArray<HTMLElement>('.words-splitted');
      revealEls.forEach((el) => {
        const split = new SplitText(el, {
          type: 'chars,words',
          wordsClass: 'overflow-hidden',
          charsClass: 'inline-block',
        });
        if (reducedMotion) return;
        const amount = parseFloat(el.dataset.amount || '1');
        gsap.set(split.chars, { autoAlpha: 0, y: 100 });
        gsap.to(split.chars, {
          y: 0,
          rotate: 0,
          autoAlpha: 1,
          duration: 0.75,
          stagger: { amount: amount / 2 },
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: isMobile ? 'top 65%' : 'top 90%',
            once: true,
          },
        });
      });

      // Infinite marquees (.litho-strip) slowing smoothly on hover
      const strips = gsap.utils.toArray<HTMLElement>('.litho-strip');
      strips.forEach((strip) => {
        const dur = parseFloat(strip.dataset.duration || '30');
        const reverse = strip.dataset.direction === 'reverse';
        const tween = gsap.to(strip, {
          keyframes: { xPercent: reverse ? [-25, 0] : [0, -25] },
          duration: dur,
          repeat: -1,
          ease: 'none',
          paused: reducedMotion,
        });
        const onEnter = () =>
          gsap.to(tween, { timeScale: 0.15, duration: 0.5, ease: 'power3.out' });
        const onLeave = () => gsap.to(tween, { timeScale: 1, duration: 0.5, ease: 'power3.out' });
        strip.addEventListener('mouseenter', onEnter);
        strip.addEventListener('mouseleave', onLeave);
      });

      // Dropdown menu staggered timeline
      const dd = dropdownRef.current;
      if (dd) {
        const items = dd.querySelectorAll('li');
        const menuTl = gsap.timeline({
          paused: true,
          onStart: () => {
            gsap.set(dd, { autoAlpha: 1 });
          },
          onReverseComplete: () => {
            gsap.set(dd, { autoAlpha: 0 });
          },
        });
        if (window.innerWidth < 1024) {
          menuTl.to(dd, { backgroundColor: 'rgba(12, 10, 7, 0.94)', duration: 0.25 }, 0);
        }
        menuTl.from(
          items,
          {
            duration: 0.5,
            ease: 'back.out(1.2)',
            autoAlpha: 0,
            y: -40,
            stagger: { amount: 0.2 },
          },
          0
        );
        menuTlRef.current = menuTl;
      }
    }, rootRef);

    // Custom 16px difference-blend cursor dot lerp + [data-cursor] growth
    let cursorRaf = 0;
    const onMouseMove = (e: MouseEvent) => {
      cursorStateRef.current.x = e.clientX;
      cursorStateRef.current.y = e.clientY;
    };
    const onMouseOver = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest(
        '[data-cursor]'
      ) as HTMLElement | null;
      if (target) {
        const val = parseFloat(target.dataset.cursor || '16');
        cursorStateRef.current.targetSize = val;
        ctrlRef.current?.setCursorTargetSize(val, 0);
      } else {
        cursorStateRef.current.targetSize = 16;
        ctrlRef.current?.setCursorTargetSize(16, 1);
      }
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseover', onMouseOver, { passive: true });

    let prev = performance.now();
    const tickCursor = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (cursorRef.current && window.innerWidth >= 1024) {
        const st = cursorStateRef.current;
        st.currentSize += (st.targetSize - st.currentSize) * Math.min(1, dt * 10);
        cursorRef.current.style.left = `${st.x}px`;
        cursorRef.current.style.top = `${st.y}px`;
        cursorRef.current.style.width = `${st.currentSize}px`;
      }
      cursorRaf = requestAnimationFrame(tickCursor);
    };
    cursorRaf = requestAnimationFrame(tickCursor);

    // 9s failsafe guarantees content never stays hidden
    const failsafe = window.setTimeout(() => {
      playIntro(ctrlRef.current);
      if (headerRef.current) headerRef.current.style.opacity = '1';
      if (contentRef.current) contentRef.current.style.opacity = '1';
      if (titleRef.current) titleRef.current.style.opacity = '1';
      if (descRef.current) descRef.current.style.opacity = '1';
      setLoaderHidden(true);
    }, 9000);

    return () => {
      window.clearTimeout(failsafe);
      cancelAnimationFrame(cursorRaf);
      window.removeEventListener('resize', fitTitle);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseover', onMouseOver);
      ScrollTrigger.getAll().forEach((st) => st.kill());
      ctx.revert();
    };
  }, [fitTitle, handleShapeProgress, playIntro, reducedMotion]);

  // Count-up stats for #modes section
  useEffect(() => {
    const el = solRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSolVisible(true);
      },
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!solVisible) return;
    const portsTarget = selectedMode === 'residential' ? 30 : 100;
    const cutTarget = Math.round(overview?.comparison.peak_reduction_pct ?? 22);
    const fairTarget = overview?.comparison.optimized_fairness ?? 0.94;
    if (reducedMotion) {
      setSolStats({ ports: portsTarget, peakCut: cutTarget, fairness: fairTarget, uptime: 100 });
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 1000);
      const ek = 1 - Math.pow(1 - k, 3);
      setSolStats({
        ports: Math.round(portsTarget * ek),
        peakCut: Math.round(cutTarget * ek),
        fairness: Number((fairTarget * ek).toFixed(2)),
        uptime: Number((100 * ek).toFixed(1)),
      });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [overview, reducedMotion, selectedMode, solVisible]);

  const scrollToHash = (hash: string) => {
    menuTlRef.current?.reverse();
    document.querySelector(hash)?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  const txUtil = overview?.transformer_utilization_pct ?? 42.8;
  const safeKw = overview?.safe_import_kw ?? (selectedMode === 'residential' ? 380 : 1140);

  return (
    <div ref={rootRef} className="litho-page has-custom-cursor">
      {/* WebGL 60k Particle Cloud + 700 Dust + Twinkling Dot Grain Postprocessing */}
      <LithoParticleCanvas
        reducedMotion={reducedMotion}
        onProgress={handleShapeProgress}
        onControllerReady={handleControllerReady}
        onFallback={handleWebGLFallback}
      />

      {/* Custom 16px Difference Cursor Dot (Desktop >= 1024px) */}
      <div ref={cursorRef} id="litho-cursor" aria-hidden="true" />

      {/* Loader */}
      {!loaderHidden && (
        <div ref={loaderRef} id="litho-loader">
          <h3>GRIDMIND LITHO</h3>
          <span ref={counterRef} id="counter">
            0
          </span>
          <span>%</span>
        </div>
      )}

      {/* Fixed Header */}
      <header ref={headerRef} id="main-header" style={{ opacity: reducedMotion ? 1 : 0 }}>
        <nav aria-label="Primary navigation">
          <a
            href="#home"
            data-cursor="400"
            className="litho-logo"
            aria-label="GRIDMIND home"
            onClick={(e) => {
              e.preventDefault();
              scrollToHash('#home');
            }}
          >
            GRIDMIND
            <i aria-hidden="true" />
          </a>

          <ul className="litho-nav-list">
            <li>
              <Link to="/overview" data-cursor="100">
                Control Room
              </Link>
            </li>
            <li>
              <Link to="/live" data-cursor="100">
                Live 1Hz
              </Link>
            </li>
            <li className="hidden sm:block">
              <button
                type="button"
                data-cursor="100"
                onClick={() =>
                  setSelectedMode((m) => (m === 'residential' ? 'it_park' : 'residential'))
                }
              >
                {selectedMode === 'residential' ? '500 kVA' : '1,500 kVA'}
              </button>
            </li>
            <li
              className="litho-has-dropdown"
              onMouseEnter={() => {
                if (window.innerWidth >= 1024) menuTlRef.current?.play();
              }}
              onMouseLeave={() => {
                if (window.innerWidth >= 1024) menuTlRef.current?.reverse();
              }}
            >
              <button
                type="button"
                className="litho-burger"
                data-cursor="100"
                aria-label="Menu"
                onClick={() => {
                  const tl = menuTlRef.current;
                  if (!tl) return;
                  if (tl.progress() > 0.1 && !tl.reversed()) tl.reverse();
                  else tl.play();
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M3 6h18M3 12h18M3 18h18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>

              <ul ref={dropdownRef} className="litho-dropdown">
                <li>
                  <a
                    href="#home"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToHash('#home');
                    }}
                  >
                    Home
                  </a>
                </li>
                <li>
                  <a
                    href="#craft"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToHash('#craft');
                    }}
                  >
                    Craft
                  </a>
                </li>
                <li>
                  <a
                    href="#guild"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToHash('#guild');
                    }}
                  >
                    Suite
                  </a>
                </li>
                <li>
                  <a
                    href="#modes"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToHash('#modes');
                    }}
                  >
                    Modes
                  </a>
                </li>
                <li className="litho-close">
                  <button type="button" onClick={() => menuTlRef.current?.reverse()}>
                    <span>close</span>
                  </button>
                </li>
              </ul>
            </li>
          </ul>
        </nav>
      </header>

      {/* Smooth Scroll Wrapper & Content */}
      <div id="smooth-wrapper" className="relative z-10">
        <div id="smooth-content">
          <main ref={contentRef} id="content" style={{ opacity: reducedMotion ? 1 : 0 }}>
            {/* SECTION 1: HERO (Pavilion Particle Cloud) */}
            <section id="home">
              <div ref={titleWrapRef} className="litho-home-inner">
                <h1
                  ref={titleRef}
                  id="main-title"
                  className="litho-title"
                  style={{ opacity: reducedMotion ? 1 : 0 }}
                >
                  CHARGE <span className="litho-text-outline">WITH</span> LIGHT
                </h1>
                <div className="flex flex-wrap items-end justify-between gap-6">
                  <p
                    ref={descRef}
                    id="main-description"
                    className="litho-subtitle"
                    style={{ opacity: reducedMotion ? 1 : 0 }}
                  >
                    We shape <strong>spatial energy</strong> where building demand meets{' '}
                    <strong>live AI dispatch</strong>, keeping every EV feeder{' '}
                    <strong>safely below limits.</strong>
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#d9b892]/30 bg-[#0c0a07]/80 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#d9b892]">
                      <span className="h-2 w-2 rounded-full bg-[#10b981] animate-pulse" />
                      <span>
                        1 Hz · {overview?.sim_clock_label ?? 'LIVE'} · {txUtil.toFixed(1)}% /{' '}
                        {Math.round(safeKw)} kW
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={entering}
                      data-cursor="100"
                      onClick={() => void enterMode(selectedMode, '/overview')}
                      className="inline-flex items-center justify-center rounded-full bg-[#f4ece2] px-6 py-2.5 text-[13px] font-semibold tracking-[0.06em] uppercase text-[#120f0b] hover:bg-[#d9b892] transition-colors"
                    >
                      {entering ? 'Launching...' : 'Enter Control Room →'}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION 2: CAPABILITIES (Ribbed Dome Particle Morph) */}
            <section id="craft">
              <div className="litho-ov">
                <h3 className="litho-marquee litho-strip" data-duration="30">
                  {[0, 1, 2, 3].map((rep) => (
                    <span key={rep} className="inline-flex items-center">
                      <span className="litho-text-outline">Our craft</span>
                      <span>Our craft</span>
                    </span>
                  ))}
                </h3>
              </div>

              <div className="litho-container">
                <div className="litho-cols">
                  {CAPABILITY_COLUMNS.map((col) => (
                    <div key={col.title} className="words-splitted" data-amount="1">
                      <h3>{col.title}</h3>
                      <ul>
                        {col.items.map((item) => (
                          <li key={item} data-cursor="60">
                            <div>{item}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* SECTION 3: SUITE & MODULES (Ionic Telemetry Column Morph) */}
            <section id="guild">
              <div className="litho-container">
                <div className="litho-guild-copy words-splitted" data-amount="3">
                  <h2 className="litho-title">
                    OUR
                    <br />
                    <span className="litho-text-outline">GRIDMIND</span>
                    <br />
                    SUITE
                  </h2>
                  <p className="litho-subtitle">
                    A deterministic stack of <strong>forecasters</strong>,{' '}
                    <strong>LP solvers</strong> and <strong>safety validators</strong>, united by
                    real-time control to turn peak chaos into balanced energy dispatch.
                  </p>
                </div>
              </div>

              <div className="litho-ov">
                {GUILD_ROWS.map((row, rowIdx) => (
                  <h3
                    key={rowIdx}
                    className={`litho-strip-row litho-strip ${row.first ? 'first' : ''}`}
                    data-duration={row.duration}
                    data-direction={row.reverse ? 'reverse' : undefined}
                  >
                    {[0, 1, 2, 3].map((rep) => (
                      <span key={rep} className="inline-flex items-start">
                        {row.items.map((m, idx) => (
                          <span key={`${rep}-${idx}`} className="litho-member">
                            <span className="litho-who">
                              <span
                                className={
                                  m.outline ? 'litho-name litho-text-outline' : 'litho-name'
                                }
                              >
                                {m.name}
                              </span>
                              <span className="litho-role">{m.role}</span>
                              <Link to={m.to} className="litho-in" data-cursor="60">
                                open →
                              </Link>
                            </span>
                          </span>
                        ))}
                      </span>
                    ))}
                  </h3>
                ))}
              </div>
            </section>

            {/* SECTION 4: BLENDED GRIDMIND OPERATING MODES & TELEMETRY */}
            <section ref={solRef} id="modes" className="litho-container py-20">
              <div className="flex flex-wrap items-end justify-between gap-6 border-t border-[#d9b892]/25 pt-12">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#d9b892]">
                    [OPERATING MODES · DETERMINISTIC VALIDATOR]
                  </span>
                  <h2 className="mt-3 litho-title !text-[42px] md:!text-[64px]">
                    CHOOSE SITE TOPOLOGY
                  </h2>
                </div>
                <button
                  type="button"
                  data-cursor="100"
                  onClick={() => void enterMode(selectedMode, '/overview')}
                  className="rounded-full border border-[#f4ece2]/35 bg-[#f4ece2] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#120f0b] hover:bg-[#d9b892] transition-colors"
                >
                  Launch Control Room ›
                </button>
              </div>

              <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    variant: 'residential' as SolutionCardVariant,
                    tag: '[RESIDENTIAL MODE]',
                    title: 'Residential\nComplexes',
                    body: '120 apartments · 30 AC ports @ 7.4 kW · 500 kVA transformer (380 kW safe ceiling).',
                    onClick: () => void enterMode('residential', '/overview'),
                  },
                  {
                    variant: 'it_park' as SolutionCardVariant,
                    tag: '[COMMERCIAL IT PARK]',
                    title: 'Workplace &\nIT Park Fleets',
                    body: '3,000 employees · 90 AC @ 11 kW + 10 DC @ 30 kW · 1,500 kVA transformer & solar/BESS.',
                    onClick: () => void enterMode('it_park', '/overview'),
                  },
                  {
                    variant: 'simulation' as SolutionCardVariant,
                    tag: '[SIMULATION LAB]',
                    title: 'Deterministic\nStress Scenarios',
                    body: 'Inject +30 EV surges, 30% transformer derates, charger faults, and grid islanding.',
                    onClick: () => void enterMode(selectedMode, '/simulation'),
                  },
                ].map((card, cardIdx) => (
                  <button
                    key={card.tag}
                    type="button"
                    data-cursor="60"
                    onClick={card.onClick}
                    className={`group relative min-h-[350px] md:h-[390px] rounded-[14px] border border-[#d9b892]/20 bg-[#19140e]/85 backdrop-blur-md p-5 text-left flex flex-col justify-between gap-3 hover:border-[#d9b892]/60 transition-colors ${
                      cardIdx === 2 ? 'sm:col-span-2 lg:col-span-1' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 shrink-0">
                      <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#d9b892]">
                        {card.tag}
                      </span>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#f4ece2] text-[#120f0b] font-semibold transition-transform duration-300 group-hover:-rotate-45">
                        →
                      </span>
                    </div>

                    <SolutionCardVisual variant={card.variant} reducedMotion={reducedMotion} />

                    <div>
                      <h3 className="font-['Oswald_Variable'] text-[26px] font-semibold leading-[1.08] tracking-wide text-[#f4ece2] whitespace-pre-line">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-[12.5px] leading-[1.45] text-[#b9a993]">
                        {card.body}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              {/* 4 Stats Row + Validator Integrity Footer */}
              <div className="mt-12 border-t border-[#d9b892]/20 grid grid-cols-2 md:grid-cols-4 gap-6 pt-6">
                {[
                  { val: `${solStats.ports}`, label: 'Charging ports simulated' },
                  { val: `${solStats.peakCut}%`, label: 'Peak demand reduction' },
                  { val: `${solStats.fairness.toFixed(2)}`, label: "Jain's fairness index" },
                  { val: `${solStats.uptime.toFixed(1)}%`, label: 'Validator compliance' },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="font-['Oswald_Variable'] text-[40px] font-semibold leading-none text-[#f4ece2]">
                      {s.val}
                    </div>
                    <div className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#b9a993]">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-10 pt-5 border-t border-[#d9b892]/15 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-[#b9a993]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#d9b892]" aria-hidden="true" />
                  All telemetry figures are SIMULATED &amp; deterministic validator-checked
                </span>
                <span>LITHO × GRIDMIND AI</span>
              </div>
            </section>

            <div id="litho-end" />
          </main>
        </div>
      </div>
    </div>
  );
}
