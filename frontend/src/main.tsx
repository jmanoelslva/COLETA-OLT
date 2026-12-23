import { Component, StrictMode, useCallback, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { Avisos } from './componentes/Aviso'
import { EVENTO_ATUALIZAR } from './componentes/comum'
import { aplicarAparencia, aplicarCorMarca, useEmpresa, FolhaConfiguracoes, iniciais, useUsuario } from './componentes/Aparencia'
import { ProvedorCabecalho, useDadosCabecalho } from './componentes/cabecalho'
import { Icone, type NomeIcone } from './componentes/Icone'
import { RegistroHistorico, Voltar } from './componentes/Voltar'
import { FormOlt } from './paginas/FormOlt'
import { Olt } from './paginas/Olt'
import { Onu } from './paginas/Onu'
import { Parametros } from './paginas/Parametros'
import { Buscar, ListaOlts, Ocorrencias, ProvedorRede, Rede, ocorrenciasGraves, useRede } from './paginas/Rede'
import { ProvedorAdmin, SoAdmin } from './admin'
import { ProvedorParametros } from './parametros'
import './estilo.css'

aplicarAparencia()
aplicarCorMarca(import.meta.env.BASE_URL)

const MENU: { para: string; nome: string; icone: NomeIcone }[] = [
  { para: '/', nome: 'Início', icone: 'rede' },
  { para: '/ocorrencias', nome: 'Ocorrências', icone: 'alarmes' },
  { para: '/olts', nome: 'OLTs', icone: 'equipamento' },
  { para: '/buscar', nome: 'Buscar', icone: 'busca' },
]

/** Menu principal: lateral no computador, barra de baixo no celular. */
function ItensMenu() {
  const { olts, incidentes } = useRede()
  const graves = ocorrenciasGraves(olts, incidentes).length
  const { pathname } = useLocation()
  // OLT, ONU e cadastro ficam marcados em "OLTs".
  const ativo = (para: string) => (para === '/olts' ? pathname.startsWith('/olt') : pathname === para)
  return (
    <>
      {MENU.map(m => (
        <Link key={m.para} to={m.para} className={`menu-item${ativo(m.para) ? ' ativo' : ''}`}
          aria-current={ativo(m.para) ? 'page' : undefined}>
          <Icone nome={m.icone} tamanho={20} />
          <span>{m.nome}</span>
          {m.para === '/ocorrencias' && graves > 0 && <b className="menu-conta">{graves}</b>}
        </Link>
      ))}
    </>
  )
}

/** Perfil no rodapé do menu lateral: abre as Configurações, como o avatar do app técnico. */
function BotaoPerfil({ aoAbrir }: { aoAbrir: () => void }) {
  const usuario = useUsuario()
  return (
    <button type="button" className="menu-item menu-perfil" onClick={aoAbrir}>
      <b className="menu-avatar" aria-hidden="true">{iniciais(usuario) || <Icone nome="config" tamanho={18} />}</b>
      <span>Configurações<small>{usuario ?? 'aparência e admin'}</small></span>
    </button>
  )
}

function Marca() {
  const empresa = useEmpresa()
  return (
    <Link to="/" className="marca" aria-label="Início">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 22c6 0 8-12 14-12h12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="27" cy="10" r="3.2" className="marca-ponto" />
      </svg>
      <span>OLTs {empresa && <small>{empresa}</small>}</span>
    </Link>
  )
}

/** Moldura: menu lateral (computador), barra da tela no topo e navegação de baixo (celular). */
function Moldura({ children }: { children: ReactNode }) {
  const cab = useDadosCabecalho()
  const fecharConfig = useCallback(() => setConfig(false), [])
  const [config, setConfig] = useState(false)
  const { pathname } = useLocation()
  return (
    <div className="app">
      <aside className="lateral" aria-label="Menu">
        <Marca />
        <nav className="menu"><ItensMenu /></nav>
        <div className="menu menu-rodape"><BotaoPerfil aoAbrir={() => setConfig(true)} /></div>
      </aside>
      <div className="conteudo">
        <header className="barra">
          {cab?.voltarPara && <Voltar para={cab.voltarPara} rotulo={cab.voltarRotulo ?? 'tela anterior'} icone />}
          <span className="barra-titulo">
            <strong>{cab?.titulo ?? ''}</strong>
            {cab?.subtitulo && <span>{cab.subtitulo}</span>}
          </span>
          {cab?.acao}
        </header>
        <ProtecaoErro rota={pathname}>{children}</ProtecaoErro>
      </div>
      <nav className="navegacao" aria-label="Menu">
        <ItensMenu />
        <button type="button" className={`menu-item${config ? ' ativo' : ''}`} onClick={() => setConfig(true)}>
          <Icone nome="config" tamanho={20} /><span>Ajustes</span>
        </button>
      </nav>
      {config && <FolhaConfiguracoes aoFechar={fecharConfig} />}
      <Avisos />
    </div>
  )
}

/** Erro de render vira aviso com Recarregar em vez de tela branca; trocar de tela limpa o erro. */
class ProtecaoErro extends Component<{ children: ReactNode; rota: string }, { erro: boolean }> {
  state = { erro: false }
  static getDerivedStateFromError() { return { erro: true } }
  componentDidCatch(e: unknown) { console.error(e) }
  componentDidUpdate(antes: { rota: string }) {
    if (this.state.erro && antes.rota !== this.props.rota) this.setState({ erro: false })
  }
  render() {
    if (!this.state.erro) return this.props.children
    return (
      <main className="pagina">
        <div className="aviso aviso-erro" role="alert">
          <div>
            <p>Esta tela falhou ao abrir.</p>
            <button className="botao-sec" onClick={() => window.location.reload()}>Recarregar</button>
          </div>
        </div>
      </main>
    )
  }
}

function App() {
  return (
    <ProvedorAdmin>
    <ProvedorParametros>
    <ProvedorRede>
    <ProvedorCabecalho>
      <RegistroHistorico />
      <Moldura>
        <Routes>
          <Route path="/" element={<Rede />} />
          <Route path="/ocorrencias" element={<Ocorrencias />} />
          <Route path="/olts" element={<ListaOlts />} />
          <Route path="/buscar" element={<Buscar />} />
          <Route path="/olts/nova" element={<SoAdmin><FormOlt /></SoAdmin>} />
          <Route path="/olt/:id/editar" element={<SoAdmin><FormOlt /></SoAdmin>} />
          <Route path="/olt/:id" element={<Olt />} />
          <Route path="/olt/:id/onu/:porta/:onu" element={<Onu />} />
          <Route path="/configuracoes" element={<SoAdmin><Parametros /></SoAdmin>} />
          <Route path="*" element={<main className="pagina"><p className="vazio">Página não encontrada. <Link to="/">Ir para o Início</Link></p></main>} />
        </Routes>
      </Moldura>
    </ProvedorCabecalho>
    </ProvedorRede>
    </ProvedorParametros>
    </ProvedorAdmin>
  )
}

// Sem zoom (Safari ignora user-scalable=no): pinça bloqueada aqui, toque duplo pelo touch-action do CSS.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, e => e.preventDefault(), { passive: false })
}
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

