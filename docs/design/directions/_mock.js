// P39 mockup renderer. A variant page sets window.VARIANT = { mark(size, tone), hybrid(), modeIcon(kind) }
// and loads this file. ?theme=light|dark picks the phone screens' theme; the hub is always dark.
(function () {
  const V = window.VARIANT;
  const icons = {
    hub: '<path d="M6 9h20v13H6Z M3 25h26"/>',
    node: '<path d="M11 4h10v24H11Z M14 8h4"/><circle cx="16" cy="15" r="3"/>',
    alerts: '<path d="M9 21V14a7 7 0 0 1 14 0v7l2 3H7Z M14 27h4"/>',
  };
  V.modeIcon = V.modeIcon || ((k) => `<svg width="36" height="36" viewBox="0 0 32 32" fill="none" stroke="var(--accent-line)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${icons[k]}</svg>`);
  const theme = new URLSearchParams(location.search).get("theme") === "light" ? "light" : "dark";

  const scene = {
    kitchen: `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice"><rect width="400" height="250" fill="#2a2019"/><rect y="170" width="400" height="80" fill="#1d1612"/><rect x="230" y="120" width="120" height="60" rx="4" fill="#3a2d23"/><rect x="245" y="112" width="40" height="8" rx="2" fill="#555"/><path d="M262 112c8-22 26-28 18-54 20 18 22 40 8 54Z" fill="#f08a3a"/><path d="M270 112c4-12 12-16 9-30 10 10 11 22 4 30Z" fill="#ffd27a"/><path d="M180 30c60-10 120 20 210 0" stroke="#8a807a" stroke-opacity=".55" stroke-width="26" fill="none" stroke-linecap="round"/><path d="M150 70c70-8 140 14 240-4" stroke="#8a807a" stroke-opacity=".35" stroke-width="20" fill="none" stroke-linecap="round"/><rect x="40" y="60" width="90" height="70" rx="4" fill="#3b4652" opacity=".6"/></svg>`,
    living: `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice"><rect width="400" height="250" fill="#231b15"/><circle cx="330" cy="70" r="90" fill="#f2a54a" opacity=".12"/><rect x="310" y="60" width="26" height="110" fill="#3a2d23"/><path d="M300 60h46l-8-26h-30Z" fill="#f2c27a"/><rect x="60" y="130" width="210" height="70" rx="18" fill="#4a3a2e"/><rect x="50" y="115" width="230" height="30" rx="14" fill="#55443a"/><rect y="200" width="400" height="50" fill="#1a1410"/></svg>`,
    counter: `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice"><rect width="400" height="250" fill="#2b221b"/><rect y="150" width="400" height="20" fill="#5a4a3c"/><rect y="170" width="400" height="80" fill="#201913"/><ellipse cx="200" cy="140" rx="46" ry="16" fill="#c99760"/><circle cx="160" cy="118" r="16" fill="#c99760"/><path d="M148 106l4-14 8 10Z M166 104l8-12 2 14Z" fill="#c99760"/><path d="M244 138c24 0 30-30 18-40" stroke="#c99760" stroke-width="7" fill="none" stroke-linecap="round"/></svg>`,
    nursery: `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice"><rect width="400" height="250" fill="#1f1915"/><g fill="none" stroke="#8fb4ff" stroke-width="5" stroke-linecap="round" opacity=".8"><path d="M60 125v0M80 110v30M100 90v70M120 115v20M140 80v90M160 100v50M180 70v110M200 95v60M220 85v80M240 110v30M260 100v50M280 118v14M300 105v40M320 120v10M340 125v0"/></g><text x="200" y="220" text-anchor="middle" fill="#b3a28c" font-size="16" font-family="sans-serif">Nursery mic</text></svg>`,
  };

  const tile = (cls, img, room, verdict, sub, where) => `
    <article class="tile ${cls}"><div class="cam">${scene[img]}<span class="room">${room}</span></div>
      <div class="meta"><div class="row"><span class="verdict">${verdict}</span>${where}</div><span class="muted">${sub}</span></div></article>`;
  const dev = `<span class="where device">On this laptop</span>`;
  const cld = `<span class="where cloud">Cloud confirmed</span>`;

  const hub = `
  <section id="hub" class="screen theme-dark">
    <header class="hub-header">${V.mark(40, "dark")}<span class="brand">Hearthguard</span>
      <span class="pill">Maple Street home</span><span class="spacer"></span>
      <span class="pill"><span class="dot"></span>Gemini Nano ready</span>
      <button class="btn">Rules</button><button class="btn">Sign out</button></header>
    <div class="hub-body">
      ${V.hybrid()}
      <div class="hub-main">
        <section><div class="section-head"><h2>Cameras and mics</h2><span class="spacer"></span><button class="btn">+ Add a camera</button></div>
          <div class="tiles">
            ${tile("alarm", "kitchen", "Kitchen", "Unattended fire", "On-device: match 82% · Cloud: confirmed 91%", cld)}
            ${tile("awake", "living", "Living room", "All quiet", "Last checked 22:04", dev)}
            ${tile("", "counter", "Kitchen counter", "Cat on the counter", "Played “bark” on this camera", dev)}
            ${tile("", "nursery", "Nursery", "Baby crying", "Sound checked in the cloud", cld)}
          </div></section>
        <aside class="side">
          <section class="panel"><h2 style="font-size:22px">Events</h2>
            <ul class="events">
              <li><span class="t">22:02 · Kitchen</span><span class="crit">Unattended fire</span><span>${cld}</span></li>
              <li><span class="t">21:40 · Kitchen counter</span><span>Cat on the counter → bark</span><span>${dev}</span></li>
              <li><span class="t">20:15 · Nursery</span><span>Baby crying</span><span>${cld}</span></li>
              <li><span class="t">19:02 · Living room</span><span>Nobody fell. Rejected on-device.</span><span>${dev}</span></li>
            </ul></section>
          <section class="panel"><h2 style="font-size:22px">While you were out</h2>
            <p class="muted" style="margin:10px 0 0">Quiet afternoon. The cat was on the counter twice and left after the bark. One fire alert at 22:02, confirmed in the cloud.</p>
            <p style="margin:10px 0 0">${dev}</p></section>
        </aside>
      </div>
    </div>
  </section>`;

  const alert = `
  <section id="alert" class="screen theme-${theme}">
    <div class="appbar">${V.mark(28, theme)}<span class="brand">Hearthguard</span><span class="spacer"></span><span class="muted" style="font-size:14px">All alerts</span></div>
    <header class="alert-head"><div class="where-when">Kitchen · 22:02</div><h1>Unattended fire</h1>
      <p>Smoke by the stove, and nobody has been in the kitchen for 6 minutes.</p></header>
    <div class="alert-body">
      <div class="snap">${scene.kitchen}</div>
      <p class="verdicts" style="margin:0">On-device: match 82% · Cloud: confirmed 91%</p>
      <div class="escalate">If nobody answers, Dana gets this alert in <b>0:42</b>.</div>
      <div class="ack"><button class="btn primary">Seen it</button><button class="btn">False alarm</button></div>
      <button class="btn">Read aloud</button>
    </div>
  </section>`;

  const first = `
  <section id="first" class="screen theme-${theme}">
    <div class="first">${V.mark(64, theme)}
      <h1>What is this device?</h1>
      <p class="lede">Pick once per device. You can switch any time from the header.</p>
      <div class="modes">
        <div class="mode">${V.modeIcon("hub")}<div><strong>Hub</strong><span>This laptop watches</span></div></div>
        <div class="mode">${V.modeIcon("node")}<div><strong>Camera node</strong><span>This phone is a camera</span></div></div>
        <div class="mode">${V.modeIcon("alerts")}<div><strong>Alerts</strong><span>Get alerts on this phone</span></div></div>
      </div>
      <div class="foot"><button class="btn primary">Try the demo</button><span class="muted" style="font-size:14px;text-align:center">Pictures stay home unless something is wrong.</span></div>
    </div>
  </section>`;

  document.body.innerHTML = hub + alert + first;
})();
