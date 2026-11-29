import { useEffect, useState } from 'react'
import { Icone } from './Icone'

/** Aparência: automático (segue o sistema), claro ou escuro. Guardada só neste aparelho. */
export type Aparencia = 'auto' | 'claro' | 'escuro'
const CHAVE = 'coletor-aparencia'
const ROTULO: Record<Aparencia, string> = { auto: 'Automático', claro: 'Claro', escuro: 'Escuro' }
const PROXIMA: Record<Aparencia, Aparencia> = { auto: 'claro', claro: 'escuro', escuro: 'auto' }

function lida(): Aparencia {
  try {
    const v = localStorage.getItem(CHAVE)
    return v === 'claro' || v === 'escuro' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

/** Aplica no <html> (data-theme) e na cor da barra do navegador. Chamada antes do primeiro desenho. */
export function aplicarAparencia(a: Aparencia = lida()) {
  const raiz = document.documentElement
  if (a === 'auto') delete raiz.dataset.theme
  else raiz.dataset.theme = a === 'escuro' ? 'dark' : 'light'
  const escuro = a === 'escuro' || (a === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#0b1015' : '#16212c')
}

export function BotaoAparencia({ compacto = false }: { compacto?: boolean }) {
  const [a, setA] = useState<Aparencia>(lida)
  useEffect(() => {
    aplicarAparencia(a)
    try { localStorage.setItem(CHAVE, a) } catch { /* sem armazenamento: vale só nesta visita */ }
  }, [a])
  return (
    <button type="button" className="menu-item" onClick={() => setA(PROXIMA[a])}
      aria-label={`Aparência: ${ROTULO[a]}. Tocar para trocar.`} title="Aparência">
      <Icone nome={a} tamanho={20} />
      {!compacto && <span>Aparência<small>{ROTULO[a]}</small></span>}
    </button>
  )
}
