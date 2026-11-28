// Phone or laptop? (P78, mode picker): only steers which card the picker highlights, never what works.
type UAData = { mobile?: boolean };

export function isPhone(
  nav: Navigator = navigator,
  mq: (q: string) => boolean = (q) => typeof matchMedia === "function" && matchMedia(q).matches,
): boolean {
  const ua = (nav as Navigator & { userAgentData?: UAData }).userAgentData;
  if (ua && typeof ua.mobile === "boolean") return ua.mobile;
  return mq("(pointer: coarse)") && mq("(max-width: 820px)");
}
