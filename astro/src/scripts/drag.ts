// Process cards: Embla with its defaults (snap to the nearest card, trimmed ends, no loop, 1:1 drag; direction follows the page's dir),
// which is what the reference's carousel does when dragged and released. Embla measures every slide when
// it starts, which forces a layout, so it is fetched and started when the carousel is a viewport away
// rather than during page load.
const viewport = document.querySelector<HTMLElement>("[data-process-viewport]");
if (viewport) {
  const io = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      io.disconnect();
      void import("embla-carousel").then(({ default: EmblaCarousel }) => {
        const rtl = getComputedStyle(viewport).direction === "rtl";
        const embla = EmblaCarousel(viewport, { direction: rtl ? "rtl" : "ltr" });
        const jump = matchMedia("(prefers-reduced-motion: reduce)");
        viewport.addEventListener("keydown", (e) => {
          // With a modifier held the arrows are the browser's back and forward.
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          if ((e.key === "ArrowRight") !== rtl) embla.scrollNext(jump.matches);
          else embla.scrollPrev(jump.matches);
        });
      });
    },
    { rootMargin: "100% 0px" },
  );
  io.observe(viewport);
}
