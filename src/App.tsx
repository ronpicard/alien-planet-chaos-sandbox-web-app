import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createSandbox, type GravityDir, type Sandbox, type UiState } from './game/sandbox'
import { LEVELS } from './game/sim/chaos'
import { speedOf } from './game/sim/config'
import { Help } from './ui/Help'
import { Icon } from './ui/icons'
import { TOOL_INFO } from './ui/tools'
import './App.css'

const START: UiState = {
  tool: 'bh', auto: false, paused: false, slider: 50, gravity: 'down', rotating: false, touched: false, level: 0,
}
const ARROWS: readonly { dir: Exclude<GravityDir, 'tilted'>; turn: number }[] = [
  { dir: 'up', turn: 180 }, { dir: 'left', turn: 90 }, { dir: 'right', turn: -90 }, { dir: 'down', turn: 0 },
]
type Panel = 'gravity' | 'speed' | null

const speedText = (v: number) => {
  const s = speedOf(v)
  return `${s < 1 ? s.toFixed(2).replace(/0$/, '') : s.toFixed(1).replace(/\.0$/, '')}×`
}

export default function App() {
  const app = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const bubbles = useRef<HTMLDivElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLElement>(null)
  const score = useRef<HTMLElement>(null)
  const best = useRef<HTMLElement>(null)
  const combo = useRef<HTMLElement>(null)
  const box = useRef<Sandbox | null>(null)
  const [s, setS] = useState(START)
  const [panel, setPanel] = useState<Panel>(null)
  const [help, setHelp] = useState(false)
  const [tip, setTip] = useState<string | null>(null)

  useEffect(() => {
    const sandbox = createSandbox({
      stage: stage.current!, bubbles: bubbles.current!, dock: dock.current!,
      hud: {
        meter: meter.current!, score: score.current!, best: best.current!, combo: combo.current!,
        needles: () => app.current?.querySelectorAll('.needle') ?? [],
      },
      onState: setS,
      onHelp: () => setHelp(true),
    })
    box.current = sandbox
    if (import.meta.env.DEV) Object.assign(window, { sandbox })
    return () => {
      sandbox.destroy()
      box.current = null
    }
  }, [])

  useEffect(() => box.current?.cover(help), [help])

  // Each tool explains itself for a moment when chosen.
  const tool = TOOL_INFO.find((t) => t.id === s.tool)!
  useEffect(() => {
    if (!s.touched && tool.id === 'bh') return
    const t = [setTimeout(() => setTip(tool.hint), 0), setTimeout(() => setTip(null), 3600)]
    return () => t.forEach(clearTimeout)
  }, [tool, s.touched])

  useEffect(() => {
    if (!panel) return
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.group')) setPanel(null)
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', away)
    }
  }, [panel])

  const hold = (d: number) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      box.current?.rotate(d)
    },
    onPointerUp: () => box.current?.rotate(0),
    onPointerCancel: () => box.current?.rotate(0),
    onLostPointerCapture: () => box.current?.rotate(0),
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
    onKeyDown: (e: { key: string; repeat: boolean; preventDefault(): void }) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      if (!e.repeat) box.current?.rotate(d)
    },
    onKeyUp: (e: { key: string }) => {
      if (e.key === 'Enter' || e.key === ' ') box.current?.rotate(0)
    },
    onBlur: () => box.current?.rotate(0),
  })

  const message = s.paused ? 'Paused' : (tip ?? (s.touched ? null : 'Press, hold and drag to unleash the selected disaster'))

  return (
    <div className="app" ref={app}>
      <main className="stage" ref={stage}>
        <div className="bubbles" ref={bubbles} aria-hidden="true" />
      </main>

      <header className="hud">
        <h1>Alien Planet Chaos Sandbox</h1>
        <div className="chaos" data-level={s.level}>
          <div className="chaos-top">
            <span className="level">{LEVELS[s.level]}</span>
            <span className="combo" ref={combo} />
          </div>
          <div className="bar"><i ref={meter} /></div>
          <div className="chaos-low">
            <span>Score <b ref={score}>0</b></span>
            <span>Best <b ref={best}>0</b></span>
          </div>
        </div>
      </header>
      <p className="sr" aria-live="polite">{s.level > 1 ? `Chaos level ${LEVELS[s.level]}` : ''}</p>

      <p className={`tip${message ? ' show' : ''}`} role="status">{message}</p>

      <div className="dock" ref={dock} role="toolbar" aria-label="Sandbox controls">
        <div className="tools" role="radiogroup" aria-label="Tool">
          {TOOL_INFO.map((t, i) => (
            <button
              key={t.id} type="button" className="tool" role="radio" aria-checked={s.tool === t.id} aria-label={t.name} title={`${t.name} (${i + 1})`}
              onClick={() => box.current?.setTool(t.id)}
            >
              <Icon name={t.id} />
              <span className="name">{t.short}</span>
              <kbd>{i + 1}</kbd>
            </button>
          ))}
        </div>

        <div className="rest">
          <button type="button" className="tool auto" aria-pressed={s.auto} title="Auto chaos (A)" onClick={() => box.current?.toggleAuto()}>
            <Icon name="auto" /><span className="name">Auto</span><kbd>A</kbd>
          </button>

          <div className="group">
            <button
              type="button" className="tool opener" aria-expanded={panel === 'gravity'} aria-controls="p-gravity"
              onClick={() => setPanel(panel === 'gravity' ? null : 'gravity')}
            >
              <span className="needle"><Icon name="gravity" /></span><span className="name">Gravity</span>
            </button>
            <div className={`panel gravity${panel === 'gravity' ? ' open' : ''}`} id="p-gravity" role="group" aria-label="Gravity">
              {ARROWS.map((a) => (
                <button
                  key={a.dir} type="button" className={`icon-btn g-${a.dir}`} aria-label={`Gravity ${a.dir}`} title={`Gravity ${a.dir} (arrow key)`}
                  aria-pressed={s.gravity === a.dir && !s.rotating} onClick={() => box.current?.setGravity(a.dir)}
                >
                  <Icon name="arrow" turn={a.turn} size={20} />
                </button>
              ))}
              <span className="dial" aria-hidden="true"><i className="needle" /></span>
              <button type="button" className="icon-btn g-ccw" aria-label="Rotate gravity one way (hold)" title="Hold to rotate gravity (T)" {...hold(-1)}>
                <Icon name="ccw" size={20} />
              </button>
              <button type="button" className="icon-btn g-cw" aria-label="Rotate gravity the other way (hold)" title="Hold to rotate gravity (R)" {...hold(1)}>
                <Icon name="cw" size={20} />
              </button>
            </div>
          </div>

          <div className="group">
            <button
              type="button" className="tool opener" aria-expanded={panel === 'speed'} aria-controls="p-speed"
              onClick={() => setPanel(panel === 'speed' ? null : 'speed')}
            >
              <Icon name="speed" /><span className="name num">{speedText(s.slider)}</span>
            </button>
            <div className={`panel speed${panel === 'speed' ? ' open' : ''}`} id="p-speed" role="group" aria-label="Speed">
              <label htmlFor="speed">Speed</label>
              <output className="num" htmlFor="speed">{speedText(s.slider)}</output>
              <input
                id="speed" type="range" min="0" max="100" step="1" value={s.slider} aria-valuetext={speedText(s.slider)}
                style={{ '--v': `${s.slider}%` } as CSSProperties}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  // Settle on exactly 1x near the middle.
                  box.current?.setSlider(Math.abs(v - 50) < 3 ? 50 : v)
                }}
              />
            </div>
          </div>

          <button type="button" className="tool slim" aria-label={s.paused ? 'Resume' : 'Pause'} title="Pause or resume (Space)" onClick={() => box.current?.setPaused(!s.paused)}>
            <Icon name={s.paused ? 'play' : 'pause'} /><span className="name">{s.paused ? 'Play' : 'Pause'}</span>
          </button>
          <button type="button" className="tool slim" aria-label="Reset the planet" title="Reset the planet" onClick={() => box.current?.reset()}>
            <Icon name="reset" /><span className="name">Reset</span>
          </button>
          <button type="button" className="tool slim" aria-label="Help and facts" title="Help and facts (?)" onClick={() => setHelp(true)}>
            <Icon name="help" /><span className="name">Help</span>
          </button>
        </div>
      </div>

      <Help open={help} onClose={() => setHelp(false)} />
    </div>
  )
}
