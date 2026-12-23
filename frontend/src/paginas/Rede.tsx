import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, type Incidente, type ResultadoBusca, type ResumoOlt } from '../api'
import { useCabecalho } from '../componentes/cabecalho'
import { Berco, type EstadoLed } from '../componentes/Berco'
import { Estado, Seta, useDados } from '../componentes/comum'
import { Icone } from '../componentes/Icone'
import { ROTULO_CLASSE, ROTULO_SEV, dbm, ha, motivoOffline, textoOffline } from '../formatos'

/* ---------- dados da rede: uma busca só, compartilhada pelo menu e pelas telas ---------- */

type Saude = 'ok' | 'atencao' | 'critico' | 'sem_dados' | 'pausada'
const ROTULO_SAUDE: Record<Saude, string> = {
  ok: 'Normal', atencao: 'Atenção', critico: 'Crítico', sem_dados: 'Sem coleta', pausada: 'Pausada',
}
const LED_SAUDE: Record<Saude, EstadoLed> = { ok: 'ok', atencao: 'atencao', critico: 'critico', sem_dados: 'apagado', pausada: 'apagado' }
const PESO_SEV: Record<string, number> = { critico: 0, maior: 1, menor: 2, info: 3 }
// Problema de uma ONU só: fica em "ONUs", fora das ocorrências de PON/OLT.
export const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])

export interface Ocorrencia { oltId: string; oltNome?: string; i: Incidente }

interface DadosRede {
  olts: ResumoOlt[] | null
  incidentes: Record<string, Incidente[]>
  analisado: boolean
  /** Nomes das OLTs cujo diagnóstico não respondeu. */
  semDiagnostico: string[]
  erro: string | null
  carregando: boolean
  recarregar: () => void
}
const Ctx = createContext<DadosRede>({ olts: null, incidentes: {}, analisado: false, semDiagnostico: [], erro: null, carregando: true, recarregar: () => {} })
export const useRede = () => useContext(Ctx)

