import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, type Incidente, type ResultadoBusca, type ResumoOlt } from '../api'
import { Estado, Seta, useDados } from '../componentes/comum'
import { Icone } from '../componentes/Icone'
import { ROTULO_CLASSE, dbm, ha, motivoOffline, textoOffline } from '../formatos'

type Saude = 'ok' | 'atencao' | 'critico' | 'sem_dados' | 'pausada'

const ROTULO_SAUDE: Record<Saude, string> = {
  ok: 'Normal', atencao: 'Atenção', critico: 'Crítico', sem_dados: 'Sem coleta', pausada: 'Pausada',
}
const PESO_SEV: Record<string, number> = { critico: 0, maior: 1, menor: 2, info: 3 }
// Problemas de uma ONU só: viram um resumo por OLT, fora da lista de ocorrências.
const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])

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

const offline = (o: ResumoOlt) => o.onus.total - o.onus.online
const pct = (on: number, total: number) => (total ? ((on / total) * 100).toFixed(1).replace('.', ',') : '0')

export function Olts() {
  const { dados, erro, carregando, recarregar } = useDados(api.olts, [], 30_000)
  const incidentes = useIncidentes(dados)
  const { admin } = useAdmin()
  const ultima = dados?.flatMap(o => Object.values(o.coletas).map(c => c.ultimo_ok)).filter(Boolean).sort().pop()
  // Mais clientes fora do ar primeiro; pausadas no fim.
  const ordenadas = dados?.map(o => ({ o, saude: saudeDa(o, incidentes[o.id]) }))
    .sort((a, b) => Number(a.saude === 'pausada') - Number(b.saude === 'pausada')
      || offline(b.o) - offline(a.o) || a.o.nome.localeCompare(b.o.nome))

  return (
    <main className="pagina">
      <BuscaGlobal />
      <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
        {dados?.length === 0 && (
          <p className="vazio">Nenhuma OLT cadastrada ainda. O admin do coletor cadastra em Cadastrar OLT (entre em Admin, no alto da tela).</p>
        )}
        {dados && ordenadas && ordenadas.length > 0 && (
          <>
            <Numeros olts={dados} />
            <div className="colunas">
              <Ocorrencias olts={dados} incidentes={incidentes} />
              <section className="secao" aria-label="OLTs">
                <div className="secao-titulo">
                  <h2>OLTs</h2>
                  <small>{ultima ? `atualizado ${ha(ultima)}` : ''}</small>
                  {admin && <Link to="/olts/nova">Cadastrar OLT</Link>}
                </div>
                <div className="olts">
                  {ordenadas.map(({ o, saude }) => <CartaoOlt key={o.id} o={o} saude={saude} />)}
                </div>
              </section>
            </div>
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
          placeholder="Buscar cliente ou serial em todas as OLTs" aria-label="Buscar cliente ou serial em todas as OLTs" />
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
                  {r.online
                    ? <span className={`resultado-estado v-${r.classe_rx}`} title={r.rx != null ? `Sinal na ONU: ${ROTULO_CLASSE[r.classe_rx]}` : undefined}>
                        {r.rx != null ? `${dbm(r.rx)} dBm` : 'Online'}
                      </span>
                    : <span className={`selo selo-${motivoOffline(r.last_down_cause)}`}>{textoOffline(r.last_down_cause)}</span>}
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

/** Quatro números da rede: online, fora do ar (por causa), sem sinal, sinal fora da faixa. */
function Numeros({ olts }: { olts: ResumoOlt[] }) {
  const soma = (f: (o: ResumoOlt) => number) => olts.reduce((s, o) => s + f(o), 0)
  const total = soma(o => o.onus.total)
  const online = soma(o => o.onus.online)
  const energia = soma(o => o.offline_por_motivo?.energia ?? 0)
  const sinal = soma(o => o.offline_por_motivo?.sinal ?? 0)
  const fora = total - online
  const outros = fora - energia - sinal
  const pons = soma(o => (o.portas ?? []).filter(p => p.link === 'down' || (p.total > 0 && p.los === p.total)).length)
  const alertas = soma(o => (o.alarmes_ativos.critico ?? 0) + (o.alarmes_ativos.maior ?? 0))
  return (
    <dl className="kpis">
      <div className="kpi bom"><dt>Online</dt><dd>{pct(online, total)}%</dd><span>{online} de {total} ONUs</span></div>
      <div className={`kpi ${fora ? 'atento' : ''}`}>
        <dt>Fora do ar</dt><dd>{fora}</dd>
        <span className="chips">
          {energia > 0 && <span className="selo selo-energia">{energia} energia</span>}
          {sinal > 0 && <span className="selo selo-sinal">{sinal} sem sinal</span>}
          {outros > 0 && <span className="selo selo-outro">{outros} outros</span>}
          {!fora && 'nenhuma ONU'}
        </span>
      </div>
      <div className={`kpi ${sinal ? 'ruim' : ''}`}><dt>Sem sinal (LOS)</dt><dd>{sinal}</dd><span>{pons ? `${pons} PON${pons > 1 ? 's' : ''} inteira${pons > 1 ? 's' : ''}` : 'fibra ou conector'}</span></div>
      <div className={`kpi ${alertas ? 'atento' : ''}`}><dt>Alarmes graves</dt><dd>{alertas}</dd><span>críticos e maiores ativos</span></div>
    </dl>
  )
}

/** Tudo que precisa de ação, de todas as OLTs: o mais grave e com mais clientes primeiro. */
function Ocorrencias({ olts, incidentes }: { olts: ResumoOlt[]; incidentes: Record<string, Incidente[]> }) {
  const nome = Object.fromEntries(olts.map(o => [o.id, o.nome]))
  const lista = Object.entries(incidentes)
    .flatMap(([id, l]) => l.filter(i => (i.severidade === 'critico' || i.severidade === 'maior') && !POR_ONU.has(i.categoria))
      .map(i => ({ id, i })))
    .sort((a, b) => PESO_SEV[a.i.severidade] - PESO_SEV[b.i.severidade] || (b.i.onus?.length ?? 0) - (a.i.onus?.length ?? 0))
  const porOnu = Object.entries(incidentes)
    .map(([id, l]) => ({ id, criticas: l.filter(i => i.categoria === 'onu_critica').length, oscilando: l.filter(i => i.categoria === 'onu_oscilando').length }))
    .filter(x => x.criticas || x.oscilando)
  return (
    <section className="secao" aria-label="Precisa de ação">
      <div className="secao-titulo"><h2>Precisa de ação</h2>{lista.length > 0 && <small>{lista.length}</small>}</div>
      {!Object.keys(incidentes).length ? <p className="carregando">Analisando…</p>
        : lista.length === 0 ? <p className="tudo-certo"><Icone nome="vazio" tamanho={18} />Nenhum problema de PON ou de OLT agora.</p>
        : <ListaOcorrencias itens={lista.map(({ id, i }) => ({ oltId: id, oltNome: nome[id], i }))} />}
      {porOnu.length > 0 && (
        <div className="chips">
          {porOnu.map(x => (
            <Link key={x.id} className="chip" to={`/olt/${x.id}?aba=onus&porta=todas&mostrar=problemas`}>
              {nome[x.id]}: {[x.criticas && `${x.criticas} sinal crítico`, x.oscilando && `${x.oscilando} oscilando`].filter(Boolean).join(', ')}
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

/** Faixa de cor = gravidade (energia em roxo); à direita, quantos clientes. */
export function ListaOcorrencias({ itens }: { itens: { oltId: string; oltNome?: string; i: Incidente }[] }) {
  return (
    <ul className="ocorrencias">
      {itens.map(({ oltId, oltNome, i }, n) => {
        const cor = i.categoria === 'queda_energia' ? 'energia' : i.severidade
        const onde = [oltNome, i.porta != null && `PON ${i.porta}`].filter(Boolean).join(' · ')
        return (
          <li key={n}>
            <Link to={destino(oltId, i)} className={`oc oc-${cor}`}>
              <span className="oc-faixa" />
              <span className="oc-corpo">
                {onde && <span className="oc-onde">{onde}</span>}
                <span className="oc-titulo">{i.titulo}</span>
                <span className="oc-acao">{i.texto}</span>
              </span>
              <span className="oc-lado">
                {i.onus?.length ? <><strong>{i.onus.length}</strong><span>{i.onus.length === 1 ? 'cliente' : 'clientes'}</span></> : <Seta />}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function destino(oltId: string, i: Incidente): string {
  if (i.onus?.length === 1 && i.porta != null) return `/olt/${oltId}/onu/${i.porta}/${i.onus[0]}`
  if (i.porta != null) return `/olt/${oltId}?aba=onus&porta=${i.porta}`
  return `/olt/${oltId}`
}

/** Uma OLT: % online, faixa com a cor de cada PON e causas das quedas. */
function CartaoOlt({ o, saude }: { o: ResumoOlt; saude: Saude }) {
  const fora = offline(o)
  const m = o.offline_por_motivo
  const falhas = Object.values(o.coletas).filter(c => c.ok === 0).length
  return (
    <Link to={`/olt/${o.id}`} className={`olt-card s-${saude}`}>
      <span className="olt-topo">
        <span>
          <h3>{o.nome}</h3>
          <p>{o.modelo || o.fabricante_nome}</p>
        </span>
        {saude === 'pausada'
          ? <span className="selo">{ROTULO_SAUDE[saude]}</span>
          : <span className="pct">{pct(o.onus.online, o.onus.total)}%<small>{o.onus.online}/{o.onus.total} online</small></span>}
      </span>
      {saude !== 'pausada' && o.portas && o.portas.length > 0 && (
        <span className="pons-faixa" aria-hidden="true">
          {o.portas.map(p => (
            <i key={p.porta} className={p.total === 0 ? 'p-vazia' : p.link === 'down' || p.los === p.total ? 'p-critico' : p.los > 0 ? 'p-atencao' : ''} />
          ))}
        </span>
      )}
      <span className="olt-rodape">
        {saude === 'pausada'
          ? <span className="sutil">{!o.coleta_suportada ? `Coleta de ${o.fabricante_nome} indisponível` : 'Coleta desativada'}</span>
          : <>
              {!!m?.energia && <span className="selo selo-energia">{m.energia} energia</span>}
              {!!m?.sinal && <span className="selo selo-sinal">{m.sinal} sem sinal</span>}
              {fora - (m?.energia ?? 0) - (m?.sinal ?? 0) > 0 && <span className="selo selo-outro">{fora - (m?.energia ?? 0) - (m?.sinal ?? 0)} outros</span>}
              {!fora && <span className="selo selo-bom">todas online</span>}
              {falhas > 0 && <span className="selo selo-sinal">falha na coleta</span>}
              {saude === 'sem_dados' && <span className="selo">{ROTULO_SAUDE[saude]}</span>}
            </>}
      </span>
    </Link>
  )
}
