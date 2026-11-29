import { useState } from 'react'
import { BotaoFiltros, Folha, FiltrosAtivos, GradePons } from '../../componentes/Folha'
import { api, type DetalheOlt } from '../../api'
import { Estado, useDados } from '../../componentes/comum'
import { DataAlarme, Local } from './AbaAlarmes'
import { useParametros } from '../../parametros'

const PERIODOS = [
  { h: 1, nome: '1 h' }, { h: 6, nome: '6 h' }, { h: 24, nome: '24 h' },
  { h: 24 * 7, nome: '7 d' }, { h: 24 * 30, nome: '30 d' }, { h: 24 * 90, nome: '90 d' },
]

const TIPOS = [
  { id: '', nome: 'Todos os tipos' },
  { id: 'queda', nome: 'Queda de ONU' },
  { id: 'los_pon', nome: 'PON sem sinal' },
  { id: 'tx_onu', nome: 'TX da ONU' },
  { id: 'rx_onu', nome: 'RX da ONU' },
  { id: 'uni_link', nome: 'Porta LAN' },
  { id: 'sfp_incompativel', nome: 'SFP' },
]

export function AbaHistorico({ olt, porta, onuId }: { olt: DetalheOlt | { id: string; portas_pon: number[] }; porta?: number; onuId?: number }) {
  const [horas, setHoras] = useState(24)
  const { valores } = useParametros()
  const [fPorta, setFPorta] = useState<number | ''>(porta ?? '')
  const [codigo, setCodigo] = useState('')
  const fixo = onuId != null
  const [folha, setFolha] = useState(false)
  const { dados, erro, carregando, recarregar } = useDados(
    () => api.alarmesHistorico(olt.id, {
      horas, porta: fPorta === '' ? undefined : fPorta, onu_id: onuId, codigo: codigo || undefined,
    }),
    [olt.id, horas, fPorta, codigo, onuId], 60_000,
  )

  return (
    <>
      <div className="barra-filtros">
        <div className="linha-busca">
          <div className="segmentos segmentos-cheios" role="group" aria-label="Período">
            {PERIODOS.filter(p => p.h <= 24 * (valores?.retencao_dias ?? 90)).map(p => (
              <button key={p.h} type="button" aria-pressed={horas === p.h} onClick={() => setHoras(p.h)}>{p.nome}</button>
            ))}
          </div>
          <BotaoFiltros n={(fPorta !== '' && !fixo ? 1 : 0) + (codigo ? 1 : 0)} aoAbrir={() => setFolha(true)} />
        </div>
        <FiltrosAtivos
          ativos={[
            ...(fPorta !== '' && !fixo ? [{ rotulo: `PON ${fPorta}`, tirar: () => setFPorta('') }] : []),
            ...(codigo ? [{ rotulo: TIPOS.find(t => t.id === codigo)!.nome, tirar: () => setCodigo('') }] : []),
          ]}
          contagem={dados ? `${dados.eventos.length}${dados.limite_atingido ? '+' : ''} eventos` : undefined} />
      </div>
      {folha && (
        <Folha titulo="Filtros" aoFechar={() => setFolha(false)}
          rodape={<>
            <button type="button" className="botao-sec" onClick={() => { if (!fixo) setFPorta(''); setCodigo('') }}>Limpar</button>
            <button type="button" className="botao" onClick={() => setFolha(false)}>Ver eventos</button>
          </>}>
          {!fixo && (
            <fieldset className="grupo-filtro">
              <legend>Porta PON</legend>
              <GradePons compacta portas={olt.portas_pon.map(p => ({ porta: p }))}
                atual={fPorta === '' ? null : fPorta} aoEscolher={p => setFPorta(p ?? '')} />
            </fieldset>
          )}
          <fieldset className="grupo-filtro">
            <legend>Tipo de evento</legend>
            <div className="opcoes-lista">
              {TIPOS.map(t => (
                <label key={t.id}>
                  <input type="radio" name="tipo-evento" checked={codigo === t.id} onChange={() => setCodigo(t.id)} />
                  {t.nome}
                </label>
              ))}
            </div>
          </fieldset>
        </Folha>
      )}
      <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
        {dados?.eventos.length === 0 && <p className="vazio">Nenhum evento nesse período.</p>}
        <ol className="linha-tempo">
          {dados?.eventos.map(e => (
            <li key={e.id} className={e.acao === 'normalizou' ? 'normalizou' : ''}>
              <span className="lt-quando"><DataAlarme a={e} segundos empilhada /></span>
              <span className={`lt-bola b-${e.acao === 'normalizou' ? 'volta' : /energia/i.test(e.rotulo) ? 'energia' : e.severidade}`} aria-hidden="true" />
              <span className="lt-o-que">
                <strong>{e.acao === 'normalizou' ? `Normalizou: ${e.rotulo}` : e.rotulo}</strong>
                {!fixo && <span className="lt-onde"><Local a={e} oltId={olt.id} />{e.descricao && <span className="cliente">{e.descricao}</span>}</span>}
              </span>
            </li>
          ))}
        </ol>
        {dados?.limite_atingido && (
          <p className="nota">Mostrando os eventos mais recentes. Diminua o período ou filtre para ver os anteriores.</p>
        )}
      </Estado>
    </>
  )
}
