import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { Severidade } from '../api'
import { ROTULO_SEV } from '../formatos'
import { Icone } from './Icone'

/** Carrega dados e recarrega sozinho a cada `intervaloMs` (se dado). */
export const EVENTO_ATUALIZAR = 'coletor:atualizar'

export function useDados<T>(carregar: () => Promise<T>, deps: unknown[], intervaloMs?: number) {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const ref = useRef(carregar)
  ref.current = carregar
  // Muda com `deps`: resposta atrasada da porta/ONU anterior é descartada.
  const geracao = useRef(0)

  const recarregar = useCallback(async () => {
    const minha = geracao.current
    setCarregando(true)
    try {
      const novos = await ref.current()
      if (minha !== geracao.current) return
      setDados(novos)
      setErro(null)
    } catch (e) {
      if (minha === geracao.current) setErro(e instanceof Error ? e.message : String(e))
    } finally {
      if (minha === geracao.current) setCarregando(false)
    }
  }, [])

  // Puxar para atualizar (main.tsx): cada tela aberta recarrega os próprios dados.
  useEffect(() => {
    const aoPuxar = (e: Event) => (e as CustomEvent<Promise<void>[]>).detail.push(recarregar())
    window.addEventListener(EVENTO_ATUALIZAR, aoPuxar)
    return () => window.removeEventListener(EVENTO_ATUALIZAR, aoPuxar)
  }, [recarregar])

  useEffect(() => {
    geracao.current++
    setDados(null)
    setErro(null)
    recarregar()
    if (!intervaloMs) return
    const id = setInterval(() => document.visibilityState === 'visible' && recarregar(), intervaloMs)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { dados, erro, carregando, recarregar, setDados }
}

export function Estado({ erro, carregando, vazio, children, tentar }: {
  erro: string | null; carregando: boolean; vazio?: boolean; children: ReactNode; tentar?: () => void
}) {
  // Já há dados na tela: a falha vira aviso e o conteúdo fica.
  if (erro && vazio === false) {
    return (
      <>
        <div className="aviso-campo aviso-desatualizado" role="status">
          <span>Dados podem estar desatualizados. {erro}</span>
          {tentar && <button type="button" className="botao-sec" onClick={tentar}>Tentar de novo</button>}
        </div>
        {children}
      </>
    )
  }
  if (erro) {
    return (
      <div className="aviso aviso-erro" role="alert">
        <Icone nome="erro" />
        <div>
          <p>{erro}</p>
          {tentar && <button className="botao-sec" onClick={tentar}>Tentar de novo</button>}
        </div>
      </div>
    )
  }
  if (carregando && vazio) return <Esqueleto />
  return <>{children}</>
}

/** Placeholder no formato de lista enquanto carrega (melhor que "Carregando…" solto). */
export function Esqueleto({ linhas = 5 }: { linhas?: number }) {
  return (
    <div className="esqueleto" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="esq-linha">
          <span className="esq-bloco esq-curto" />
          <span className="esq-col"><span className="esq-bloco" /><span className="esq-bloco esq-fino" /></span>
        </div>
      ))}
    </div>
  )
}

export function Sev({ s }: { s: Severidade }) {
  return <span className={`sev sev-${s}`}>{ROTULO_SEV[s]}</span>
}

/** Copia um texto (ex.: serial da ONU). Dentro de uma linha clicável não abre o link. */
export function BotaoCopiar({ texto, rotulo = 'Copiar' }: { texto: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = async (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(texto)
    } catch {
      // Sem a API (HTTP ou navegador antigo): cópia pelo campo escondido.
      const t = document.createElement('textarea')
      t.value = texto
      t.style.position = 'fixed'
      t.style.opacity = '0'
      document.body.appendChild(t)
      t.select()
      document.execCommand('copy')
      t.remove()
    }
    setCopiado(true)
    setTimeout(() => setCopiado(false), 1500)
  }
  return (
    <button type="button" className={copiado ? 'copiar copiado' : 'copiar'} onClick={copiar}
      aria-label={copiado ? 'Copiado' : `${rotulo} ${texto}`} title={copiado ? 'Copiado' : rotulo}>
      <Icone nome={copiado ? 'vazio' : 'copiar'} tamanho={16} />
      {copiado && <span>Copiado</span>}
    </button>
  )
}

/** Seta "abre detalhe" no fim das linhas clicáveis. */
export function Seta() {
  return (
    <svg className="seta" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}


/** Régua das faixas de sinal (crítico, atenção, bom, saturado) com a marca do valor. */
export function Regua({ valor, critico, atencao, saturado }: { valor: number | null; critico: number; atencao: number; saturado: number }) {
  const min = critico - 6
  const max = saturado + 2
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))
  const fundo = `linear-gradient(90deg, var(--z-critico) 0 ${pos(critico)}%, var(--z-atencao) ${pos(critico)}% ${pos(atencao)}%, `
    + `var(--z-bom) ${pos(atencao)}% ${pos(saturado)}%, var(--z-saturado) ${pos(saturado)}% 100%)`
  return (
    <span className="regua" style={{ background: fundo }} aria-hidden="true">
      {valor != null && <i style={{ left: `${pos(valor)}%` }} />}
    </span>
  )
}
