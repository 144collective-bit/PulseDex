# The two navigation bars

**Why.** The phone's bottom bar and the header should look as made as the rest
of the app: 3D, subtly animated, and in PulseDex's own cut-corner style.

**Approaches.** Rounded glass (shown first, turned down as too soft and not
PulseDex enough); cut-corner plates with cyan-to-purple edges (picked from a
second picture).

**What was agreed**

- Phone: a floating dock. Computer: the whole header, with the logo unchanged.
- One raised key marks the section. It glides to the tab that is picked, icons
  lift slightly, and buttons sink when pressed. Nothing moves when untouched.
- The heartbeat on the key draws itself once per pick, then rests.
- Tuned after seeing it built: every point softened by about 4px, calmer frames
  so the key stands out, softer shading, the heartbeat centred under the label,
  and a slimmer dock.
- Recoloured after going live: PulseDex's own cyan into green, in place of the
  cyan-to-purple edges. The logo keeps its purple.
- Then faded: muted colour at the top of every key, edge and button, sinking
  into near-black, with a smaller glow and a softer heartbeat.
- Reduced motion turns all of it off.

**How it is built**

- `config/sections.js` is the one list of sections; both bars read it.
- `NavKey` is the raised key and its heartbeat, shared by both bars.
- `NavTabs` measures the selected tab, because header tabs vary in width.
- `styles/nav-bars.css` holds both bars. `--dock-room` is what a page leaves
  free at its foot for the dock; anything that has to clear it uses that.
