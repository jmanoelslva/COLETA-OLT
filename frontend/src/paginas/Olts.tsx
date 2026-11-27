import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, type Incidente, type ResultadoBusca, type ResumoOlt } from '../api'
import { Estado, Seta, Sev, useDados } from '../componentes/comum'
import { Icone } from '../componentes/Icone'
import { ROTULO_CLASSE, dbm, duracao, ha, motivoOffline, num, textoOffline } from '../formatos'

type Saude = 'ok' | 'atencao' | 'critico' | 'sem_dados' | 'pausada'

const ROTULO_SAUDE: Record<Saude, string> = {
  ok: 'Operando normal',
  atencao: 'Requer atenção',
  critico: 'Problema crítico',
  sem_dados: 'Sem coleta recente',
  pausada: 'Coleta pausada',
}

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

  return (
    <main className="pagina inicio">
      <header className="topo topo-acoes">
        <div>
          <h1>Rede</h1>
          {dados && <p className="sutil topo-nota">{dados.length} {dados.length === 1 ? 'OLT' : 'OLTs'} · atualizada {ha(ultima)}</p>}
        </div>
        {admin && <Link to="/olts/nova" className="botao-sec">Cadastrar OLT</Link>}
      </header>
      <BuscaGlobal />
      <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
        {dados?.length === 0 && (
          <p className="vazio">Nenhuma OLT cadastrada ainda. O admin do coletor cadastra em Cadastrar OLT (entre em Admin, no alto da tela).</p>
        )}
        {dados && dados.length > 0 && (
          <>
            <ResumoRede olts={dados} />
            <Atencao olts={dados} incidentes={incidentes} />
            <h2 className="titulo-grupo">OLTs <small>{dados.length}</small></h2>
            <ul className="cartoes-olt">
              {dados.map(o => <CartaoOlt key={o.id} o={o} saude={saudeDa(o, incidentes[o.id])} />)}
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
    <section className="busca-global" aria-label="Buscar cliente">
      <div className="busca-campo">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <input type="search" value={texto} onChange={e => setTexto(e.target.value)} enterKeyHint="search"
          placeholder="Buscar cliente ou serial em todas as OLTs" aria-label="Buscar cliente ou serial em todas as OLTs" />
        {texto && <button className="busca-limpar" onClick={() => setTexto('')} aria-label="Limpar busca">×</button>}
      </div>
      {erro && <p className="aviso-erro" role="alert">{erro}</p>}
      {res && (
        res.length === 0 ? <p className="vazio">Nenhuma ONU com “{termo}”.</p> : (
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
      {res && res.length >= 30 && <p className="sutil">Mostrando as 30 primeiras. Digite mais do nome para refinar.</p>}
    </section>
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
    <section className="kpis" aria-label="Resumo da rede">
      <div className="kpi kpi-principal">
        <span className="kpi-rotulo">ONUs online</span>
        <span className="kpi-valor">{online}<small>/{total}</small></span>
        <span className="rr-barra" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
        <span className="kpi-nota">{pct.toFixed(1)}% da base em {olts.length} {olts.length === 1 ? 'OLT' : 'OLTs'}</span>
      </div>
      <div className={`kpi ${total - online ? 'atento' : ''}`}>
        <span className="kpi-rotulo">Offline</span>
        <span className="kpi-valor">{total - online}</span>
        <span className="kpi-nota">fora do ar agora</span>
      </div>
      <div className={`kpi ${los ? 'ruim' : ''}`}>
        <span className="kpi-rotulo">Sem sinal (LOS)</span>
        <span className="kpi-valor">{los}</span>
        <span className="kpi-nota">fibra ou conector</span>
      </div>
      <div className={`kpi ${criticos ? 'ruim' : ''}`}>
        <span className="kpi-rotulo">Alarmes críticos</span>
        <span className="kpi-valor">{criticos}</span>
        <span className="kpi-nota">ativos nas OLTs</span>
      </div>
    </section>
  )
}

// Problemas de uma ONU só ficam fora da lista da tela inicial (viram um resumo por OLT).
const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])

function Atencao({ olts, incidentes }: { olts: ResumoOlt[]; incidentes: Record<string, Incidente[]> }) {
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

  return (
    <section className="atencao" aria-labelledby="titulo-atencao">
      <h2 id="titulo-atencao" className="titulo-grupo">Precisa de atenção agora {infra.length > 0 && <small>{infra.length}</small>}</h2>
      {infra.length === 0 ? (
        <p className="atencao-vazia">Nenhum problema de porta PON ou de OLT agora.</p>
      ) : (
        <ul>
          {infra.slice(0, 6).map(({ id, i }, n) => (
            <li key={n}>
              <Link to={destino(id, i)} className={`atencao-item borda-${i.severidade}`}>
                <Sev s={i.severidade} />
                <span className="atencao-texto">
                  <strong>{i.titulo}</strong>
                  <span className="sutil">{nome[id]}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {infra.length > 6 && <p className="sutil atencao-mais">E mais {infra.length - 6}, no diagnóstico de cada OLT.</p>}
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
    </section>
  )
}
function destino(oltId: string, i: Incidente): string {
  if (i.onus?.length === 1 && i.porta != null) return `/olt/${oltId}/onu/${i.porta}/${i.onus[0]}`
  if (i.porta != null) return `/olt/${oltId}?aba=onus&porta=${i.porta}`
  return `/olt/${oltId}`
}

const MOTIVOS: { chave: 'sinal' | 'energia' | 'ranging' | 'gerencia' | 'outro' | 'sem_registro'; nome: string; classe: string }[] = [
  { chave: 'sinal', nome: 'sem sinal (LOS)', classe: 'ruim' },
  { chave: 'ranging', nome: 'falha de ranging', classe: 'atento' },
  { chave: 'energia', nome: 'sem energia', classe: '' },
  { chave: 'gerencia', nome: 'falha de gerência', classe: 'atento' },
  { chave: 'outro', nome: 'outro motivo', classe: '' },
  { chave: 'sem_registro', nome: 'não subiram desde que a OLT ligou', classe: 'sutil' },
]

const NOME_COLETA: Record<string, string> = { alarmes: 'alarmes', sistema: 'equipamento', onus: 'ONUs', rx_olt: 'sinal na OLT' }

function CartaoOlt({ o, saude }: { o: ResumoOlt; saude: Saude }) {
  const offline = o.onus.total - o.onus.online
  const crit = o.alarmes_ativos.critico ?? 0
  const alto = o.alarmes_ativos.maior ?? 0
  const falhas = Object.entries(o.coletas).filter(([, c]) => c.ok === 0)
  const ultima = Object.values(o.coletas).map(c => c.ultimo_ok).filter(Boolean).sort().pop()
  const m = o.offline_por_motivo ?? {}
  const motivos = MOTIVOS.filter(x => (m[x.chave] ?? 0) > 0)
  const pct = o.onus.total ? (o.onus.online / o.onus.total) * 100 : 0

  return (
    <li className={`cartao-olt saude-${saude}`}>
      <Link to={`/olt/${o.id}`} className="co-cabeca">
        <span className="co-nome">
          <strong>{o.nome}</strong>
          <span className="sutil">{o.modelo || o.fabricante_nome}</span>
        </span>
        <span className={`co-saude saude-${saude}`}><i aria-hidden="true" />{ROTULO_SAUDE[saude]}</span>
        <Seta />
      </Link>

      {saude === 'pausada' ? (
        <p className="sutil co-pausada">
          {!o.coleta_suportada ? `Coleta de ${o.fabricante_nome} ainda não disponível.` : 'Coleta desativada no cadastro.'}
        </p>
      ) : (
        <>
          <div className="co-stats">
            <div className="co-stat">
              <span className="co-stat-rotulo">Online</span>
              <b>{o.onus.online}<small>/{o.onus.total}</small></b>
              <span className="mini-barra" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
            </div>
            <Link to={`/olt/${o.id}?aba=onus&porta=todas&mostrar=offline`} className={`co-stat ${offline ? 'atento' : ''}`}>
              <span className="co-stat-rotulo">Offline</span>
              <b>{offline}</b>
            </Link>
            <Link to={`/olt/${o.id}?aba=alarmes`} className={`co-stat ${crit ? 'ruim' : alto ? 'atento' : ''}`}>
              <span className="co-stat-rotulo">Alarmes</span>
              <b>{crit}<small> crít.{alto ? ` · ${alto} altos` : ''}</small></b>
            </Link>
          </div>

          <ul className="co-meta" aria-label="Equipamento">
            {o.status?.uptime_s != null && <li>Ligada há {duracao(o.status.uptime_s)}</li>}
            {o.status?.temp_placa != null && <li className={o.status.temp_placa >= 65 ? 'atento' : ''}>{num(o.status.temp_placa, 0, ' °C')}</li>}
            {o.status?.cpu != null && <li className={o.status.cpu >= 80 ? 'atento' : ''}>CPU {num(o.status.cpu, 0, '%')}</li>}
          </ul>

          {o.portas && o.portas.length > 0 && <FileiraPons o={o} />}

          {offline > 0 && motivos.length > 0 && (
            <div className="olt-motivos">
              <span className="motivos-rotulo">Offline por motivo</span>
              <ul>
                {motivos.map(x => (
                  <li key={x.chave}>
                    <Link to={`/olt/${o.id}?aba=onus&porta=todas&mostrar=offline&motivo=${x.chave}`}
                      className={`motivo motivo-${x.chave}`}>
                      <b>{m[x.chave]}</b>{x.nome}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="co-rodape">
        <span className={falhas.length ? 'ruim co-situacao' : 'sutil co-situacao'}>
          {falhas.length
            ? `Falha na última coleta de ${falhas.map(([t]) => NOME_COLETA[t] ?? t).join(', ')}`
            : `Atualizada ${ha(ultima)}`}
        </span>
        <span className="co-links">
          <Link to={`/olt/${o.id}?aba=alarmes`} className="atalho"><Icone nome="alarmes" tamanho={17} />Alarmes</Link>
          <Link to={`/olt/${o.id}?aba=onus`} className="atalho"><Icone nome="onus" tamanho={17} />ONUs</Link>
          <Link to={`/olt/${o.id}?aba=equipamento`} className="atalho"><Icone nome="equipamento" tamanho={17} />Equipamento</Link>
        </span>
      </div>
    </li>
  )
}

/** As portas PON como no painel da OLT: cor = estado, barra = quanto está online. */
function FileiraPons({ o }: { o: ResumoOlt }) {
  return (
    <ol className="fileira-pons" aria-label="Portas PON">
      {o.portas!.map(p => {
        const estado = p.total === 0 ? 'vazia' : p.link === 'down' ? 'sem-link' : p.los > 0 ? 'com-los' : 'ok'
        const dica = p.total === 0 ? 'sem ONUs cadastradas'
          : p.link === 'down' ? 'sem link'
          : `${p.online} de ${p.total} online${p.los ? `, ${p.los} em LOS` : ''}`
        return (
          <li key={p.porta}>
            <Link to={`/olt/${o.id}?aba=onus&porta=${p.porta}`} className={`pon pon-${estado}`}
              title={`PON ${p.porta}: ${dica}`} aria-label={`PON ${p.porta}: ${dica}`}>
              <span className="pon-num">PON {p.porta}</span>
              <span className="pon-qtd">{p.total ? <>{p.online}<small>/{p.total}</small></> : '—'}</span>
              {p.link === 'down'
                ? <span className="pon-los">sem link</span>
                : p.los > 0 ? <span className="pon-los">{p.los} LOS</span>
                : p.total > 0 && <span className="pon-barra" aria-hidden="true"><i style={{ width: `${(p.online / p.total) * 100}%` }} /></span>}
            </Link>
          </li>
        )
      })}
    </ol>
  )
}
