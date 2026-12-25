/* ==========================================================================
   Intro page motion
   The copies slide out from behind the sheet once, then each step you scroll to
   writes its own part of the invoice. Scrolling back up takes it out again.
   Without GSAP, or with reduced motion on, the finished sheet simply shows.
   ========================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  const { gsap, ScrollTrigger } = window;
  if (!gsap || !ScrollTrigger) { root.classList.remove('motion'); return; }

  gsap.registerPlugin(ScrollTrigger);
  window.introReady = true;

  const ROOM = '(prefers-reduced-motion: no-preference) and (min-height: 600px)';
  const mm = gsap.matchMedia();

  const build = (start) => () => {
    root.classList.add('motion');

    // One entrance. The end positions match .copy-canary and .copy-pink in intro.css.
    const fan = { duration: .5, ease: 'power4.out' };
    gsap.fromTo('.copy-canary', { x: 0, y: 0, rotation: 0 }, { x: 7, y: 8, rotation: .65, delay: .1, ...fan });
    gsap.fromTo('.copy-pink', { x: 0, y: 0, rotation: 0 }, { x: 14, y: 16, rotation: 1.3, delay: .16, ...fan });

    document.querySelectorAll('.step').forEach((step) => {
      const parts = Array.from(document.querySelectorAll(`[data-fill="${step.dataset.step}"]`));
      // Line by line: everything in one row of the table appears together
      const lines = [...new Set(parts.map((el) => el.closest('.f-row') || el))];
      const stagger = (i, el) => lines.indexOf(el.closest('.f-row') || el) * .05;
      const scrollTrigger = { trigger: step.querySelector('h2'), start, toggleActions: 'play none none reverse' };
      if (parts[0].classList.contains('f-stamp')) {
        gsap.fromTo(parts, { opacity: 0, scale: 1.8, rotation: -12 }, { opacity: .85, scale: 1, rotation: -12, duration: .28, ease: 'power4.out', scrollTrigger });
      } else {
        gsap.fromTo(parts, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .35, ease: 'power4.out', stagger, scrollTrigger });
      }
    });

    return () => root.classList.remove('motion');
  };

  mm.add(`${ROOM} and (min-width: 861px)`, build('top 75%'));
  mm.add(`${ROOM} and (max-width: 860px)`, build('top 82%'));

  // The web font changes line heights, so measure again once it's in
  document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
