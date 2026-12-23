// The header takes the colour of the section under it, the pill that of the one under the bottom edge, and the pill's
// link lights for the section being read. Used by the scroll scenes, and on its own when reduced motion loads none.
export function navUpdater() {
  const root = document.documentElement;
  const sections = [...document.querySelectorAll<HTMLElement>("[data-navbar-theme]")];
  const spy = [...document.querySelectorAll<HTMLAnchorElement>("[data-pill] a")];

  const themeAt = (y: number) =>
    sections.find((s) => {
      const r = s.getBoundingClientRect();
      return r.top <= y && r.bottom > y;
    })?.dataset.navbarTheme;

  /** `flipped`: the header colour of a scene whose sky changes tone part-way. */
  return (flipped?: string) => {
    root.dataset.navTheme = flipped ?? themeAt(40) ?? "light";
    root.dataset.pillTheme = themeAt(innerHeight - 40) ?? "dark";
    // The last section whose top has passed 42% down the screen stays current (reference switches
    // between 372 and 380px at 900 tall), so News stays lit over the scene after it.
    const mid = innerHeight * 0.42;
    const current = spy.findLast((a) => (document.getElementById(a.hash.slice(1))?.getBoundingClientRect().top ?? Infinity) <= mid);
    for (const a of spy) {
      if (a === current) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
  };
}
