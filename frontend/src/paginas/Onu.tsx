import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import { GraficoSinal } from '../componentes/GraficoSinal'
import { Berco } from '../componentes/Berco'
import { BotaoCopiar, Estado, Regua, useDados } from '../componentes/comum'
import { ROTULO_CLASSE, ROTULO_MOTIVO, dataOlt, dbm, duracao, duracaoCompleta, estadoOlt, ha, haDataOlt, motivoOffline, num, textoOffline, type MotivoOffline } from '../formatos'
import { useParametros } from '../parametros'
import { AbaHistorico } from './abas/AbaHistorico'
import { useCabecalho } from '../componentes/cabecalho'
import { Icone } from '../componentes/Icone'
import type { ClasseRx, PortaEth } from '../api'
import { useRede } from './Rede'

// Ação sugerida por motivo da queda (padrão "Causa: X. Verificar Y.").
const ACAO_OFFLINE: Record<MotivoOffline, string> = {
  energia: 'Causa: ONU sem energia (dying gasp). Verificar com o cliente a tomada e a fonte antes de enviar técnico.',
  sinal: 'Causa: sem sinal óptico (LOS). Verificar drop, conectores e a porta da CTO.',
  ranging: 'Causa: falha de ranging. Verificar distância e atenuação do enlace; reiniciar a ONU.',
  gerencia: 'Causa: falha de gerência (OMCI). Verificar o cadastro da ONU e reiniciá-la.',
  outro: 'Causa informada pela OLT fora do padrão. Verificar a ONU no local.',
  sem_registro: 'Causa: não subiu desde que a OLT ligou. Verificar se a ONU está instalada e ligada.',
}

const PERIODOS = [{ h: 24, nome: '24 h' }, { h: 72, nome: '3 dias' }, { h: 24 * 7, nome: '7 dias' }, { h: 24 * 30, nome: '30 dias' }, { h: 24 * 90, nome: '90 dias' }]

