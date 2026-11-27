import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, type ClasseRx, type DetalheOlt, type Onu } from '../../api'
import { Estado, Seta, useDados } from '../../componentes/comum'
import { ROTULO_CLASSE, ROTULO_MOTIVO, dbm, motivoOffline, textoOffline, type MotivoOffline } from '../../formatos'

type Situacao = 'todas' | 'online' | 'offline' | 'problemas'
type Ordem = 'posicao' | 'sinal' | 'nome' | 'quedas'

const SITUACOES: { id: Situacao; nome: string }[] = [
  { id: 'todas', nome: 'Todas' }, { id: 'online', nome: 'Online' },
  { id: 'offline', nome: 'Offline' }, { id: 'problemas', nome: 'Problema' },
]
const MOTIVOS: MotivoOffline[] = ['sinal', 'energia', 'gerencia', 'ranging', 'outro', 'sem_registro']
const CLASSES: ClasseRx[] = ['bom', 'atencao', 'critico', 'saturado']
const ORDENS: { id: Ordem; nome: string }[] = [
  { id: 'posicao', nome: 'Posição (PON / ONU)' }, { id: 'sinal', nome: 'Pior sinal primeiro' },
  { id: 'nome', nome: 'Nome do cliente' }, { id: 'quedas', nome: 'Mais alarmes na última hora' },
]

const temProblema = (o: Onu) => o.gravidade >= 2 || (!o.online && /^losi?$/i.test(o.last_down_cause ?? ''))
const naSituacao = (o: Onu, s: Situacao) =>
  s === 'todas' || (s === 'online' ? o.online : s === 'offline' ? !o.online : temProblema(o))
const lista = (v: string | null) => (v ? v.split(',').filter(Boolean) : [])

