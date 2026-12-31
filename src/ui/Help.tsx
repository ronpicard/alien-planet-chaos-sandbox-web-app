import { useEffect, useRef } from 'react'
import { Icon } from './icons'
import { TOOL_INFO } from './tools'

const KEYS: readonly (readonly [string, string])[] = [
  ['1 – 7', 'Pick a tool'],
  ['Arrow keys', 'Point gravity at an edge'],
  ['T / R', 'Hold to rotate gravity'],
  ['A', 'Auto chaos on or off'],
  ['Space or P', 'Pause and resume'],
  ['Enter', 'Use the tool while the planet is focused'],
  ['?', 'This panel'],
]

export function Help({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref} className="help" aria-labelledby="help-title" onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="help-in">
        <header>
          <h2 id="help-title">How to cause trouble</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <p>
          Press, hold and drag anywhere on the planet. Holding charges a tool and dragging moves it. Mix different disasters
          quickly to raise the score multiplier. Lost creatures and buildings come back by themselves.
        </p>
        <h3>Tools, and the real thing</h3>
        <ul className="facts">
          {TOOL_INFO.map((t) => (
            <li key={t.id}>
              <Icon name={t.id} />
              <div>
                <h4>{t.name}</h4>
                <p>{t.hint}</p>
                <p className="fact">{t.fact}</p>
              </div>
            </li>
          ))}
        </ul>
        <h3>Keyboard</h3>
        <dl className="keys">
          {KEYS.map(([k, v]) => (
            <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>
          ))}
        </dl>
      </div>
    </dialog>
  )
}
