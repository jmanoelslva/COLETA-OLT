import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, DENTRO_DO_TECNICO } from '../api'
import { Icone, type NomeIcone } from './Icone'

/* Aparência igual à do app técnico: tema (claro/escuro/automático), modo sol e texto grande.
   Mesmas chaves do app técnico deste servidor ("<pasta do app>-tema"): no mesmo domínio (/olt/), vale nos dois. */
type Escolha = 'light' | 'dark' | 'auto'

const ler = (chave: string) => { try { return localStorage.getItem(chave) } catch { return null } }

// Pasta do app técnico (ex.: "<empresa>-tecnico"), vinda de /api/saude e guardada para a próxima abertura.
const CHAVE_SLUG = 'coletor-tecnico-slug'
const SLUG_VALIDO = /^[a-z0-9-]{1,40}$/
let slug = (() => { const v = ler(CHAVE_SLUG); return v && SLUG_VALIDO.test(v) ? v : 'tecnico' })()
const CHAVE_TEMA = () => `${slug}-tema`
const CHAVE_SOL = () => `${slug}-sol`
const CHAVE_TEXTO = () => `${slug}-texto`

/** Nome da empresa no menu, tirado da pasta do app técnico ("" sem app técnico). */
export const nomeEmpresa = () => (slug === 'tecnico' ? '' : slug.replace(/-tecnico$/, '').toUpperCase())
function gravar(chave: string, valor: string | null) {
  try { if (valor == null) localStorage.removeItem(chave); else localStorage.setItem(chave, valor) } catch { /* vale só nesta visita */ }
}

const escolha = (): Escolha => { const v = ler(CHAVE_TEMA()); return v === 'light' || v === 'dark' ? v : 'auto' }
const solLigado = () => ler(CHAVE_SOL()) === '1'
const textoGrande = () => ler(CHAVE_TEXTO()) === 'grande'
const sistemaEscuro = () => matchMedia('(prefers-color-scheme: dark)').matches

/** Aplica no <html>: data-theme, data-sol, data-texto e a cor da barra do navegador. */
export function aplicarAparencia() {
  const raiz = document.documentElement
  const e = escolha()
  const tema = e === 'auto' ? (sistemaEscuro() ? 'dark' : 'light') : e
  raiz.setAttribute('data-theme', tema)
  if (solLigado()) raiz.setAttribute('data-sol', '1'); else raiz.removeAttribute('data-sol')
  if (textoGrande()) raiz.setAttribute('data-texto', 'grande'); else raiz.removeAttribute('data-texto')
  // Barra do navegador na cor do fundo da página.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', solLigado() ? '#ffffff' : tema === 'dark' ? '#141a1f' : '#f7f8fa')
}

const CHAVE_COR = 'coletor-cor-marca'
const COR_VALIDA = /^#[0-9a-f]{6}$/i

/** Cor de ação e pasta do app técnico deste servidor: guardadas para não piscar, conferidas em /api/saude. */
export function aplicarCorMarca(base: string) {
  const usar = (cor: string | null) => {
    if (cor && COR_VALIDA.test(cor)) document.documentElement.style.setProperty('--acao-base', cor)
    else document.documentElement.style.removeProperty('--acao-base')
  }
  try { usar(localStorage.getItem(CHAVE_COR)) } catch { /* sem armazenamento: usa a cor neutra */ }
  fetch(`${base}api/saude`, { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then((corpo: { cor?: string | null; tecnico?: string | null } | null) => {
      if (!corpo) return
      const novo = corpo.tecnico && SLUG_VALIDO.test(corpo.tecnico) ? corpo.tecnico : 'tecnico'
      if (novo !== slug) {
        slug = novo
        try { localStorage.setItem(CHAVE_SLUG, novo) } catch { /* idem */ }
        avisar()
      }
      const cor = corpo.cor && COR_VALIDA.test(corpo.cor) ? corpo.cor : null
      usar(cor)
      try { if (cor) localStorage.setItem(CHAVE_COR, cor); else localStorage.removeItem(CHAVE_COR) } catch { /* idem */ }
    })
    .catch(() => {})
}

const ouvintes = new Set<() => void>()
const avisar = () => { aplicarAparencia(); ouvintes.forEach(f => f()) }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (escolha() === 'auto') avisar() })
function inscrever(f: () => void) { ouvintes.add(f); return () => { ouvintes.delete(f) } }

/** Nome da empresa no menu; muda quando /api/saude informa outra pasta do app técnico. */
export const useEmpresa = () => useSyncExternalStore(inscrever, nomeEmpresa)

const OPCOES: { valor: Escolha; rotulo: string; icone: NomeIcone }[] = [
  { valor: 'light', rotulo: 'Claro', icone: 'claro' },
  { valor: 'dark', rotulo: 'Escuro', icone: 'escuro' },
  { valor: 'auto', rotulo: 'Automático', icone: 'auto' },
]

