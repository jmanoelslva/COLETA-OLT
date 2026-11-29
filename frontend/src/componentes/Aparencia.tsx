import { useState, useSyncExternalStore } from 'react'
import { Folha } from './Folha'
import { Icone, type NomeIcone } from './Icone'

/** Aparência igual à do app técnico: tema (claro/escuro/automático), modo sol e texto grande.
 *  Mesmas chaves do app técnico: no mesmo domínio (/olt/), a escolha vale nos dois. */
type Escolha = 'light' | 'dark' | 'auto'
const CHAVE_TEMA = 'hotnet-tecnico-tema'
const CHAVE_SOL = 'hotnet-tecnico-sol'
const CHAVE_TEXTO = 'hotnet-tecnico-texto'

const ler = (chave: string) => { try { return localStorage.getItem(chave) } catch { return null } }
function gravar(chave: string, valor: string | null) {
  try { if (valor == null) localStorage.removeItem(chave); else localStorage.setItem(chave, valor) } catch { /* vale só nesta visita */ }
}

const escolha = (): Escolha => { const v = ler(CHAVE_TEMA); return v === 'light' || v === 'dark' ? v : 'auto' }
const solLigado = () => ler(CHAVE_SOL) === '1'
const textoGrande = () => ler(CHAVE_TEXTO) === 'grande'
const sistemaEscuro = () => matchMedia('(prefers-color-scheme: dark)').matches

/** Aplica no <html>: data-theme, data-sol, data-texto e a cor da barra do navegador. */
export function aplicarAparencia() {
  const raiz = document.documentElement
  const e = escolha()
  const tema = e === 'auto' ? (sistemaEscuro() ? 'dark' : 'light') : e
  raiz.setAttribute('data-theme', tema)
  if (solLigado()) raiz.setAttribute('data-sol', '1'); else raiz.removeAttribute('data-sol')
  if (textoGrande()) raiz.setAttribute('data-texto', 'grande'); else raiz.removeAttribute('data-texto')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'dark' && !solLigado() ? '#0a0f13' : '#111a22')
}

const ouvintes = new Set<() => void>()
const avisar = () => { aplicarAparencia(); ouvintes.forEach(f => f()) }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (escolha() === 'auto') avisar() })
function inscrever(f: () => void) { ouvintes.add(f); return () => { ouvintes.delete(f) } }

const OPCOES: { valor: Escolha; rotulo: string; icone: NomeIcone }[] = [
  { valor: 'light', rotulo: 'Claro', icone: 'claro' },
  { valor: 'dark', rotulo: 'Escuro', icone: 'escuro' },
  { valor: 'auto', rotulo: 'Automático', icone: 'auto' },
]

/** Item do menu: abre a folha de aparência. */
export function BotaoAparencia() {
  const [aberta, setAberta] = useState(false)
  const e = useSyncExternalStore(inscrever, escolha)
  const sol = useSyncExternalStore(inscrever, solLigado)
  const grande = useSyncExternalStore(inscrever, textoGrande)
  const rotulo = [OPCOES.find(o => o.valor === e)!.rotulo, sol && 'sol', grande && 'texto grande'].filter(Boolean).join(' · ')
  return (
    <>
      <button type="button" className="menu-item" onClick={() => setAberta(true)}>
        <Icone nome={sol ? 'sol' : e === 'auto' ? 'auto' : e === 'dark' ? 'escuro' : 'claro'} tamanho={20} />
        <span>Aparência<small>{rotulo}</small></span>
      </button>
      {aberta && (
        <Folha titulo="Aparência" aoFechar={() => setAberta(false)}>
          {/* Automático segue o tema do aparelho (claro de dia, escuro à noite). */}
          <div className="aparencia-temas" role="radiogroup" aria-label="Tema">
            {OPCOES.map(o => (
              <button key={o.valor} type="button" role="radio" aria-checked={e === o.valor}
                onClick={() => { gravar(CHAVE_TEMA, o.valor === 'auto' ? null : o.valor); avisar() }}>
                <Icone nome={o.icone} tamanho={20} />{o.rotulo}
              </button>
            ))}
          </div>
          <div className="aparencia-grupo">
            <Interruptor icone="sol" titulo="Modo sol" dica="Alto contraste para tela no sol" ligado={sol}
              aoAlternar={() => { gravar(CHAVE_SOL, sol ? null : '1'); avisar() }} />
            <Interruptor icone="texto" titulo="Texto grande" dica="Amplia todo o app" ligado={grande}
              aoAlternar={() => { gravar(CHAVE_TEXTO, grande ? null : 'grande'); avisar() }} />
          </div>
        </Folha>
      )}
    </>
  )
}

function Interruptor({ icone, titulo, dica, ligado, aoAlternar }: {
  icone: NomeIcone; titulo: string; dica: string; ligado: boolean; aoAlternar: () => void
}) {
  return (
    <button type="button" role="switch" aria-checked={ligado} className="aparencia-linha" onClick={aoAlternar}>
      <Icone nome={icone} tamanho={20} />
      <span>{titulo}<small>{dica}</small></span>
      <i className="interruptor" aria-hidden="true" />
    </button>
  )
}
