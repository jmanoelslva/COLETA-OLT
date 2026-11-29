import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, type ClasseRx, type DetalheOlt, type Onu } from '../../api'
import { Estado, Regua, Seta, useDados } from '../../componentes/comum'
import { useParametros } from '../../parametros'
import { BotaoFiltros, Folha, FiltrosAtivos, GradePons } from '../../componentes/Folha'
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
  const ativos: { rotulo: string; tirar: () => void; tom: 'ruim' | 'info' }[] = [
    ...(situacao !== 'todas' ? [{ rotulo: SITUACOES.find(s => s.id === situacao)!.nome === 'Problema' ? 'Com problema' : SITUACOES.find(s => s.id === situacao)!.nome, tirar: () => mudar({ mostrar: null }), tom: 'ruim' as const }] : []),
    ...motivos.map(m => ({ rotulo: ROTULO_MOTIVO[m], tirar: () => alternar('motivo', motivos, m), tom: 'ruim' as const })),
    ...classes.map(c => ({ rotulo: `Sinal ${ROTULO_CLASSE[c].toLowerCase()}`, tirar: () => alternar('sinal', classes, c), tom: 'info' as const })),
    ...(busca.get('ordem') ? [{ rotulo: ORDENS.find(o => o.id === ordem)!.nome, tirar: () => mudar({ ordem: null }), tom: 'info' as const }] : []),
  ]
  const nFiltros = ativos.length

  return (
    <>
      <div className="barra-filtros">
        <div className="linha-busca">
          <label className="campo-busca">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            <input type="search" placeholder="Cliente ou serial nesta OLT…" value={texto} enterKeyHint="search"
              onChange={e => setTexto(e.target.value)} aria-label="Buscar ONU nesta OLT" />
          </label>
          <BotaoFiltros n={nFiltros} aoAbrir={() => setFolhaAberta(true)} />
        </div>

        <GradePons portas={olt.portas.map(p => ({ porta: p.porta, online: p.onus_online, total: p.onus_total }))}
          atual={buscandoTudo ? null : porta ?? null} aoEscolher={p => mudar({ porta: p === null ? 'todas' : String(p) })} />

        <FiltrosAtivos ativos={ativos} contagem={dados ? `${resultado.length} de ${dados.length}${buscandoTudo ? ' na OLT' : ''}` : undefined} />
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

function LinhaOnu({ o, oltId }: { o: Onu; oltId: string }) {
  const motivo = motivoOffline(o.last_down_cause)
  const { limites: l } = useParametros()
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
          <span className="rx" title={`Sinal na ONU: ${ROTULO_CLASSE[o.classe_rx]} · na OLT: ${ROTULO_CLASSE[o.classe_rx_olt]}`}>
            <b className={`v-${o.classe_rx}`}>{dbm(o.rx)}</b>
            <Regua valor={o.rx} critico={l.rx_onu_critico} atencao={l.rx_onu_atencao} saturado={l.rx_onu_saturado} />
            <small>OLT <span className={`v-${o.classe_rx_olt}`}>{dbm(o.rx_olt)}</span></small>
          </span>
        ) : (
          <span className={`selo selo-${motivo}`}>{textoOffline(o.last_down_cause).replace(/^Offline, /, '').replace(/^./, c => c.toUpperCase())}</span>
        )}
        <Seta />
      </Link>
    </li>
  )
}
