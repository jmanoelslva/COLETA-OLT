import { useEffect, useRef, type ReactNode } from 'react'

/** Folha que sobe de baixo (como num app). Fecha no fundo, no × ou no Esc. */
export function Folha({ titulo, aoFechar, rodape, children }: {
  titulo: string; aoFechar: () => void; rodape?: ReactNode; children: ReactNode
}) {
  // aoFechar chega como função nova a cada render: guardado em ref, o efeito roda só ao abrir/fechar.
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar.current()
    document.addEventListener('keydown', esc)
    document.documentElement.classList.add('folha-aberta')
    return () => { document.removeEventListener('keydown', esc); document.documentElement.classList.remove('folha-aberta') }
  }, [])
  return (
    <div className="folha-fundo" onClick={aoFechar}>
      <section className="folha" role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <span className="folha-alca" aria-hidden="true" />
        <header className="folha-cabeca">
          <h2>{titulo}</h2>
          <button type="button" className="folha-fechar" onClick={aoFechar} aria-label="Fechar">×</button>
        </header>
        <div className="folha-corpo">{children}</div>
        {rodape && <footer className="folha-rodape">{rodape}</footer>}
      </section>
    </div>
  )
}

/** Botão "Filtros" com o número de filtros ativos. */
export function BotaoFiltros({ n, aoAbrir }: { n: number; aoAbrir: () => void }) {
  return (
    <button type="button" className="botao-filtros" onClick={aoAbrir} aria-haspopup="dialog">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
      Filtros{n > 0 && <span className="contador">{n}</span>}
    </button>
  )
}

/** Filtros ativos em chips com ×, mais uma contagem à direita. */
export function FiltrosAtivos({ ativos, contagem }: {
  ativos: { rotulo: string; tirar: () => void; tom?: 'ruim' | 'info' }[]; contagem?: ReactNode
}) {
  if (!ativos.length && !contagem) return null
  return (
    <div className="filtros-ativos">
      {ativos.map(a => (
        <span key={a.rotulo} className={`filtro-ativo tom-${a.tom ?? 'info'}`}>
          {a.rotulo}
          <button type="button" onClick={a.tirar} aria-label={`Tirar filtro ${a.rotulo}`}>×</button>
        </span>
      ))}
      {contagem != null && <span className="contagem">{contagem}</span>}
    </div>
  )
}

/** PONs em grade (como o painel da OLT): todas à vista, sem rolar. `null` = todas. */
export function GradePons({ portas, atual, aoEscolher, compacta = false }: {
  portas: { porta: number; online?: number; total?: number }[]
  atual: number | null
  aoEscolher: (p: number | null) => void
  compacta?: boolean
}) {
  const online = portas.reduce((n, p) => n + (p.online ?? 0), 0)
  const total = portas.reduce((n, p) => n + (p.total ?? 0), 0)
  const temNumeros = portas.some(p => p.total != null)
  return (
    <div className={compacta ? 'grade-pons compacta' : 'grade-pons'} role="group" aria-label="Porta PON">
      <button type="button" className="gp-todas" aria-pressed={atual === null} onClick={() => aoEscolher(null)}>
        Todas as PONs{temNumeros && <small>{online}/{total}</small>}
      </button>
      {portas.map(p => {
        const pct = p.total ? (p.online ?? 0) / p.total : 0
        const tom = !p.total ? 'vazia' : pct >= 0.95 ? 'ok' : pct >= 0.85 ? 'atento' : 'ruim'
        return (
          <button key={p.porta} type="button" className={`gp-pon gp-${tom}`} aria-pressed={atual === p.porta}
            onClick={() => aoEscolher(p.porta)} aria-label={`PON ${p.porta}${p.total != null ? `: ${p.online} de ${p.total} online` : ''}`}>
            <span className="gp-nome">PON {p.porta}</span>
            {p.total != null && !compacta && <span className="gp-qtd">{p.online}<small>/{p.total}</small></span>}
            {p.total != null && !compacta && <span className="gp-barra" aria-hidden="true"><i style={{ width: `${pct * 100}%` }} /></span>}
          </button>
        )
      })}
    </div>
  )
}
