(function () {
  const MODES = [
    { btn: "mode-draft", app: "app-draft" },
    { btn: "mode-guess", app: "app-guess", event: "guessmode:shown" },
    { btn: "mode-flags", app: "app-flags", event: "flagsmode:shown" },
    { btn: "mode-memory", app: "app-memory", event: "memorymode:shown" },
    { btn: "mode-grid", app: "app-grid", event: "gridmode:shown" },
    { btn: "mode-connections", app: "app-connections", event: "connectionsmode:shown" },
    { btn: "mode-link", app: "app-link", event: "linkmode:shown" },
    { btn: "mode-nations", app: "app-nations", event: "nationsmode:shown" },
    { btn: "mode-penalties", app: "app-penalties", event: "penaltiesmode:shown" },
    { btn: "mode-arena", app: "app-arena", event: "arenamode:shown" },
    { btn: "mode-career", app: "app-career", event: "career:shown" },
    { btn: "mode-museum", app: "app-museum", event: "museum:shown" },
  ].map((m) => ({
    ...m,
    btnEl: document.getElementById(m.btn),
    appEl: document.getElementById(m.app),
  }));

  function show(target) {
    const previous = MODES.find((m) => !m.appEl.hidden);
    if (previous && previous !== target && previous.event) {
      document.dispatchEvent(new CustomEvent(previous.event.replace(":shown", ":hidden")));
    }
    for (const m of MODES) {
      const active = m === target;
      m.appEl.hidden = !active;
      m.btnEl.classList.toggle("active", active);
    }
    if (target.event) document.dispatchEvent(new CustomEvent(target.event));
  }

  for (const m of MODES) {
    m.btnEl.addEventListener("click", () => show(m));
  }
})();
