import { StrictMode, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { aplicarAparencia, BotaoAparencia } from './componentes/Aparencia'
import { ProvedorCabecalho, useDadosCabecalho } from './componentes/cabecalho'
import { Folha } from './componentes/Folha'
import { Icone, type NomeIcone } from './componentes/Icone'
import { RegistroHistorico, Voltar } from './componentes/Voltar'
import { FormOlt } from './paginas/FormOlt'
import { Olt } from './paginas/Olt'
import { Onu } from './paginas/Onu'
import { Parametros } from './paginas/Parametros'
import { Buscar, ListaOlts, Ocorrencias, ProvedorRede, Rede, ocorrenciasGraves, useRede } from './paginas/Rede'
import { api, DENTRO_DO_TECNICO } from './api'
import { ProvedorAdmin, SoAdmin, useAdmin } from './admin'
import { ProvedorParametros } from './parametros'
import './estilo.css'

aplicarAparencia()

const MENU: { para: string; nome: string; icone: NomeIcone }[] = [
  { para: '/', nome: 'Rede', icone: 'rede' },
  { para: '/ocorrencias', nome: 'Ocorrências', icone: 'alarmes' },
  { para: '/olts', nome: 'OLTs', icone: 'equipamento' },
  { para: '/buscar', nome: 'Buscar', icone: 'busca' },
]

/** Quem está logado no app técnico (modo /olt/). */
function UsuarioTecnico() {
  const [usuario, setUsuario] = useState<string | null>(null)
  useEffect(() => { api.acesso().then(a => setUsuario(a.usuario)).catch(() => {}) }, [])
  return usuario ? <small>{usuario}</small> : null
}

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

/** Configurações, aparência, admin e app técnico: rodapé do menu lateral e folha "Mais" do celular. */
function ItensConta({ aoEscolher }: { aoEscolher?: () => void }) {
  const { estado, admin, sair, abrirLogin } = useAdmin()
  return (
    <>
      {admin && (
        <NavLink to="/configuracoes" className="menu-item" onClick={aoEscolher}>
          <Icone nome="config" tamanho={20} /><span>Configurações</span>
        </NavLink>
      )}
      <BotaoAparencia />
      {estado && (admin
        ? <button type="button" className="menu-item" onClick={() => { sair(); aoEscolher?.() }}>
            <Icone nome="admin" tamanho={20} /><span>Sair do admin<small>{estado.usuario}</small></span>
          </button>
        : <button type="button" className="menu-item" onClick={() => { abrirLogin(); aoEscolher?.() }}>
            <Icone nome="admin" tamanho={20} /><span>Entrar como admin</span>
          </button>)}
      {/* Dentro do app técnico: volta para ele (sai do coletor, recarrega o PWA). */}
      {DENTRO_DO_TECNICO && (
        <a href="/" className="menu-item">
          <Icone nome="voltar" tamanho={20} /><span>App técnico<UsuarioTecnico /></span>
        </a>
      )}
    </>
  )
}

function Marca() {
  return (
    <Link to="/" className="marca" aria-label="Rede">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 22c6 0 8-12 14-12h12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="27" cy="10" r="3.2" className="marca-ponto" />
      </svg>
      <span>OLTs <small>HOTNET</small></span>
    </Link>
  )
}

/** Moldura: menu lateral (computador), barra da tela no topo e navegação de baixo (celular). */
function Moldura({ children }: { children: ReactNode }) {
  const cab = useDadosCabecalho()
  const [mais, setMais] = useState(false)
  return (
    <div className="app">
      <aside className="lateral" aria-label="Menu">
        <Marca />
        <nav className="menu"><ItensMenu /></nav>
        <div className="menu menu-rodape"><ItensConta /></div>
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
        {children}
      </div>
      <nav className="navegacao" aria-label="Menu">
        <ItensMenu />
        <button type="button" className={`menu-item${mais ? ' ativo' : ''}`} onClick={() => setMais(true)}>
          <Icone nome="menu" tamanho={20} /><span>Mais</span>
        </button>
      </nav>
      {mais && (
        <Folha titulo="Mais" aoFechar={() => setMais(false)}>
          <div className="menu menu-folha"><ItensConta aoEscolher={() => setMais(false)} /></div>
        </Folha>
      )}
    </div>
  )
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
          <Route path="*" element={<main className="pagina"><p className="vazio">Página não encontrada. <Link to="/">Ir para a Rede</Link></p></main>} />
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
const LIMIAR_PX = 80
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
  inicioY = window.scrollY <= 0 && e.touches.length === 1 && !dentroDeRolagemPropria(e.target) ? e.touches[0].clientY : null
  puxado = 0
}, { passive: true })
document.addEventListener('touchmove', e => {
  if (inicioY === null) return
  puxado = Math.max(0, e.touches[0].clientY - inicioY)
  if (window.scrollY > 0 || puxado <= 0) { inicioY = null; puxado = 0 }
  // Cancela o gesto nativo enquanto puxa (iPhone sem overscroll-behavior arrastaria a página).
  else e.preventDefault()
  const p = Math.min(puxado / LIMIAR_PX, 1)
  indicador.style.transform = `translate(-50%, ${Math.min(puxado, LIMIAR_PX) * 0.7}px) rotate(${p * 270}deg)`
  indicador.style.opacity = String(p)
  indicador.classList.toggle('pronto', p >= 1)
}, { passive: false })
document.addEventListener('touchend', () => {
  if (inicioY !== null && puxado >= LIMIAR_PX) {
    indicador.classList.add('girando')
    window.location.reload()
    return
  }
  inicioY = null
  indicador.style.opacity = '0'
  indicador.style.transform = ''
  indicador.classList.remove('pronto')
}, { passive: true })

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
