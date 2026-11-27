import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import { GraficoSinal } from '../componentes/GraficoSinal'
import { BotaoCopiar, Estado, useDados } from '../componentes/comum'
import { ROTULO_CLASSE, dataOlt, dbm, duracao, estadoOlt, ha, haDataOlt, num, textoOffline } from '../formatos'
import { useParametros } from '../parametros'
import { AbaHistorico } from './abas/AbaHistorico'
import { useCabecalho } from '../componentes/cabecalho'
import { Icone } from '../componentes/Icone'
import type { ClasseRx } from '../api'

const PERIODOS = [{ h: 24, nome: '24 h' }, { h: 72, nome: '3 dias' }, { h: 24 * 7, nome: '7 dias' }, { h: 24 * 30, nome: '30 dias' }, { h: 24 * 90, nome: '90 dias' }]

export function Onu() {
  const { id = '', porta: p = '', onu: n = '' } = useParams()
  const porta = Number(p)
  const onuId = Number(n)
  const { limites, valores } = useParametros()
  const periodos = PERIODOS.filter(x => x.h <= 24 * (valores?.retencao_dias ?? 90))
  const [horas, setHoras] = useState(72)
  const [atualizando, setAtualizando] = useState(false)
  const [erroAtualizar, setErroAtualizar] = useState<string | null>(null)
  const { dados: onu, erro, carregando, recarregar, setDados } = useDados(() => api.onu(id, porta, onuId), [id, porta, onuId])
  const sinais = useDados(() => api.sinais(id, porta, onuId, horas), [id, porta, onuId, horas])

  const atualizar = async () => {
    setAtualizando(true)
    setErroAtualizar(null)
    try {
      setDados(await api.atualizarOnu(id, porta, onuId))
      sinais.recarregar()
    } catch (e) {
      setErroAtualizar(e instanceof Error ? e.message : String(e))
    } finally {
      setAtualizando(false)
    }
  }

  useCabecalho({
    titulo: onu?.descricao ?? `ONU ${porta}/${onuId}`,
    subtitulo: `${id.toUpperCase()} · PON ${porta} · ONU ${onuId}`,
    voltarPara: `/olt/${id}?aba=onus&porta=${porta}`, voltarRotulo: `ONUs da PON ${porta}`,
  }, [onu?.descricao, id, porta, onuId])

  const desde = onu && (onu.online
    ? (onu.online_seg != null ? `há ${duracao(onu.online_seg)}`
      : onu.last_up ? `desde ${dataOlt(onu.last_up)}`
      : onu.last_down && haDataOlt(onu.last_down) ? `desde a última queda, há ${haDataOlt(onu.last_down)}` : '')
    : onu.last_down ? `desde ${dataOlt(onu.last_down)}` : '')

  return (
    <main className="pagina">
      <Estado erro={erro} carregando={carregando} vazio={!onu} tentar={recarregar}>
        {onu && (
          <div className="pilha">
            <section className="cartao" aria-label="Situação">
              <div className="situacao-linha">
                <span className={onu.online ? 'selo selo-on' : 'selo selo-off'}><i aria-hidden="true" />
                  {onu.online ? 'Online' : textoOffline(onu.last_down_cause)}
                </span>
                <span className="sutil">{[desde, onu.online && onu.sinal_em ? `lido ${ha(onu.sinal_em)}` : ''].filter(Boolean).join(' · ')}</span>
              </div>

              {onu.online && (
                <div className="medidores">
                  <Medidor rotulo="Sinal na ONU" valor={onu.rx} classe={onu.classe_rx}
                    critico={limites.rx_onu_critico} atencao={limites.rx_onu_atencao} saturado={limites.rx_onu_saturado} />
                  <Medidor rotulo="Sinal na OLT" valor={onu.rx_olt} classe={onu.classe_rx_olt}
                    critico={limites.rx_olt_critico} atencao={limites.rx_olt_atencao} saturado={limites.rx_olt_saturado} />
                </div>
              )}
              {onu.online && (
                <div className="onu-meta">
                  {onu.rx_media_7d != null && (
                    <span className="etiqueta">Média 7 dias {dbm(onu.rx_media_7d)}
                      {onu.delta_7d != null && <b className={onu.delta_7d <= -2 ? 'ruim' : ''}>&nbsp;({onu.delta_7d > 0 ? '+' : ''}{onu.delta_7d.toFixed(1)} dB)</b>}
                    </span>
                  )}
                  {onu.atenuacao_db != null && <span className="etiqueta" title="TX do SFP − sinal na ONU">Atenuação {num(onu.atenuacao_db, 1)} dB</span>}
                  {onu.tx != null && <span className="etiqueta">TX da ONU {dbm(onu.tx)} dBm</span>}
                  {onu.temp != null && <span className="etiqueta">{num(onu.temp, 0, ' °C')}</span>}
                </div>
              )}

              {onu.alertas.length > 0 && (
                <div className="dica" role="note">
                  <Icone nome="diagnostico" tamanho={20} />
                  <span><strong>{onu.alertas[0]}</strong>{onu.alertas.length > 1 && <> · {onu.alertas.slice(1).join(' · ')}</>}</span>
                </div>
              )}

              <button className="botao-sec botao-largo com-icone" onClick={atualizar} disabled={atualizando}>
                <Icone nome="atualizar" tamanho={18} />{atualizando ? 'Lendo na OLT…' : 'Ler agora na OLT'}
              </button>
              {erroAtualizar && <p className="aviso-erro" role="alert">{erroAtualizar}</p>}
            </section>

            <section className="cartao cartao-lista" aria-label="Identificação">
              <dl className="linhas">
                <div><dt>Serial</dt><dd className="mono">{onu.sn ?? '—'}</dd>{onu.sn && <BotaoCopiar texto={onu.sn} rotulo="Copiar serial" />}</div>
                <div><dt>Posição</dt><dd>{id.toUpperCase()} · PON {porta} · ONU {onuId}</dd></div>
                {onu.distancia_m != null && <div><dt>Distância</dt><dd>{(onu.distancia_m / 1000).toFixed(2)} km da OLT</dd></div>}
                {onu.modelo_onu && <div><dt>Modelo</dt><dd>{onu.modelo_onu}{onu.versao_onu ? ` · ${onu.versao_onu}` : ''}</dd></div>}
                {(onu.line_profile || onu.service_profile) && (
                  <div><dt>Perfis</dt><dd>{[onu.line_profile, onu.service_profile].filter(Boolean).join(' · ')}</dd></div>
                )}
                <div><dt>Última queda</dt><dd>{dataOlt(onu.last_down)}{onu.last_down_cause ? ` (${textoOffline(onu.last_down_cause).replace(/^Offline,? ?/, '') || onu.last_down_cause})` : ''}</dd></div>
                {onu.last_dying_gasp && <div><dt>Falta de energia</dt><dd>{dataOlt(onu.last_dying_gasp)}</dd></div>}
                <div><dt>Na OLT</dt><dd>{[onu.control_flag, onu.config_state, onu.match_state].filter(Boolean).map(v => estadoOlt(v!)).join(', ') || '—'}</dd></div>
              </dl>
            </section>

            <section className="cartao" aria-label="Sinal no tempo">
              <div className="cartao-cabeca">
                <h2>Sinal no tempo</h2>
                <div className="segmentos" role="group" aria-label="Período">
                  {periodos.map(x => (
                    <button key={x.h} aria-pressed={horas === x.h} onClick={() => setHoras(x.h)}>{x.nome}</button>
                  ))}
                </div>
              </div>
              <Estado erro={sinais.erro} carregando={sinais.carregando} vazio={!sinais.dados}>
                {sinais.dados && (
                  <GraficoSinal
                    unidade="dBm"
                    faixas={[
                      { de: -99, ate: limites.rx_onu_critico, classe: 'f-critico' },
                      { de: limites.rx_onu_critico, ate: limites.rx_onu_atencao, classe: 'f-atencao' },
                      { de: limites.rx_onu_saturado, ate: 99, classe: 'f-saturado' },
                    ]}
                    series={[
                      { nome: 'Na ONU', classe: 's-desc', pontos: sinais.dados.onu.map(s => ({ t: Date.parse(s.coletado_em), v: s.rx })) },
                      { nome: 'Na OLT', classe: 's-sub', pontos: sinais.dados.olt.map(s => ({ t: Date.parse(s.coletado_em), v: s.rx_olt })) },
                    ]}
                  />
                )}
              </Estado>
              <p className="sutil nota">O fundo mostra as faixas de crítico e atenção do sinal na ONU.</p>
            </section>

            <section className="cartao" aria-label="Eventos desta ONU">
              <h2 className="cartao-titulo">Eventos desta ONU</h2>
              <AbaHistorico olt={{ id, portas_pon: [porta] }} porta={porta} onuId={onuId} />
            </section>
          </div>
        )}
      </Estado>
    </main>
  )
}

/** Valor do sinal com uma régua das faixas (crítico, atenção, bom) e a marca de onde ele está. */
function Medidor({ rotulo, valor, classe, critico, atencao, saturado }: {
  rotulo: string; valor: number | null; classe: ClasseRx; critico: number; atencao: number; saturado: number
}) {
  const min = critico - 6
  const max = saturado + 2
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))
  const regua = `linear-gradient(90deg, var(--z-critico) 0 ${pos(critico)}%, var(--z-atencao) ${pos(critico)}% ${pos(atencao)}%, `
    + `var(--z-bom) ${pos(atencao)}% ${pos(saturado)}%, var(--z-saturado) ${pos(saturado)}% 100%)`
  return (
    <div className={`medidor m-${classe}`}>
      <span className="medidor-rotulo">{rotulo}</span>
      <span className="medidor-valor">{dbm(valor)}<small> dBm</small></span>
      <span className="medidor-regua" style={{ background: regua }} aria-hidden="true">
        {valor != null && <i style={{ left: `${pos(valor)}%` }} />}
      </span>
      <span className="medidor-classe">{ROTULO_CLASSE[classe]}</span>
    </div>
  )
}
