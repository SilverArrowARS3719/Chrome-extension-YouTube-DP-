/* Styles for the shadow roots on youtube.com. Values follow YouTube's own light and dark surfaces. */
globalThis.Sidemark.PANEL_CSS = `
:host { all: initial; display: block; font-family: Roboto, Arial, sans-serif; font-size: 14px; line-height: 20px; color: var(--text);
  --bg: #fff; --raised: #f2f2f2; --hover: #e5e5e5; --text: #0f0f0f; --dim: #606060; --line: rgba(0,0,0,.12); --link: #065fd4; --on-link: #fff;
  --now: #def1ff; --danger: #c00; --shadow: 0 4px 24px rgba(0,0,0,.2); color-scheme: light; }
:host([data-theme=dark]) { --bg: #0f0f0f; --raised: #272727; --hover: #3f3f3f; --text: #f1f1f1; --dim: #aaa; --line: rgba(255,255,255,.2);
  --link: #3ea6ff; --on-link: #0f0f0f; --now: #263850; --danger: #ff8983; --shadow: 0 4px 24px rgba(0,0,0,.6); color-scheme: dark; }
:host([hidden]) { display: none; }
/* !important: YouTube's own rules for children of these columns would otherwise win over :host */
:host([data-place=side]) { margin: 0 0 16px !important; }
:host([data-place=below]) { margin: 12px 0 16px !important; }
:host([data-place=float]) { position: fixed; right: 16px; bottom: 16px; width: min(380px, calc(100vw - 32px)); z-index: 2200; }
:host([data-place=float]) .panel { box-shadow: var(--shadow); }
:host([data-place=player]) { position: absolute; left: 50%; bottom: 136px; transform: translateX(-50%); width: min(560px, calc(100% - 32px)); z-index: 80; text-align: left; }
:host([data-place=toast]) { position: fixed; left: 24px; bottom: 24px; z-index: 2147483000; }
* { box-sizing: border-box; }
button, input, textarea { font: inherit; color: inherit; margin: 0; }
button { border: 0; background: none; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
textarea:focus-visible, .find input:focus-visible { outline: none; } /* the box around them shows focus */
.icon { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; display: block; }
.ib { width: 36px; height: 36px; border-radius: 50%; display: inline-grid; place-items: center; flex: none; }
.ib:hover, .ib[aria-expanded=true] { background: var(--hover); }

.panel { position: relative; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; }
.head { display: flex; align-items: center; padding: 8px 8px 8px 16px; }
.head h2 { flex: 1; margin: 0; font-size: 16px; line-height: 22px; font-weight: 700; }
.head h2 span { font-weight: 400; color: var(--dim); font-size: 14px; margin-left: 6px; }
.toggle .icon { transition: transform .15s; }
.panel:not(.closed) .toggle .icon { transform: rotate(180deg); }
.closed .body { display: none; }
.menu { position: absolute; right: 8px; top: 48px; z-index: 5; background: var(--raised); border-radius: 12px; padding: 8px 0; box-shadow: var(--shadow); min-width: 210px; }
.menu[hidden] { display: none; }
.menu button { display: block; width: 100%; text-align: left; padding: 8px 16px; }
.menu button:hover, .menu button:focus-visible { background: var(--hover); outline-offset: -2px; }

.composer { margin: 0 12px 12px; background: var(--raised); border-radius: 12px; border: 1px solid transparent; }
.composer:focus-within { border-color: var(--link); }
.row { display: flex; align-items: flex-start; gap: 8px; padding: 9px 12px; }
.row.flat { padding: 0; }
.time { color: var(--link); font-weight: 500; font-variant-numeric: tabular-nums; flex: none; }
textarea { flex: 1; min-width: 0; width: 100%; resize: none; background: none; border: 0; outline: 0; padding: 0; min-height: 20px; max-height: 200px; overflow-y: auto; }
::placeholder { color: var(--dim); opacity: 1; }
kbd { font: inherit; font-size: 12px; line-height: 18px; color: var(--dim); border: 1px solid var(--line); border-radius: 4px; padding: 0 5px; white-space: nowrap; }
.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 6px; }
.tools[hidden], kbd[hidden], .shot[hidden], .suggest[hidden], .hint[hidden] { display: none; }
.nudge { min-width: 36px; height: 32px; border-radius: 16px; font-size: 12px; color: var(--dim); }
.nudge:hover { background: var(--hover); color: var(--text); }
.gap { flex: 1; }
.pill { height: 32px; padding: 0 14px; border-radius: 16px; font-weight: 500; }
.pill:hover { background: var(--hover); }
.pill.go { background: var(--link); color: var(--on-link); margin-left: 4px; }
.pill.go:hover { filter: brightness(1.1); }
.shot { padding: 0 12px 10px; position: relative; width: max-content; }
.shot img { display: block; height: 84px; border-radius: 8px; }
.shot .ib { position: absolute; right: 16px; top: 4px; width: 24px; height: 24px; background: rgba(0,0,0,.7); color: #fff; }
.shot .icon { width: 14px; height: 14px; }
.suggest { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 12px 10px; }
.chip { height: 28px; padding: 0 10px; border-radius: 8px; background: var(--raised); font-size: 13px; white-space: nowrap; }
.suggest .chip { background: var(--bg); }
.chip:hover { background: var(--hover); }
.chip[aria-pressed=true], .chip.first { background: var(--text); color: var(--bg); }

.filters { padding: 0 12px 8px; display: grid; gap: 8px; }
.filters[hidden] { display: none; }
.find { display: flex; align-items: center; gap: 8px; border: 1px solid var(--line); border-radius: 18px; padding: 0 12px; height: 36px; color: var(--dim); }
.find:focus-within { border-color: var(--link); }
.find input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--text); padding: 0; }
.find input::-webkit-search-cancel-button { filter: grayscale(1); }
.chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 2px; margin: -2px; }
.chips:empty { display: none; }

.list { list-style: none; margin: 0; padding: 0 4px 8px; max-height: min(460px, 55vh); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.note { position: relative; display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; padding: 8px 12px; border-radius: 8px; cursor: pointer; }
.note:hover { background: var(--raised); }
.note.now { background: var(--now); }
.note .time { min-width: 38px; text-align: left; align-self: start; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
.text.mark { color: var(--dim); }
.answer { display: block; color: var(--dim); }
.tag { color: var(--link); }
.tag:hover { text-decoration: underline; }
.note img { grid-column: 2; max-width: 100%; max-height: 150px; border-radius: 8px; margin-top: 6px; display: block; }
.acts { position: absolute; right: 6px; top: 2px; display: flex; background: var(--raised); border-radius: 16px; opacity: 0; }
.note:hover .acts, .note:focus-within .acts { opacity: 1; }
.acts .ib { width: 32px; height: 32px; }
.acts .icon { width: 18px; height: 18px; }
.note.editing { display: block; cursor: default; background: var(--raised); }
.note.editing .tools { padding: 8px 0 0; }
.empty { padding: 8px 16px 20px; color: var(--dim); margin: 0; }
.empty b { color: var(--text); font-weight: 500; }

:host([data-place=player]) .composer { margin: 0; background: rgba(28,28,28,.96); box-shadow: var(--shadow); }
.toast { display: flex; align-items: center; gap: 16px; background: #f1f1f1; color: #0f0f0f; border-radius: 8px; padding: 12px 16px; max-width: min(420px, calc(100vw - 48px)); box-shadow: var(--shadow); }
:host([data-theme=light]) .toast { background: #0f0f0f; color: #f1f1f1; }
.toast button { font-weight: 500; color: #065fd4; }
:host([data-theme=light]) .toast button { color: #3ea6ff; }
@media (hover: none) { .acts { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;
