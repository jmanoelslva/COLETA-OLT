import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ProvedorCabecalho, useDadosCabecalho } from './componentes/cabecalho'
import { Voltar } from './componentes/Voltar'
import { FormOlt } from './paginas/FormOlt'
import { Olt } from './paginas/Olt'
import { Olts } from './paginas/Olts'
import { Onu } from './paginas/Onu'
import { Parametros } from './paginas/Parametros'
import { api, DENTRO_DO_TECNICO } from './api'
import { BotaoAdmin, ProvedorAdmin, SoAdmin, useAdmin } from './admin'
import { ProvedorParametros } from './parametros'
import './estilo.css'

/** Quem está logado no app técnico (modo /olt/). */
function UsuarioTecnico() {
  const [usuario, setUsuario] = useState<string | null>(null)
  useEffect(() => { api.acesso().then(a => setUsuario(a.usuario)).catch(() => {}) }, [])
  return usuario ? <span className="barra-usuario">{usuario}</span> : null
}

/** Configurações só aparece para o admin. */
function LinkConfiguracoes() {
  const { admin } = useAdmin()
  return admin ? <NavLink to="/configuracoes" className="barra-link">Configurações</NavLink> : null
}

/** Barra do topo: numa tela interna vira cabeçalho dela (voltar, título, ação). */
function BarraTopo() {
  const cab = useDadosCabecalho()
  const { pathname } = useLocation()
  if (cab) {
    return (
      <div className="barra barra-tela">
        <Voltar para={cab.voltarPara} rotulo={cab.voltarRotulo} icone />
        <span className="barra-titulo">
          <strong>{cab.titulo}</strong>
          {cab.subtitulo && <span>{cab.subtitulo}</span>}
        </span>
        {cab.acao}
      </div>
    )
  }
  return (
    <div className={pathname === '/' ? 'barra barra-inicio' : 'barra'}>
      <span className="barra-esquerda">
        {/* Dentro do app técnico: volta para ele (sai do coletor, recarrega o PWA). */}
        {DENTRO_DO_TECNICO && (
          <a href="/" className="voltar-tecnico" aria-label="Voltar para o app técnico">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>App técnico</span>
          </a>
        )}
        <Link to="/" className="marca" aria-label="Início">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M3 22c6 0 8-12 14-12h12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <circle cx="27" cy="10" r="3.2" className="marca-ponto" />
          </svg>
          <span>OLTs<span className="marca-empresa"> HOTNET</span></span>
        </Link>
        </span>
        <span className="barra-direita">
          {DENTRO_DO_TECNICO && <UsuarioTecnico />}
          <LinkConfiguracoes />
          <BotaoAdmin />
        </span>
    </div>
  )
}

function App() {
  return (
    <ProvedorAdmin>
    <ProvedorParametros>
    <ProvedorCabecalho>
      <BarraTopo />
      <Routes>
        <Route path="/" element={<Olts />} />
        <Route path="/olts/nova" element={<SoAdmin><FormOlt /></SoAdmin>} />
        <Route path="/olt/:id/editar" element={<SoAdmin><FormOlt /></SoAdmin>} />
        <Route path="/olt/:id" element={<Olt />} />
        <Route path="/olt/:id/onu/:porta/:onu" element={<Onu />} />
        <Route path="/configuracoes" element={<SoAdmin><Parametros /></SoAdmin>} />
        <Route path="*" element={<main className="pagina"><p className="vazio">Página não encontrada. <Link to="/">Voltar às OLTs</Link></p></main>} />
      </Routes>
    </ProvedorCabecalho>
    </ProvedorParametros>
    </ProvedorAdmin>
  )
}

// Sem zoom, como no app técnico. O Safari do iPhone ignora user-scalable=no:
// a pinça é bloqueada aqui; o toque duplo, pelo touch-action do CSS.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, e => e.preventDefault(), { passive: false })
}
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

// Puxar para atualizar próprio. O do navegador arrasta a página inteira (e a
// barra de abas fixa junto); com overscroll-behavior: none no CSS ele não
// acontece, e aqui só um indicador desce no topo — o resto da tela fica parado.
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
