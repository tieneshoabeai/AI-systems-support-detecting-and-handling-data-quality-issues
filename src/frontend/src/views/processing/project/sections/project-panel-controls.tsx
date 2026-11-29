import { useId } from 'react'
import { usePanelGrip } from './use-project-panel-grip'
import styles from '../project-workspace.module.css'

function ResizeGrip({ panel, kind }: { panel: HTMLElement; kind: 'edge' | 'corner' }) {
  const grip = usePanelGrip(panel, kind)
  const hintId = useId()
  if (!grip) return null
  const label = kind === 'corner' ? 'Đổi chiều rộng và chiều cao cửa sổ' : 'Đổi chiều rộng cửa sổ'
  const direction = kind === 'corner' ? 'phím mũi tên' : 'phím mũi tên trái hoặc phải'
  const hint = `Dùng ${direction} để đổi kích thước. Giữ Shift để tăng bước. Nhấn Home để đặt lại.`
  return <>
    <button type="button" className={`${styles['resizeGrip']} ${styles[kind === 'corner' ? 'resizeCorner' : 'resizeEdge']}`}
      aria-label={label} aria-describedby={hintId} title={hint}
      {...grip.pointerProps} onKeyDown={grip.onKeyDown} onClick={event => grip.click(event.detail)} />
    <span id={hintId} className="visually-hidden">{hint}</span>
  </>
}

export function ProjectPanelResize({ panel }: { panel: HTMLElement | null }) {
  return panel && <><ResizeGrip panel={panel} kind="edge" /><ResizeGrip panel={panel} kind="corner" /></>
}