export function AbaOnus({ olt }: { olt: DetalheOlt }) {
  const [busca, setBusca] = useSearchParams()
  // Porta é o filtro principal: abre na primeira PON. "todas" = OLT inteira.
  const portaParam = busca.get('porta')
  const porta = portaParam === 'todas' ? undefined : Number(portaParam) || olt.portas_pon[0]
  const situacao = (busca.get('mostrar') as Situacao | null) ?? 'todas'
  const motivos = lista(busca.get('motivo')) as MotivoOffline[]
  const classes = lista(busca.get('sinal')) as ClasseRx[]
  const ordem = (busca.get('ordem') as Ordem | null) ?? (situacao === 'problemas' ? 'sinal' : 'posicao')
  const [texto, setTexto] = useState('')
  const [folhaAberta, setFolhaAberta] = useState(false)
  // Buscando cliente/serial: procura na OLT inteira, não só na porta aberta.
  const buscandoTudo = texto.trim().length >= 2
  const alvo = buscandoTudo ? undefined : porta
  const { dados, erro, carregando, recarregar } = useDados(() => api.onus(olt.id, alvo), [olt.id, alvo], 60_000)

  const mudar = (mudancas: Record<string, string | null>) => {
    const n = new URLSearchParams(busca)
    for (const [k, v] of Object.entries(mudancas)) { if (v === null || v === '') n.delete(k); else n.set(k, v) }
    setBusca(n, { replace: true })
  }
  const alternar = (chave: 'motivo' | 'sinal', atual: string[], valor: string) =>
    mudar({ [chave]: (atual.includes(valor) ? atual.filter(x => x !== valor) : [...atual, valor]).join(',') || null })

  const filtrar = (o: Onu, ignorar?: 'situacao' | 'motivo' | 'sinal') =>
    (ignorar === 'situacao' || naSituacao(o, situacao))
    && (ignorar === 'motivo' || !motivos.length || (!o.online && motivos.includes(motivoOffline(o.last_down_cause))))
    && (ignorar === 'sinal' || !classes.length || (o.online && classes.includes(o.classe_rx)))

  const resultado = useMemo(() => {
    const t = texto.trim().toLowerCase()
    const ord: Record<Ordem, (a: Onu, b: Onu) => number> = {
      posicao: (a, b) => a.porta - b.porta || a.onu_id - b.onu_id,
      sinal: (a, b) => b.gravidade - a.gravidade || (a.rx ?? 0) - (b.rx ?? 0),
      nome: (a, b) => (a.descricao ?? a.sn ?? '').localeCompare(b.descricao ?? b.sn ?? ''),
      quedas: (a, b) => b.eventos_1h - a.eventos_1h || a.porta - b.porta || a.onu_id - b.onu_id,
    }
    return (dados ?? [])
      .filter(o => !buscandoTudo || (o.sn ?? '').toLowerCase().includes(t) || (o.descricao ?? '').toLowerCase().includes(t)
        || `${o.porta}/${o.onu_id}` === t)
      .filter(o => filtrar(o))
      .sort(ord[ordem])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, texto, buscandoTudo, situacao, motivos.join(), classes.join(), ordem])

  // Filtros ativos viram chips com × (o que a pessoa escolheu fica à vista).
  const ativos: { rotulo: string; tirar: () => void; tom: string }[] = [
    ...(situacao !== 'todas' ? [{ rotulo: SITUACOES.find(s => s.id === situacao)!.nome === 'Problema' ? 'Com problema' : SITUACOES.find(s => s.id === situacao)!.nome, tirar: () => mudar({ mostrar: null }), tom: 'ruim' }] : []),
    ...motivos.map(m => ({ rotulo: ROTULO_MOTIVO[m], tirar: () => alternar('motivo', motivos, m), tom: 'ruim' })),
    ...classes.map(c => ({ rotulo: `Sinal ${ROTULO_CLASSE[c].toLowerCase()}`, tirar: () => alternar('sinal', classes, c), tom: 'info' })),
    ...(busca.get('ordem') ? [{ rotulo: ORDENS.find(o => o.id === ordem)!.nome, tirar: () => mudar({ ordem: null }), tom: 'info' }] : []),
  ]
  const nFiltros = ativos.length

  return (
    <>
      <div className="barra-filtros">
        <div className="linha-busca">
          <label className="campo-busca">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            <input type="search" placeholder="Cliente ou serial nesta OLT" value={texto} enterKeyHint="search"
              onChange={e => setTexto(e.target.value)} aria-label="Buscar ONU nesta OLT" />
          </label>
          <button type="button" className="botao-filtros" onClick={() => setFolhaAberta(true)} aria-haspopup="dialog">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Filtros{nFiltros > 0 && <span className="contador">{nFiltros}</span>}
          </button>
        </div>

        <div className="rolagem-x" role="group" aria-label="Porta PON">
          <button className="chip" aria-pressed={!buscandoTudo && porta === undefined} onClick={() => mudar({ porta: 'todas' })}>Todas</button>
          {olt.portas.map(p => (
            <button key={p.porta} className="chip" aria-pressed={!buscandoTudo && porta === p.porta}
              onClick={() => mudar({ porta: String(p.porta) })}>
              PON {p.porta} <small>{p.onus_online}/{p.onus_total}</small>
            </button>
          ))}
        </div>

        {(nFiltros > 0 || dados) && (
          <div className="filtros-ativos">
            {ativos.map(a => (
              <span key={a.rotulo} className={`filtro-ativo tom-${a.tom}`}>
                {a.rotulo}
                <button type="button" onClick={a.tirar} aria-label={`Tirar filtro ${a.rotulo}`}>×</button>
              </span>
            ))}
            {dados && <span className="contagem">{resultado.length} de {dados.length}{buscandoTudo ? ' na OLT' : ''}</span>}
          </div>
        )}
      </div>

      <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
        {resultado.length === 0 ? (
          <p className={nFiltros && !buscandoTudo ? 'vazio boa' : 'vazio'}>
            {buscandoTudo ? 'Nenhuma ONU com esse cliente ou serial.'
              : nFiltros ? 'Nenhuma ONU com esses filtros.' : 'Nenhuma ONU nesta porta.'}
          </p>
        ) : (
          <ul className="lista-onus">
            {resultado.map(o => <LinhaOnu key={`${o.porta}/${o.onu_id}`} o={o} oltId={olt.id} />)}
          </ul>
        )}
      </Estado>

      {folhaAberta && (
        <Folha titulo="Filtros" aoFechar={() => setFolhaAberta(false)}
          rodape={<>
            <button type="button" className="botao-sec" onClick={() => mudar({ mostrar: null, motivo: null, sinal: null, ordem: null })}>Limpar</button>
            <button type="button" className="botao" onClick={() => setFolhaAberta(false)}>Ver {resultado.length} ONUs</button>
          </>}>
          <fieldset className="grupo-filtro">
            <legend>Situação</legend>
            <div className="segmentos segmentos-cheios" role="group">
              {SITUACOES.map(s => (
                <button key={s.id} type="button" aria-pressed={situacao === s.id}
                  onClick={() => mudar({ mostrar: s.id === 'todas' ? null : s.id })}>
                  {s.nome} <small>{(dados ?? []).filter(o => naSituacao(o, s.id) && filtrar(o, 'situacao')).length}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="grupo-filtro">
            <legend>Motivo offline</legend>
            <div className="chips">
              {MOTIVOS.map(m => {
                const n = (dados ?? []).filter(o => !o.online && motivoOffline(o.last_down_cause) === m && filtrar(o, 'motivo')).length
                if (!n && !motivos.includes(m)) return null
                return (
                  <button key={m} type="button" className={`chip chip-motivo motivo-${m}`} aria-pressed={motivos.includes(m)}
                    onClick={() => alternar('motivo', motivos, m)}>{ROTULO_MOTIVO[m]} <small>{n}</small></button>
                )
              })}
            </div>
          </fieldset>
          <fieldset className="grupo-filtro">
            <legend>Sinal na ONU</legend>
            <div className="chips">
              {CLASSES.map(c => (
                <button key={c} type="button" className="chip chip-classe" aria-pressed={classes.includes(c)}
                  onClick={() => alternar('sinal', classes, c)}>
                  <i className={`ponto-classe c-${c}`} aria-hidden="true" />{ROTULO_CLASSE[c]}
                  <small>{(dados ?? []).filter(o => o.online && o.classe_rx === c && filtrar(o, 'sinal')).length}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="grupo-filtro">
            <legend>Ordenar por</legend>
            <div className="opcoes-lista">
              {ORDENS.map(o => (
                <label key={o.id}>
                  <input type="radio" name="ordem" checked={ordem === o.id} onChange={() => mudar({ ordem: o.id })} />
                  {o.nome}
                </label>
              ))}
            </div>
          </fieldset>
        </Folha>
      )}
    </>
  )
}

/** Folha que sobe de baixo (como num app). Fecha no fundo, no × ou no Esc. */
export function Folha({ titulo, aoFechar, rodape, children }: {
  titulo: string; aoFechar: () => void; rodape?: React.ReactNode; children: React.ReactNode
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    document.addEventListener('keydown', esc)
    document.documentElement.classList.add('folha-aberta')
    return () => { document.removeEventListener('keydown', esc); document.documentElement.classList.remove('folha-aberta') }
  }, [aoFechar])
  return (
    <div className="folha-fundo" onClick={aoFechar}>
      <section className="folha" role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <span className="folha-alca" aria-hidden="true" />
        <header className="folha-cabeca">
          <h2>{titulo}</h2>
          <button type="button" className="folha-fechar" onClick={aoFechar} aria-label="Fechar">×</button>
        </header>
        <div className="folha-corpo">{children}</div>
        {rodape && <footer className="folha-rodape">{rodape}</footer>}
      </section>
    </div>
  )
}

function LinhaOnu({ o, oltId }: { o: Onu; oltId: string }) {
  const motivo = motivoOffline(o.last_down_cause)
  return (
    <li>
      <Link to={`/olt/${oltId}/onu/${o.porta}/${o.onu_id}`} className={`onu-linha grav-${o.gravidade}`}>
        <i className={`ponto ${o.online ? (o.gravidade >= 3 ? 'ponto-ruim' : o.gravidade >= 2 ? 'ponto-atento' : 'ponto-on') : 'ponto-cinza'}`} aria-hidden="true" />
        <span className="onu-quem">
          <strong>{o.descricao ?? o.sn ?? 'Sem descrição'}</strong>
          <span className="sutil">{o.porta}/{o.onu_id}{o.descricao && o.sn ? <> · <span className="mono">{o.sn}</span></> : ''}</span>
          {o.alertas.length > 0 && <span className="onu-alerta">{o.alertas[0]}{o.alertas.length > 1 ? ` (+${o.alertas.length - 1})` : ''}</span>}
        </span>
        {o.online ? (
          <span className="onu-sinal">
            <span className={`v-${o.classe_rx}`} title={`Sinal na ONU: ${ROTULO_CLASSE[o.classe_rx]}`}><small>ONU</small>{dbm(o.rx)}</span>
            <span className={`v-${o.classe_rx_olt}`} title={`Sinal na OLT: ${ROTULO_CLASSE[o.classe_rx_olt]}`}><small>OLT</small>{dbm(o.rx_olt)}</span>
          </span>
        ) : (
          <span className={`selo-motivo motivo-${motivo}`}>{textoOffline(o.last_down_cause).replace(/^Offline, /, '').replace(/^./, c => c.toUpperCase())}</span>
        )}
        <Seta />
      </Link>
    </li>
  )
}
