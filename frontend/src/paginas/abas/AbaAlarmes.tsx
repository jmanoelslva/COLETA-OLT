import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Alarme, type DetalheOlt, type Severidade } from '../../api'
import { Estado, Sev, useDados } from '../../componentes/comum'
import { ROTULO_SEV, diaEHora, quando } from '../../formatos'

export function Local({ a, oltId }: { a: Alarme; oltId: string }) {
  if (a.porta == null) return <span>OLT</span>
  if (a.onu_id == null) return <span>PON {a.porta}</span>
  return (
    <Link to={`/olt/${oltId}/onu/${a.porta}/${a.onu_id}`}>
      ONU {a.porta}/{a.onu_id}{a.uni ? `, LAN ${a.uni.split('/')[1]}` : ''}
    </Link>
  )
}

/** `empilhada`: dia em cima e hora embaixo (coluna de data da linha do tempo). */
export function DataAlarme({ a, segundos = false, empilhada = false }: { a: Alarme; segundos?: boolean; empilhada?: boolean }) {
  if (!a.data_utc) {
    return <span className="sutil" title={`A OLT registrou ${a.data_olt}, mas estava sem relógio`}>data desconhecida</span>
  }
  if (empilhada) {
    const [dia, h] = diaEHora(a.data_utc, segundos)
    return (
      <time className="data-empilhada" dateTime={a.data_utc} title={a.data_estimada ? `A OLT registrou ${a.data_olt} (estava sem relógio)` : undefined}>
        <b>{dia}</b><span>{h}</span>{a.data_estimada ? <small>estimada</small> : null}
      </time>
    )
  }
  return (
    <time dateTime={a.data_utc} title={a.data_estimada ? `A OLT registrou ${a.data_olt} (estava sem relógio)` : undefined}>
      {quando(a.data_utc, segundos)}{a.data_estimada ? <span className="sutil"> estimada</span> : null}
    </time>
  )
}

const GRAVIDADES: Severidade[] = ['critico', 'maior', 'menor', 'info']

export function AbaAlarmes({ olt, limite }: { olt: DetalheOlt; limite?: number }) {
  const { dados, erro, carregando, recarregar } = useDados(() => api.alarmesAtivos(olt.id), [olt.id], 30_000)
  const [sev, setSev] = useState<Severidade | ''>('')
  const [todos, setTodos] = useState(!limite)
  const contagem = (s: Severidade) => dados?.filter(a => a.severidade === s).length ?? 0
  const lista = dados?.filter(a => !sev || a.severidade === sev) ?? []

  return (
    <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
      {/* Gravidade em controle segmentado: cada opção com a quantidade e a cor dela. */}
      <div className="segmentos segmentos-cheios" role="group" aria-label="Filtrar por gravidade">
        <button type="button" aria-pressed={sev === ''} onClick={() => setSev('')}>
          Todos<b>{dados?.length ?? 0}</b>
        </button>
        {GRAVIDADES.map(s => (
          <button key={s} type="button" className={`g-${s}`} aria-pressed={sev === s} disabled={!contagem(s)}
            onClick={() => setSev(s)}>
            {ROTULO_SEV[s]}<b>{contagem(s)}</b>
          </button>
        ))}
      </div>
      {lista.length === 0 && <p className="vazio boa">Nenhum alarme ativo{sev ? ' com essa gravidade' : ''}.</p>}
      {lista.length > 0 && (
        <ul className="lista-alarmes">
          {(todos ? lista : lista.slice(0, limite)).map(a => (
            <li key={String(a.id ?? a.chave)} className={`alarme borda-${a.severidade}`}>
              <span className="alarme-texto">
                <strong>{a.rotulo}</strong>
                <span className="sutil">
                  <Local a={a} oltId={olt.id} />{a.descricao && <> · {a.descricao}</>}
                </span>
              </span>
              <span className="alarme-lado">
                <Sev s={a.severidade} />
                <span className="sutil">desde <DataAlarme a={a} /></span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!todos && lista.length > limite! && (
        <button type="button" className="botao-sec" onClick={() => setTodos(true)}>Mostrar todos os {lista.length}</button>
      )}
    </Estado>
  )
}