// Puxar para atualizar próprio: o do navegador arrasta a barra fixa (desligado por overscroll-behavior no CSS).
// Como no app técnico: indicador anda metade do dedo e aciona com 64 px (128 px de arraste).
const LIMIAR_PX = 64
const indicador = document.createElement('div')
indicador.className = 'puxar'
indicador.setAttribute('aria-hidden', 'true')
document.body.appendChild(indicador)
let inicioY: number | null = null
let puxado = 0
// Como no app técnico: toque dentro de lista com rolagem própria é rolagem dela.
const dentroDeRolagemPropria = (alvo: EventTarget | null) => {
  for (let no = alvo instanceof Element ? alvo : null; no && no !== document.body; no = no.parentElement) {
    const oy = getComputedStyle(no).overflowY
    if (no.scrollHeight > no.clientHeight && (oy === 'auto' || oy === 'scroll')) return true
  }
  return false
}
document.addEventListener('touchstart', e => {
  inicioY = !atualizando && window.scrollY <= 0 && e.touches.length === 1 && !dentroDeRolagemPropria(e.target) ? e.touches[0].clientY : null
  puxado = 0
}, { passive: true })
document.addEventListener('touchmove', e => {
  if (inicioY === null) return
  puxado = Math.max(0, (e.touches[0].clientY - inicioY) * 0.5)
  if (e.touches.length > 1 || window.scrollY > 0 || puxado <= 0) { inicioY = null; puxado = 0 }
  // Cancela o gesto nativo enquanto puxa (iPhone sem overscroll-behavior arrastaria a página).
  else e.preventDefault()
  const p = Math.min(puxado / LIMIAR_PX, 1)
  indicador.style.transform = `translate(-50%, ${Math.min(puxado, LIMIAR_PX) * 0.7}px) rotate(${p * 270}deg)`
  indicador.style.opacity = String(p)
  indicador.classList.toggle('pronto', p >= 1)
}, { passive: false })
let atualizando = false
const recolher = () => {
  inicioY = null
  puxado = 0
  indicador.style.opacity = '0'
  indicador.style.transform = ''
  indicador.classList.remove('pronto', 'girando')
}
// Sem reload da página: cada tela recarrega os dados (useDados), sem tela branca.
const soltar = () => {
  if (atualizando) return
  if (inicioY === null || puxado < LIMIAR_PX) { recolher(); return }
  inicioY = null
  atualizando = true
  indicador.classList.add('girando')
  const pendentes: Promise<void>[] = []
  window.dispatchEvent(new CustomEvent(EVENTO_ATUALIZAR, { detail: pendentes }))
  Promise.allSettled(pendentes).finally(() => { atualizando = false; recolher() })
}
document.addEventListener('touchend', soltar, { passive: true })
document.addEventListener('touchcancel', () => { if (!atualizando) recolher() }, { passive: true })

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