/** Usuário mostrado no perfil: o do app técnico (modo /olt/) ou o admin logado. */
export function useUsuario(): string | null {
  const { estado } = useAdmin()
  const [tecnico, setTecnico] = useState<string | null>(null)
  useEffect(() => { if (DENTRO_DO_TECNICO) api.acesso().then(a => setTecnico(a.usuario ?? null)).catch(() => {}) }, [])
  return tecnico ?? (estado?.logado ? estado.usuario ?? null : null)
}

export const iniciais = (nome: string | null) =>
  (nome ?? '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()

/** Configurações (pelo perfil): aparência, admin, app técnico e versão — uma folha só, como no app técnico. */
export function FolhaConfiguracoes({ aoFechar }: { aoFechar: () => void }) {
  const e = useSyncExternalStore(inscrever, escolha)
  const sol = useSyncExternalStore(inscrever, solLigado)
  const grande = useSyncExternalStore(inscrever, textoGrande)
  const { estado, admin, sair, abrirLogin } = useAdmin()
  const usuario = useUsuario()

  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') aoFechar() }
    document.addEventListener('keydown', tecla)
    document.documentElement.classList.add('folha-aberta')
    return () => { document.removeEventListener('keydown', tecla); document.documentElement.classList.remove('folha-aberta') }
  }, [aoFechar])

  return (
    <div className="config-fundo" onClick={aoFechar}>
      <div className="config" role="dialog" aria-modal="true" aria-label="Configurações" onClick={ev => ev.stopPropagation()}>
        <div className="config-perfil">
          <span className="config-avatar" aria-hidden="true">{iniciais(usuario) || <Icone nome="config" tamanho={24} />}</span>
          <div>
            <h2>Configurações</h2>
            <p>{usuario ? `Conectado como ${usuario}` : 'Coletor de OLTs'}</p>
          </div>
        </div>

        <h3 id="config-tema">Aparência</h3>
        {/* Automático segue o tema do aparelho (claro de dia, escuro à noite). */}
        <div className="config-segmentos" role="radiogroup" aria-labelledby="config-tema">
          {OPCOES.map(o => (
            <button key={o.valor} type="button" role="radio" aria-checked={e === o.valor}
              onClick={() => { gravar(CHAVE_TEMA(), o.valor === 'auto' ? null : o.valor); avisar() }}>
              <Icone nome={o.icone} tamanho={20} />{o.rotulo}
            </button>
          ))}
        </div>
        <div className="config-grupo">
          <Interruptor icone="sol" titulo="Modo sol" dica="Alto contraste para tela no sol" ligado={sol}
            aoAlternar={() => { gravar(CHAVE_SOL(), sol ? null : '1'); avisar() }} />
          <Interruptor icone="texto" titulo="Texto grande" dica="Amplia todo o app" ligado={grande}
            aoAlternar={() => { gravar(CHAVE_TEXTO(), grande ? null : 'grande'); avisar() }} />
        </div>

        {estado && (
          <>
            <h3>Coletor</h3>
            <div className="config-grupo">
              {admin && (
                <Link to="/configuracoes" className="config-linha" onClick={aoFechar}>
                  <Icone nome="config" tamanho={20} /><span>Intervalos, faixas e acesso<small>Configurações do coletor</small></span>
                </Link>
              )}
              {admin
                ? <button type="button" className="config-linha" onClick={() => { sair(); aoFechar() }}>
                    <Icone nome="admin" tamanho={20} /><span>Sair do admin<small>{estado.usuario}</small></span>
                  </button>
                : <button type="button" className="config-linha" onClick={() => { aoFechar(); abrirLogin() }}>
                    <Icone nome="admin" tamanho={20} /><span>Entrar como admin<small>Cadastro de OLTs e configurações</small></span>
                  </button>}
            </div>
          </>
        )}

        {/* Dentro do app técnico: volta para ele (sai do coletor, recarrega o PWA). */}
        {DENTRO_DO_TECNICO && (
          <div className="config-grupo config-acoes">
            <a href="/" className="config-linha">
              <Icone nome="voltar" tamanho={20} /><span>Voltar ao app técnico</span>
            </a>
          </div>
        )}

        <p className="config-versao">Coletor de OLTs · v{__VERSAO__}</p>
      </div>
    </div>
  )
}

function Interruptor({ icone, titulo, dica, ligado, aoAlternar }: {
  icone: NomeIcone; titulo: string; dica: string; ligado: boolean; aoAlternar: () => void
}) {
  return (
    <button type="button" role="switch" aria-checked={ligado} className="config-linha" onClick={aoAlternar}>
      <Icone nome={icone} tamanho={20} />
      <span>{titulo}<small>{dica}</small></span>
      <i className="interruptor" aria-hidden="true" />
    </button>
  )
}
