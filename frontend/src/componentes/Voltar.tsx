import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

/** Voltar: pelo histórico se a página anterior é do coletor (mantém filtros e rolagem); senão, para `para`. */
export function Voltar({ para, rotulo, icone = false }: { para: string; rotulo: string; icone?: boolean }) {
  const navegar = useNavigate()
  const temAnterior = (window.history.state as { idx?: number } | null)?.idx

  const clicar = (e: MouseEvent<HTMLAnchorElement>) => {
    // Ctrl/Cmd/botão do meio: deixa abrir em outra aba normalmente.
    if (!temAnterior || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navegar(-1)
  }

  return (
    <Link to={para} className={icone ? 'voltar-icone' : 'voltar'} onClick={clicar} aria-label={`Voltar para ${rotulo}`}>
      <svg width={icone ? 20 : 18} height={icone ? 20 : 18} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!icone && <span>{rotulo}</span>}
    </Link>
  )
}