export function ProvedorRede({ children }: { children: ReactNode }) {
  const { dados, erro, carregando, recarregar } = useDados(api.olts, [], 30_000)
  const [incidentes, setIncidentes] = useState<Record<string, Incidente[]>>({})
  const [analisado, setAnalisado] = useState(false)
  const [semDiagnostico, setSemDiagnostico] = useState<string[]>([])
  // Refaz o diagnóstico só quando alguma coleta terminou, ou a cada leitura enquanto houver falha.
  const chave = dados?.map(o => `${o.id}:${Object.values(o.coletas).map(c => c.ultimo_ok).join()}`).join('|')
  useEffect(() => {
    if (!dados) return
    let vivo = true
    Promise.all(dados.filter(o => o.coleta_suportada).map(o =>
      api.diagnostico(o.id).then(d => ({ o, d })).catch(() => ({ o, d: null })),
    )).then(r => {
      if (!vivo) return
      // Falhou: mantém o último diagnóstico conhecido da OLT.
      setIncidentes(antes => Object.fromEntries(r.map(({ o, d }) => [o.id, d ?? antes[o.id] ?? []])))
      setSemDiagnostico(r.filter(x => !x.d).map(x => x.o.nome))
      setAnalisado(true)
    })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, semDiagnostico.length ? dados : null])
  return <Ctx.Provider value={{ olts: dados, incidentes, analisado, semDiagnostico, erro, carregando, recarregar }}>{children}</Ctx.Provider>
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

/** Ocorrências de PON/OLT (críticas e maiores), da mais grave e com mais clientes para a menor. */
export function ocorrenciasGraves(olts: ResumoOlt[] | null, incidentes: Record<string, Incidente[]>): Ocorrencia[] {
  const nome = Object.fromEntries((olts ?? []).map(o => [o.id, o.nome]))
  return Object.entries(incidentes)
    .flatMap(([id, l]) => l.filter(i => (i.severidade === 'critico' || i.severidade === 'maior') && !POR_ONU.has(i.categoria))
      .map(i => ({ oltId: id, oltNome: nome[id], i })))
    .sort((a, b) => PESO_SEV[a.i.severidade] - PESO_SEV[b.i.severidade] || (b.i.onus?.length ?? 0) - (a.i.onus?.length ?? 0))
}

const fora = (o: ResumoOlt) => o.onus.total - o.onus.online
const pct = (on: number, total: number) => (total ? ((on / total) * 100).toFixed(1).replace('.', ',') : '0')
const ordenarOlts = (olts: ResumoOlt[], inc: Record<string, Incidente[]>) => olts
  .map(o => ({ o, saude: saudeDa(o, inc[o.id]) }))
  .sort((a, b) => Number(a.saude === 'pausada') - Number(b.saude === 'pausada') || fora(b.o) - fora(a.o) || a.o.nome.localeCompare(b.o.nome))

/* ---------- Início ---------- */

export function Rede() {
  const { olts, incidentes, analisado, semDiagnostico, erro, carregando, recarregar } = useRede()
  const ultima = olts?.flatMap(o => Object.values(o.coletas).map(c => c.ultimo_ok)).filter(Boolean).sort().pop()
  useCabecalho({ titulo: 'Início', subtitulo: olts ? `atualizado ${ha(ultima)}` : undefined }, [ultima, !!olts])
  const graves = ocorrenciasGraves(olts, incidentes)
  const analisando = !!olts?.length && !analisado

  return (
    <main className="pagina">
      <Estado erro={erro} carregando={carregando} vazio={!olts} tentar={recarregar}>
        {olts?.length === 0 && <SemOlts />}
        {olts && olts.length > 0 && (
          <>
            <Numeros olts={olts} />
            <div className="colunas">
              <section className="secao" aria-label="Precisa de ação">
                <div className="secao-titulo">
                  <h2>Precisa de ação</h2>{graves.length > 0 && <span className="contador-sec">{graves.length}</span>}
                  {graves.length > 5 && <Link to="/ocorrencias">Ver todas</Link>}
                </div>
                <SemDiagnostico nomes={semDiagnostico} />
                {analisando ? <p className="carregando">Analisando as OLTs…</p>
                  : graves.length === 0 ? !semDiagnostico.length && <TudoCerto texto="Nenhum problema de PON ou de OLT agora." />
                  : <ListaOcorrencias itens={graves.slice(0, 5)} />}
              </section>
              <section className="secao" aria-label="OLTs">
                <div className="secao-titulo"><h2>OLTs</h2><Link to="/olts">Abrir lista</Link></div>
                <ul className="tabela-olts">
                  {ordenarOlts(olts, incidentes).map(({ o, saude }) => <LinhaOlt key={o.id} o={o} saude={saude} />)}
                </ul>
              </section>
            </div>
          </>
        )}
      </Estado>
    </main>
  )
}

function SemOlts() {
  return <p className="vazio">Nenhuma OLT cadastrada ainda. O admin do coletor cadastra em OLTs → Cadastrar OLT.</p>
}

/** Sem resposta do diagnóstico não é "nenhum problema". */
function SemDiagnostico({ nomes }: { nomes: string[] }) {
  if (!nomes.length) return null
  return <p className="aviso-campo" role="status">Diagnóstico sem resposta: {nomes.join(', ')}. Nova tentativa em até 30 s.</p>
}

function TudoCerto({ texto }: { texto: string }) {
  return <p className="tudo-certo"><Icone nome="vazio" tamanho={18} />{texto}</p>
}

/** Quatro números da rede: online, offline (por causa), sem sinal, alarmes graves. */
function Numeros({ olts }: { olts: ResumoOlt[] }) {
  const soma = (f: (o: ResumoOlt) => number) => olts.reduce((s, o) => s + f(o), 0)
  const total = soma(o => o.onus.total)
  const online = soma(o => o.onus.online)
  const energia = soma(o => o.offline_por_motivo?.energia ?? 0)
  const sinal = soma(o => o.offline_por_motivo?.sinal ?? 0)
  const nFora = total - online
  const outros = nFora - energia - sinal
  const pons = soma(o => (o.portas ?? []).filter(p => p.link === 'down' || (p.total > 0 && p.los === p.total)).length)
  const alertas = soma(o => (o.alarmes_ativos.critico ?? 0) + (o.alarmes_ativos.maior ?? 0))
  return (
    <dl className="kpis">
      <div className="kpi bom"><dt>Online</dt><dd>{pct(online, total)}%</dd><span>{online} de {total} ONUs</span></div>
      <KpiOffline energia={energia} sinal={sinal} outros={outros} />
      <div className={`kpi ${sinal ? 'ruim' : ''}`}>
        <dt>Sem sinal (LOS)</dt><dd>{sinal}</dd>
        <span>{pons ? `${pons} PON${pons > 1 ? 's' : ''} inteira${pons > 1 ? 's' : ''}` : 'fibra ou conector'}</span>
      </div>
      <Link to="/ocorrencias" className={`kpi ${alertas ? 'atento' : ''}`}>
        <dt>Alarmes graves</dt><dd>{alertas}</dd><span>críticos e maiores ativos</span>
      </Link>
    </dl>
  )
}

/** Offline: total, barra dividida por causa e legenda (energia, sem sinal, outros). */
export function KpiOffline({ energia, sinal, outros }: { energia: number; sinal: number; outros: number }) {
  const total = energia + sinal + outros
  const partes = [
    { n: energia, cls: 'energia', rotulo: 'energia' },
    { n: sinal, cls: 'sinal', rotulo: 'sem sinal' },
    { n: outros, cls: 'outro', rotulo: outros === 1 ? 'outro' : 'outros' },
  ].filter(p => p.n > 0)
  return (
    <div className={`kpi kpi-offline ${total ? 'atento' : 'bom'}`}>
      <dt>Offline</dt>
      <dd>{total}</dd>
      {total === 0 ? <span>nenhuma ONU</span> : (
        <>
          <span className="causas" aria-hidden="true">
            {partes.map(p => <i key={p.cls} className={`c-${p.cls}`} style={{ flexGrow: p.n }} />)}
          </span>
          <ul className="legenda">
            {partes.map(p => <li key={p.cls}><i className={`c-${p.cls}`} aria-hidden="true" /><b>{p.n}</b> {p.rotulo}</li>)}
          </ul>
        </>
      )}
    </div>
  )
}

/** Ocorrências: berço = quantos clientes (ou o que foi afetado), LED = gravidade (energia em roxo). */
export function ListaOcorrencias({ itens }: { itens: Ocorrencia[] }) {
  return (
    <ul className="ocorrencias">
      {itens.map(({ oltId, oltNome, i }, n) => {
        const led: EstadoLed = i.categoria === 'queda_energia' ? 'energia'
          : i.severidade === 'critico' ? 'critico' : i.severidade === 'maior' ? 'atencao' : 'apagado'
        const qtd = i.onus?.length ?? 0
        const onde = [oltNome, i.porta != null && `PON ${i.porta}`, qtd > 0 && `${qtd} ${qtd === 1 ? 'cliente' : 'clientes'}`]
          .filter(Boolean).join(', ')
        return (
          <li key={n}>
            <Link to={destino(oltId, i)} className="oc">
              <Berco estado={led} titulo={ROTULO_SEV[i.severidade]}>
                {qtd || <Icone nome={i.porta != null ? 'onus' : 'equipamento'} tamanho={20} />}
              </Berco>
              <span className="oc-corpo">
                <span className="oc-titulo">{i.titulo}</span>
                {onde && <span className="oc-onde">{onde}</span>}
                <span className="oc-acao">{i.texto}</span>
              </span>
              <Seta />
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

/** OLT numa linha: situação, % online, faixa das PONs e quantas offline. */
function LinhaOlt({ o, saude }: { o: ResumoOlt; saude: Saude }) {
  const n = fora(o)
  return (
    <li>
      <Link to={`/olt/${o.id}`} className="linha-olt">
        <Berco pequeno estado={LED_SAUDE[saude]} titulo={ROTULO_SAUDE[saude]}><Icone nome="equipamento" tamanho={18} /></Berco>
        <span className="linha-olt-nome">
          <strong>{o.nome}</strong>
          {saude === 'pausada' ? <small>{ROTULO_SAUDE[saude]}</small> : <FaixaPons o={o} />}
        </span>
        {saude !== 'pausada' && <span className="linha-olt-num"><b>{pct(o.onus.online, o.onus.total)}%</b><small>{n ? `${n} offline` : 'todas online'}</small></span>}
        <Seta />
      </Link>
    </li>
  )
}

function FaixaPons({ o }: { o: ResumoOlt }) {
  if (!o.portas?.length) return null
  return (
    <span className="pons-faixa" aria-hidden="true">
      {o.portas.map(p => (
        <i key={p.porta} className={p.total === 0 ? 'p-vazia' : p.link === 'down' || p.los === p.total ? 'p-critico' : p.los > 0 ? 'p-atencao' : ''} />
      ))}
    </span>
  )
}

/* ---------- Ocorrências: tudo que pede ação, de todas as OLTs ---------- */

type FiltroOc = 'todas' | 'critico' | 'maior' | 'onus'

export function Ocorrencias() {
  const { olts, incidentes, analisado, semDiagnostico, erro, carregando, recarregar } = useRede()
  const [filtro, setFiltro] = useState<FiltroOc>('todas')
  useCabecalho({ titulo: 'Ocorrências', subtitulo: 'todas as OLTs' }, [])
  const nome = Object.fromEntries((olts ?? []).map(o => [o.id, o.nome]))
  const graves = ocorrenciasGraves(olts, incidentes)
  const deOnus: Ocorrencia[] = Object.entries(incidentes)
    .flatMap(([id, l]) => l.filter(i => POR_ONU.has(i.categoria)).map(i => ({ oltId: id, oltNome: nome[id], i })))
    .sort((a, b) => PESO_SEV[a.i.severidade] - PESO_SEV[b.i.severidade])
  const n = { todas: graves.length, critico: graves.filter(x => x.i.severidade === 'critico').length,
    maior: graves.filter(x => x.i.severidade === 'maior').length, onus: deOnus.length }
  const lista = filtro === 'todas' ? graves : filtro === 'onus' ? [] : graves.filter(x => x.i.severidade === filtro)

  return (
    <main className="pagina">
      <Estado erro={erro} carregando={carregando} vazio={!olts} tentar={recarregar}>
        <div className="segmentos segmentos-cheios" role="group" aria-label="Mostrar">
          {([['todas', 'PON e OLT'], ['critico', 'Críticas'], ['maior', 'Maiores'], ['onus', 'ONUs']] as const).map(([id, rotulo]) => (
            <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{rotulo}<b>{n[id]}</b></button>
          ))}
        </div>
        <SemDiagnostico nomes={semDiagnostico} />
        {!analisado ? <p className="carregando">Analisando as OLTs…</p>
          : filtro === 'onus'
            ? (deOnus.length === 0 ? !semDiagnostico.length && <TudoCerto texto="Nenhuma ONU com problema." /> : <ListaOnusProblema itens={deOnus} />)
            : (lista.length === 0 ? !semDiagnostico.length && <TudoCerto texto="Nada nesta categoria agora." /> : <ListaOcorrencias itens={lista} />)}
      </Estado>
    </main>
  )
}

/** Problema de uma ONU só: linha compacta (são muitas e o técnico abre uma por uma). */
export function ListaOnusProblema({ itens, limite }: { itens: Ocorrencia[]; limite?: number }) {
  return (
    <ul className="lista-onus">
      {(limite ? itens.slice(0, limite) : itens).map(({ oltId, oltNome, i }, n) => {
        const alvo = i.onus?.length === 1 && i.porta != null ? `/olt/${oltId}/onu/${i.porta}/${i.onus[0]}` : destino(oltId, i)
        return (
          <li key={n}>
            <Link to={alvo} className={`onu-linha grav-${i.severidade === 'maior' ? 3 : 2}`}>
              <span className={`ponto ${i.severidade === 'maior' ? 'ponto-critico' : 'ponto-atencao'}`} aria-hidden="true" />
              <span className="onu-quem">
                <strong>{i.descricao || i.titulo}</strong>
                <span className="onu-alerta">{i.texto}</span>
              </span>
              <span className="sutil onu-pos">{oltNome ? `${oltNome} · ` : ''}{i.porta}/{i.onus?.[0]}</span>
              <Seta />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/* ---------- OLTs: lista completa ---------- */

export function ListaOlts() {
  const { olts, incidentes, erro, carregando, recarregar } = useRede()
  const { admin } = useAdmin()
  useCabecalho({
    titulo: 'OLTs', subtitulo: olts ? `${olts.length} cadastrada${olts.length === 1 ? '' : 's'}` : undefined,
    acao: admin ? <Link to="/olts/nova" className="barra-acao" aria-label="Cadastrar OLT" title="Cadastrar OLT"><Icone nome="mais" tamanho={20} /></Link> : undefined,
  }, [olts?.length, admin])
  return (
    <main className="pagina">
      <Estado erro={erro} carregando={carregando} vazio={!olts} tentar={recarregar}>
        {olts?.length === 0 && <SemOlts />}
        <div className="olts">
          {olts && ordenarOlts(olts, incidentes).map(({ o, saude }) => <CartaoOlt key={o.id} o={o} saude={saude} />)}
        </div>
      </Estado>
    </main>
  )
}

function CartaoOlt({ o, saude }: { o: ResumoOlt; saude: Saude }) {
  const n = fora(o)
  const m = o.offline_por_motivo
  const outros = n - (m?.energia ?? 0) - (m?.sinal ?? 0)
  const falhas = Object.values(o.coletas).filter(c => c.ok === 0).length
  return (
    <Link to={`/olt/${o.id}`} className={`olt-card s-${saude}`}>
      <span className="olt-topo">
        <Berco estado={LED_SAUDE[saude]} titulo={ROTULO_SAUDE[saude]}><Icone nome="equipamento" tamanho={20} /></Berco>
        <span className="olt-nome">
          <h3 title={o.nome}>{o.nome}</h3>
          <p title={o.modelo || o.fabricante_nome}>{o.modelo || o.fabricante_nome}</p>
        </span>
        {saude === 'pausada'
          ? <span className="selo">{ROTULO_SAUDE[saude]}</span>
          : <span className="pct">{pct(o.onus.online, o.onus.total)}%<small>{o.onus.online}/{o.onus.total} online</small></span>}
      </span>
      {saude !== 'pausada' && <FaixaPons o={o} />}
      <span className="olt-rodape">
        {saude === 'pausada'
          ? <span className="sutil">{!o.coleta_suportada ? `Coleta de ${o.fabricante_nome} indisponível` : 'Coleta desativada'}</span>
          : <>
              {!!m?.energia && <span className="selo selo-energia">{m.energia} energia</span>}
              {!!m?.sinal && <span className="selo selo-sinal">{m.sinal} sem sinal</span>}
              {outros > 0 && <span className="selo selo-outro">{outros} outro{outros === 1 ? '' : 's'}</span>}
              {!n && <span className="selo selo-bom">todas online</span>}
              {falhas > 0 && <span className="selo selo-sinal">falha na coleta</span>}
              {saude === 'sem_dados' && <span className="selo">{ROTULO_SAUDE[saude]}</span>}
            </>}
      </span>
    </Link>
  )
}

/* ---------- Buscar: cliente ou serial em todas as OLTs ---------- */

export function Buscar() {
  useCabecalho({ titulo: 'Buscar', subtitulo: 'cliente ou serial em todas as OLTs' }, [])
  return <main className="pagina"><BuscaGlobal focar /></main>
}

/** O termo fica na URL: voltar da ONU mantém o resultado. */
function BuscaGlobal({ focar = false }: { focar?: boolean }) {
  const [params, setParams] = useSearchParams()
  const [texto, setTexto] = useState(params.get('q') ?? '')
  const [res, setRes] = useState<ResultadoBusca[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const termo = texto.trim()

  useEffect(() => { if (focar && !termo) campo.current?.focus() }, [focar]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const n = new URLSearchParams(params)
    if (termo) n.set('q', termo); else n.delete('q')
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
        <Icone nome="busca" tamanho={20} />
        <input ref={campo} type="search" value={texto} onChange={e => setTexto(e.target.value)} enterKeyHint="search"
          placeholder="Nome do cliente ou serial da ONU…" aria-label="Buscar cliente ou serial em todas as OLTs" />
        {texto && <button type="button" className="busca-limpar" onClick={() => setTexto('')} aria-label="Limpar busca">×</button>}
      </label>
      {!res && !erro && <p className="nota">Digite pelo menos 2 letras. Vale parte do nome ou do serial.</p>}
      {erro && <p className="aviso-erro" role="alert">{erro}</p>}
      {res && (
        res.length === 0 ? <p className="vazio">Nenhuma ONU com “{termo}”.</p> : (
          <ul className="lista-onus">
            {res.map(r => (
              <li key={`${r.olt_id}/${r.porta}/${r.onu_id}`}>
                <Link to={`/olt/${r.olt_id}/onu/${r.porta}/${r.onu_id}`} className="onu-linha">
                  <span className={`ponto ${r.online ? 'ponto-ok' : 'ponto-cinza'}`} aria-hidden="true" />
                  <span className="onu-quem">
                    <strong>{r.descricao ?? r.sn ?? 'Sem descrição'}</strong>
                    <span className="sutil">{r.olt_nome} · PON {r.porta} · ONU {r.onu_id}{r.descricao && r.sn ? ` · ${r.sn}` : ''}</span>
                  </span>
                  {r.online
                    ? <span className={`rx-valor v-${r.classe_rx}`} title={r.rx != null ? `Sinal na ONU: ${ROTULO_CLASSE[r.classe_rx]}` : undefined}>
                        {r.rx != null ? `${dbm(r.rx)} dBm` : 'Online'}
                      </span>
                    : <span className={`selo selo-${motivoOffline(r.last_down_cause)}`}>{textoOffline(r.last_down_cause).replace(/^Offline, /, '')}</span>}
                  <Seta />
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
      {res && res.length >= 30 && <p className="nota">Mostrando as 30 primeiras. Digite mais para refinar.</p>}
    </div>
  )
}
