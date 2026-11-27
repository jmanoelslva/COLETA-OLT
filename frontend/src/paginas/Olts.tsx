import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, type Incidente, type ResultadoBusca, type ResumoOlt } from '../api'
import { Estado, Seta, Sev, useDados } from '../componentes/comum'
import { Icone } from '../componentes/Icone'
import { ROTULO_CLASSE, ROTULO_MOTIVO, dbm, ha, motivoOffline, textoOffline, type MotivoOffline } from '../formatos'

type Saude = 'ok' | 'atencao' | 'critico' | 'sem_dados' | 'pausada'

const ROTULO_SAUDE: Record<Saude, string> = {
  ok: 'Normal',
  atencao: 'Atenção',
  critico: 'Crítico',
  sem_dados: 'Sem coleta',
  pausada: 'Pausada',
}
// Lista de OLTs: a mais grave primeiro.
const PESO_SAUDE: Record<Saude, number> = { critico: 0, atencao: 1, sem_dados: 2, ok: 3, pausada: 4 }

function saudeDa(o: ResumoOlt, inc: Incidente[] | undefined): Saude {
  if (!o.coleta_suportada || !o.ativa) return 'pausada'
  const falhou = Object.values(o.coletas).some(c => c.ok === 0)
  const nunca = !Object.values(o.coletas).some(c => c.ultimo_ok)
  if (nunca || (falhou && !o.status)) return 'sem_dados'
  const portas = o.portas ?? []
  if (portas.some(p => p.link === 'down') || inc?.some(i => i.severidade === 'critico')) return 'critico'
  if (portas.some(p => p.los > 0) || falhou || inc?.some(i => i.severidade === 'maior')) return 'atencao'
  return 'ok'
}

export function Olts() {
  const { dados, erro, carregando, recarregar } = useDados(api.olts, [], 30_000)
  const incidentes = useIncidentes(dados)
  const { admin } = useAdmin()
  const ultima = dados?.flatMap(o => Object.values(o.coletas).map(c => c.ultimo_ok)).filter(Boolean).sort().pop()
  const ordenadas = dados?.map(o => ({ o, saude: saudeDa(o, incidentes[o.id]) }))
    .sort((a, b) => PESO_SAUDE[a.saude] - PESO_SAUDE[b.saude] || a.o.nome.localeCompare(b.o.nome))

  return (
    <main className="pagina inicio">
      <section className="inicio-hero" aria-label="Rede">
        <div className="hero-linha">
          <h1>Rede</h1>
          <span className="hero-nota">{dados ? `atualizada ${ha(ultima)}` : ''}</span>
          {admin && <Link to="/olts/nova" className="hero-botao">Cadastrar OLT</Link>}
        </div>
        <BuscaGlobal />
        {dados && dados.length > 0 && <ResumoRede olts={dados} />}
      </section>

      <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
        {dados?.length === 0 && (
          <p className="vazio">Nenhuma OLT cadastrada ainda. O admin do coletor cadastra em Cadastrar OLT (entre em Admin, no alto da tela).</p>
        )}
        {ordenadas && ordenadas.length > 0 && (
          <>
            <Atencao olts={dados!} incidentes={incidentes} />
            <div className="titulo-com-link">
              <h2 className="titulo-grupo">{ordenadas.length} {ordenadas.length === 1 ? 'OLT' : 'OLTs'}</h2>
              <span className="sutil">a mais grave primeiro</span>
            </div>
            <ul className="lista-olts">
              {ordenadas.map(({ o, saude }) => <LinhaOlt key={o.id} o={o} saude={saude} />)}
            </ul>
          </>
        )}
      </Estado>
    </main>
  )
}

