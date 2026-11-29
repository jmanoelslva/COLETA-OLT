import { useEffect, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

// Caminho de cada posição do histórico (idx do react-router), para saber o que é a página anterior.
const caminhos = new Map<number, string>()
const idxAtual = () => (window.history.state as { idx?: number } | null)?.idx ?? 0

// `a` é a própria `b` ou uma tela acima dela ("/" está acima de todas).
const ehAcima = (a: string, b: string) => a === b || b.startsWith(a.endsWith('/') ? a : `${a}/`)

/** Fica dentro do roteador e registra o caminho de cada posição do histórico. */
export function RegistroHistorico() {
  const { pathname } = useLocation()
  useEffect(() => { caminhos.set(idxAtual(), pathname) }, [pathname])
  return null
}

/** Voltar: pelo histórico só se a anterior é a tela-pai (mantém filtros e rolagem);
 *  senão troca a entrada atual pela pai, para o voltar seguinte não reabrir esta (laço). */
export function Voltar({ para, rotulo, icone = false }: { para: string; rotulo: string; icone?: boolean }) {
  const navegar = useNavigate()

  const clicar = (e: MouseEvent<HTMLAnchorElement>) => {
    // Ctrl/Cmd/botão do meio: deixa abrir em outra aba normalmente.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    const idx = idxAtual()
    const anterior = caminhos.get(idx - 1)
    if (idx > 0 && anterior != null && ehAcima(anterior, para.split('?')[0])) navegar(-1)
    else navegar(para, { replace: true })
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