export function Onu() {
  const { id = '', porta: p = '', onu: n = '' } = useParams()
  const porta = Number(p)
  const onuId = Number(n)
  const { limites, valores } = useParametros()
  const { olts } = useRede()
  // Portas LAN: C-DATA, Datacom, ZTE e VSOL.
  const comEth = ['cdata', 'datacom', 'zte', 'vsol'].includes(olts?.find(o => o.id === id)?.fabricante ?? '')
  const periodos = PERIODOS.filter(x => x.h <= 24 * (valores?.retencao_dias ?? 90))
  const [horas, setHoras] = useState(72)
  const [atualizando, setAtualizando] = useState(false)
  const [erroAtualizar, setErroAtualizar] = useState<string | null>(null)
  const { dados: onu, erro, carregando, recarregar, setDados } = useDados(() => api.onu(id, porta, onuId), [id, porta, onuId])
  // Portas LAN lidas sozinhas ao abrir a ONU (um comando na OLT).
  const [lendoPortas, setLendoPortas] = useState(false)
  const online = onu?.online
  useEffect(() => {
    if (!comEth || !online) return
    let vivo = true
    setLendoPortas(true)
    api.portasOnu(id, porta, onuId)
      .then(r => vivo && setDados(d => (d ? { ...d, portas_eth: r.portas_eth, portas_eth_em: r.portas_eth_em } : d)))
      .catch(() => { /* fica a última leitura */ })
      .finally(() => vivo && setLendoPortas(false))
    return () => { vivo = false }
  }, [comEth, online, id, porta, onuId, setDados])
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

  const motivo = motivoOffline(onu?.last_down_cause)
  const situacao = !onu ? '' : !onu.online ? (motivo === 'energia' || motivo === 'sinal' ? motivo : 'atencao')
    : onu.classe_rx === 'critico' ? 'critico' : onu.classe_rx === 'atencao' || onu.alertas.length ? 'atencao' : ''

  return (
    <main className="pagina">
      <Estado erro={erro} carregando={carregando} vazio={!onu} tentar={recarregar}>
        {onu && (
          <div className="colunas">
            <div className="coluna">
            <section className={`cartao situacao s-${situacao}`} aria-label="Situação">
              <div className="situacao-cabeca">
              <Berco estado={situacao === 'critico' || situacao === 'sinal' ? 'critico' : situacao === 'energia' ? 'energia' : situacao === 'atencao' ? 'atencao' : 'ok'}
                titulo={onu.online ? 'Online' : 'Offline'}>{porta}/{onuId}</Berco>
              <div>
              <h2>{onu.online
                ? (onu.classe_rx === 'sem_leitura' ? 'Online' : `Online, sinal ${ROTULO_CLASSE[onu.classe_rx].toLowerCase()}`)
                : `Offline: ${motivo === 'outro' ? onu.last_down_cause : ROTULO_MOTIVO[motivo]}`}</h2>
              <p className="situacao-sub">{[desde, onu.online && onu.sinal_em ? `lido ${ha(onu.sinal_em)}` : ''].filter(Boolean).join(', ')}</p>
              </div>
              </div>

              {!onu.online && (
                <div className={`dica d-${motivo}`} role="note">
                  <Icone nome="diagnostico" tamanho={20} /><span>{ACAO_OFFLINE[motivo]}</span>
                </div>
              )}
              {onu.online && onu.alertas.length > 0 && (
                <div className="dica" role="note">
                  <Icone nome="diagnostico" tamanho={20} />
                  <span><strong>{onu.alertas[0]}</strong>{onu.alertas.length > 1 && <> · {onu.alertas.slice(1).join(' · ')}</>}</span>
                </div>
              )}

              {onu.online && (
                <div className="medidores">
                  <Medidor rotulo="Sinal na ONU" valor={onu.rx} classe={onu.classe_rx}
                    critico={limites.rx_onu_critico} atencao={limites.rx_onu_atencao} saturado={limites.rx_onu_saturado} />
                  <Medidor rotulo="Sinal na OLT" valor={onu.rx_olt} classe={onu.classe_rx_olt}
                    critico={limites.rx_olt_critico} atencao={limites.rx_olt_atencao} saturado={limites.rx_olt_saturado} />
                </div>
              )}
              {onu.online && (
                <dl className="onu-meta">
                  {onu.rx_media_7d != null && (
                    <div>
                      <dt>Média 7 dias</dt>
                      <dd>
                        {dbm(onu.rx_media_7d)} <small>dBm</small>
                        {onu.delta_7d != null && (
                          <small className={onu.delta_7d <= -2 ? 'ruim' : ''}>
                            {Math.abs(onu.delta_7d) < 0.05 ? 'estável' : `${onu.delta_7d > 0 ? '+' : ''}${num(onu.delta_7d, 1)} dB`}
                          </small>
                        )}
                      </dd>
                    </div>
                  )}
                  {onu.atenuacao_db != null && (
                    <div title="TX do SFP − sinal na ONU">
                      <dt>Atenuação</dt>
                      <dd>{num(onu.atenuacao_db, 1)} <small>dB</small></dd>
                    </div>
                  )}
                  {onu.tx != null && (
                    <div>
                      <dt>TX da ONU</dt>
                      <dd>{dbm(onu.tx)} <small>dBm</small></dd>
                    </div>
                  )}
                  {onu.temp != null && (
                    <div>
                      <dt>Temperatura</dt>
                      <dd>{num(onu.temp, 0)} <small>°C</small></dd>
                    </div>
                  )}
                </dl>
              )}

              <button className="botao-sec botao-largo" onClick={atualizar} disabled={atualizando}>
                <Icone nome="atualizar" tamanho={18} />{atualizando ? 'Lendo na OLT…' : 'Ler agora na OLT'}
              </button>
              {erroAtualizar && <p className="aviso-erro" role="alert">{erroAtualizar}</p>}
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
            </section>

            </div>
            <div className="coluna">
            <section className="cartao cartao-lista" aria-label="Identificação">
              <h2>Identificação</h2>
              <dl className="linhas">
                <div><dt>Serial</dt><dd className="mono">{onu.sn ?? '—'}</dd>{onu.sn && <BotaoCopiar texto={onu.sn} rotulo="Copiar serial" />}</div>
                <div><dt>Posição</dt><dd>{id.toUpperCase()} · PON {porta} · ONU {onuId}</dd></div>
                {onu.distancia_m != null && <div><dt>Distância</dt><dd>{(onu.distancia_m / 1000).toFixed(2).replace('.', ',')} km da OLT</dd></div>}
                {onu.modelo_onu && <div><dt>Modelo</dt><dd>{onu.modelo_onu}{onu.versao_onu ? ` · ${onu.versao_onu}` : ''}</dd></div>}
                {(onu.line_profile || onu.service_profile) && (
                  <div><dt>Perfis</dt><dd>{[onu.line_profile, onu.service_profile].filter(Boolean).join(' · ')}</dd></div>
                )}
                <div><dt>Motivo da última queda</dt><dd>{onu.last_down_cause ? (textoOffline(onu.last_down_cause).replace(/^Offline,? ?/, '') || onu.last_down_cause) : '—'}</dd></div>
                <div><dt>Última queda</dt><dd>{dataOlt(onu.last_down)}</dd></div>
                <div><dt>Última subida</dt><dd>{dataOlt(onu.last_up)}</dd></div>
                <div><dt>Última falta de energia</dt><dd>{dataOlt(onu.last_dying_gasp)}</dd></div>
                <div><dt>Tempo online</dt><dd>{onu.online && onu.online_seg != null ? duracaoCompleta(onu.online_seg) : '—'}</dd></div>
                <div><dt>Na OLT</dt><dd>{[onu.control_flag, onu.config_state, onu.match_state].filter(Boolean).map(v => estadoOlt(v!)).join(', ') || '—'}</dd></div>
              </dl>
            </section>

            {comEth && <PortasLan portas={onu.portas_eth ?? null} em={onu.portas_eth_em ?? null} online={onu.online} lendo={lendoPortas || atualizando} />}

            {onu.historico_olt && onu.historico_olt.length > 0 && (
              <section className="cartao cartao-lista" aria-label="Últimas entradas e saídas na OLT">
                <h2>Últimas entradas e saídas na OLT</h2>
                <dl className="linhas">
                  {onu.historico_olt.map((h, i) => (
                    <div key={i}>
                      <dt>{h.saiu ? `Caiu ${dataOlt(h.saiu)}` : 'Online'}</dt>
                      <dd>
                        {h.saiu ? (h.causa ? (textoOffline(h.causa).replace(/^Offline,? ?/, '') || h.causa) : 'sem motivo') : ''}
                        {h.entrou && <small> · subiu {dataOlt(h.entrou)}</small>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <section className="cartao" aria-label="Eventos desta ONU">
              <h2>Eventos desta ONU</h2>
              <AbaHistorico olt={{ id, portas_pon: [porta] }} porta={porta} onuId={onuId} />
            </section>
            </div>
          </div>
        )}
      </Estado>
    </main>
  )
}

/** Valor do sinal com a régua das faixas. */
function Medidor({ rotulo, valor, classe, critico, atencao, saturado }: {
  rotulo: string; valor: number | null; classe: ClasseRx; critico: number; atencao: number; saturado: number
}) {
  return (
    <div className={`medidor m-${classe}`}>
      <span className="medidor-rotulo">{rotulo}</span>
      <span className="medidor-valor">{dbm(valor)}<small> dBm</small></span>
      <Regua valor={valor} critico={critico} atencao={atencao} saturado={saturado} />
      <span className="medidor-classe">{ROTULO_CLASSE[classe]}</span>
    </div>
  )
}

const NOME_TIPO: Record<string, string> = { GE: 'Gigabit', FE: '100 Mbps' }

/** Portas LAN da ONU (lidas no "Ler agora na OLT"). */
function PortasLan({ portas, em, online, lendo }: { portas: PortaEth[] | null; em: string | null; online: boolean; lendo: boolean }) {
  // Linha só com "-": porta que a ONU não tem ou não informa.
  const lidas = portas?.filter(pe => pe.link || pe.tipo)
  return (
    <section className="cartao cartao-lista" aria-label="Portas LAN">
      <h2>Portas LAN</h2>
      {!portas ? (
        <p className="nota">{lendo ? 'Lendo as portas na OLT…' : online ? 'A OLT não respondeu as portas. Toque em "Ler agora na OLT".' : 'A OLT só informa as portas com a ONU online.'}</p>
      ) : (
        <>
          {!lidas?.length && <p className="nota">A ONU não informou o estado das portas.</p>}
          <dl className="linhas">
            {lidas?.map(pe => {
              const up = pe.link === 'up'
              // GE que negociou abaixo de 1000: cabo ou equipamento do cliente limitando.
              const lenta = up && pe.tipo === 'GE' && pe.velocidade_mbps != null && pe.velocidade_mbps < 1000
              const meia = up && pe.duplex === 'half'
              return (
                <div key={pe.porta}>
                  <dt><span className={`ponto ${up ? (lenta || meia ? 'ponto-atencao' : 'ponto-ok') : 'ponto-cinza'}`} aria-hidden="true" /> LAN {pe.porta}</dt>
                  <dd>
                    {up ? `Conectada a ${pe.velocidade_mbps ?? '?'} Mbps${pe.duplex ? ` (${pe.duplex === 'full' ? 'full' : 'half'})` : ''}`
                      : pe.link === 'disabled' ? 'Desativada na OLT' : 'Sem cabo conectado'}
                    {pe.tipo && <small className="sutil"> · porta {NOME_TIPO[pe.tipo] ?? pe.tipo}</small>}
                    {(lenta || meia) && <small className="ruim"> · verificar cabo e equipamento do cliente</small>}
                  </dd>
                </div>
              )
            })}
          </dl>
          <p className="nota">{lendo ? 'Atualizando na OLT…' : `Lido ${ha(em)}${online ? '' : ', antes da ONU cair'}.`}</p>
        </>
      )}
    </section>
  )
}
