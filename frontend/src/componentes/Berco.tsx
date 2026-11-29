import type { ReactNode } from 'react'

/** Estado do LED, nas cores do app: ok (verde), atenção, crítico, energia (roxo), apagado. */
export type EstadoLed = 'ok' | 'atencao' | 'critico' | 'energia' | 'apagado'

/** "Berço" de porta, como no frontal da OLT: rótulo grande e um LED com o estado. Padrão de estado do app. */
export function Berco({ estado, titulo, pequeno = false, children }: {
  estado: EstadoLed; titulo: string; pequeno?: boolean; children: ReactNode
}) {
  return (
    <span className={`berco b-${estado}${pequeno ? ' berco-p' : ''}`} title={titulo}>
      <i aria-hidden="true" />
      <b>{children}</b>
      <span className="sr">{titulo}</span>
    </span>
  )
}