/** Cliente ou serial em todas as OLTs. O termo fica na URL: voltar da ONU mantém o resultado. */
function BuscaGlobal() {
  const [params, setParams] = useSearchParams()
  const [texto, setTexto] = useState(params.get('busca') ?? '')
  const [res, setRes] = useState<ResultadoBusca[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const termo = texto.trim()

  useEffect(() => {
    const n = new URLSearchParams(params)
    if (termo) n.set('busca', termo); else n.delete('busca')
    if (n.toString() !== params.toString()) setParams(n, { replace: true })
    if (termo.length < 2) { setRes(null); setErro(null); return }
    let vivo = true
    const t = setTimeout(() => {
      api.buscar(termo)
        .then(r => { if (vivo) { setRes(r); setErro(null) } })
        .catch(e => vivo && setErro(e instanceof Error ? e.message : String(e)))
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termo])

  return (
    <div className="busca-global">
      <label className="busca-campo">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <input type="search" value={texto} onChange={e => setTexto(e.target.value)} enterKeyHint="search"
          placeholder="Buscar cliente ou serial" aria-label="Buscar cliente ou serial em todas as OLTs" />
        {texto && <button type="button" className="busca-limpar" onClick={() => setTexto('')} aria-label="Limpar busca">×</button>}
      </label>
      {erro && <p className="aviso-erro" role="alert">{erro}</p>}
      {res && (
        res.length === 0 ? <p className="busca-vazia">Nenhuma ONU com “{termo}”.</p> : (
          <ul className="resultados-busca">
            {res.map(r => (
              <li key={`${r.olt_id}/${r.porta}/${r.onu_id}`}>
                <Link to={`/olt/${r.olt_id}/onu/${r.porta}/${r.onu_id}`} className="resultado">
                  <span className={`ponto ${r.online ? 'ponto-on' : 'ponto-off'}`} aria-hidden="true" />
                  <span className="resultado-quem">
                    <strong>{r.descricao ?? r.sn ?? 'Sem descrição'}</strong>
                    <span className="sutil">{r.olt_nome} · PON {r.porta} · ONU {r.onu_id}{r.descricao && r.sn ? ` · ${r.sn}` : ''}</span>
                  </span>
                  <span className={r.online ? `resultado-estado v-${r.classe_rx}` : `resultado-estado off motivo-${motivoOffline(r.last_down_cause)}`}
                    title={r.online && r.rx != null ? `Sinal na ONU: ${ROTULO_CLASSE[r.classe_rx]}` : undefined}>
                    {r.online ? (r.rx != null ? `${dbm(r.rx)} dBm` : 'Online') : textoOffline(r.last_down_cause)}
                  </span>
                  <Seta />
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
      {res && res.length >= 30 && <p className="busca-vazia">Mostrando as 30 primeiras. Digite mais do nome para refinar.</p>}
    </div>
  )
}

/** Diagnóstico de cada OLT (atualiza junto com a lista). */
function useIncidentes(olts: ResumoOlt[] | null) {
  const [porOlt, setPorOlt] = useState<Record<string, Incidente[]>>({})
  const chave = olts?.map(o => `${o.id}:${Object.values(o.coletas).map(c => c.ultimo_ok).join()}`).join('|')
  useEffect(() => {
    if (!olts) return
    let vivo = true
    Promise.all(olts.filter(o => o.coleta_suportada).map(o =>
      api.diagnostico(o.id).then(d => [o.id, d] as const).catch(() => [o.id, [] as Incidente[]] as const),
    )).then(res => vivo && setPorOlt(Object.fromEntries(res)))
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])
  return porOlt
}

function ResumoRede({ olts }: { olts: ResumoOlt[] }) {
  const total = olts.reduce((s, o) => s + o.onus.total, 0)
  const online = olts.reduce((s, o) => s + o.onus.online, 0)
  const los = olts.reduce((s, o) => s + (o.offline_por_motivo?.sinal ?? 0), 0)
  const criticos = olts.reduce((s, o) => s + (o.alarmes_ativos.critico ?? 0), 0)
  const pct = total ? (online / total) * 100 : 0
  return (
    <dl className="hero-numeros">
      <div><dt>Online</dt><dd>{pct.toFixed(1).replace('.', ',')}%</dd><span>{online} de {total}</span></div>
      <div className={total - online ? 'atento' : ''}><dt>Offline</dt><dd>{total - online}</dd><span>ONUs</span></div>
      <div className={los ? 'ruim' : ''}><dt>Sem sinal</dt><dd>{los}</dd><span>LOS</span></div>
      <div className={criticos ? 'ruim' : ''}><dt>Críticos</dt><dd>{criticos}</dd><span>alarmes</span></div>
    </dl>
  )
}

// Problemas de uma ONU só ficam fora da lista da tela inicial (viram um resumo por OLT).
const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])

/** O problema mais grave em destaque; os outros abrem num toque. */
function Atencao({ olts, incidentes }: { olts: ResumoOlt[]; incidentes: Record<string, Incidente[]> }) {
  const [aberta, setAberta] = useState(false)
  if (!Object.keys(incidentes).length) return null
  const nome = Object.fromEntries(olts.map(o => [o.id, o.nome]))
  const peso = (s: string) => (s === 'critico' ? 0 : 1)
  const infra = Object.entries(incidentes)
    .flatMap(([id, lista]) => lista
      .filter(i => (i.severidade === 'critico' || i.severidade === 'maior') && !POR_ONU.has(i.categoria))
      .map(i => ({ id, i })))
    .sort((a, b) => peso(a.i.severidade) - peso(b.i.severidade))
  const porOnu = Object.entries(incidentes)
    .map(([id, lista]) => ({
      id,
      criticas: lista.filter(i => i.categoria === 'onu_critica').length,
      oscilando: lista.filter(i => i.categoria === 'onu_oscilando').length,
    }))
    .filter(x => x.criticas || x.oscilando)

  if (!infra.length) {
    return <p className="alerta-topo alerta-ok"><Icone nome="vazio" tamanho={18} />Nenhum problema de porta PON ou de OLT agora.</p>
  }
  const [primeiro, ...resto] = infra
  return (
    <section className="atencao" aria-label="Precisa de atenção">
      <button type="button" className={`alerta-topo alerta-${primeiro.i.severidade}`} aria-expanded={aberta}
        onClick={() => setAberta(a => !a)}>
        <Icone nome="erro" tamanho={18} />
        <span className="alerta-texto">{nome[primeiro.id]}: {primeiro.i.titulo}{resto.length > 0 && <b> (+{resto.length})</b>}</span>
        <svg className={aberta ? 'seta-giro aberta' : 'seta-giro'} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {aberta && (
        <div className="atencao-aberta">
          <ul>
            {infra.map(({ id, i }, n) => (
              <li key={n}>
                <Link to={destino(id, i)} className={`atencao-item borda-${i.severidade}`}>
                  <Sev s={i.severidade} />
                  <span className="atencao-texto">
                    <strong>{i.titulo}</strong>
                    <span className="sutil">{nome[id]}</span>
                  </span>
                  <Seta />
                </Link>
              </li>
            ))}
          </ul>
          {porOnu.length > 0 && (
            <p className="atencao-onus">
              <span className="sutil">ONUs individuais:</span>
              {porOnu.map(x => (
                <Link key={x.id} to={`/olt/${x.id}?aba=onus&porta=todas&mostrar=problemas`}>
                  {nome[x.id]}: {[x.criticas && `${x.criticas} com sinal crítico`, x.oscilando && `${x.oscilando} oscilando`]
                    .filter(Boolean).join(', ')}
                </Link>
              ))}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
function destino(oltId: string, i: Incidente): string {
  if (i.onus?.length === 1 && i.porta != null) return `/olt/${oltId}/onu/${i.porta}/${i.onus[0]}`
  if (i.porta != null) return `/olt/${oltId}?aba=onus&porta=${i.porta}`
  return `/olt/${oltId}`
}

const COR_SAUDE: Record<Saude, string> = {
  ok: 'var(--bom)', atencao: 'var(--atencao)', critico: 'var(--critico)', sem_dados: 'var(--linha-forte)', pausada: 'var(--linha-forte)',
}

/** Uma OLT na lista: anel com % online, resumo, PONs e situação. A linha toda abre a OLT. */
function LinhaOlt({ o, saude }: { o: ResumoOlt; saude: Saude }) {
  const offline = o.onus.total - o.onus.online
  const crit = o.alarmes_ativos.critico ?? 0
  const pct = o.onus.total ? Math.round((o.onus.online / o.onus.total) * 100) : 0
  const falhas = Object.entries(o.coletas).filter(([, c]) => c.ok === 0).length
  const m = o.offline_por_motivo ?? {}
  const principal = (Object.entries(m) as [MotivoOffline, number][]).filter(([k]) => k !== 'sem_registro').sort((a, b) => b[1] - a[1])[0]
  return (
    <li>
      <Link to={`/olt/${o.id}`} className={`linha-olt saude-${saude}`}>
        <svg className="anel" width="46" height="46" viewBox="0 0 42 42" role="img" aria-label={`${pct}% online`}>
          <circle cx="21" cy="21" r="16" fill="none" className="anel-fundo" strokeWidth="5" />
          <circle cx="21" cy="21" r="16" fill="none" stroke={COR_SAUDE[saude]} strokeWidth="5" strokeLinecap="round"
            pathLength={100} strokeDasharray={`${saude === 'pausada' ? 0 : pct} 100`} transform="rotate(-90 21 21)" />
          <text x="21" y="24.5" textAnchor="middle">{saude === 'pausada' ? '—' : pct}</text>
        </svg>
        <span className="linha-olt-texto">
          <strong>{o.nome}</strong>
          <span className="sutil">
            {saude === 'pausada'
              ? (!o.coleta_suportada ? `Coleta de ${o.fabricante_nome} ainda não disponível` : 'Coleta desativada')
              : <>
                  {o.onus.online}/{o.onus.total} online
                  {offline > 0 && <> · <b className="atento">{offline} off</b></>}
                  {crit > 0 && <> · <b className="ruim">{crit} crít.</b></>}
                  {principal && principal[1] > 0 && <> · {principal[1]} {ROTULO_MOTIVO[principal[0]]}</>}
                  {falhas > 0 && <> · <b className="ruim">falha na coleta</b></>}
                </>}
          </span>
          {o.portas && o.portas.length > 0 && saude !== 'pausada' && (
            <span className="pons-mini" aria-hidden="true">
              {o.portas.map(p => (
                <i key={p.porta} className={p.total === 0 ? 'pm-vazia' : p.link === 'down' ? 'pm-ruim' : p.los > 0 ? 'pm-atento' : 'pm-ok'} />
              ))}
            </span>
          )}
        </span>
        <span className={`selo-saude s-${saude}`}>{ROTULO_SAUDE[saude]}</span>
        <Seta />
      </Link>
    </li>
  )
}
