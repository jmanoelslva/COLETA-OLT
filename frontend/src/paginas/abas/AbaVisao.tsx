import { Link, useNavigate } from 'react-router-dom'
import { api, type DetalheOlt, type Incidente, type Onu } from '../../api'
import { Estado, useDados } from '../../componentes/comum'
import { Berco, type EstadoLed } from '../../componentes/Berco'
import { Icone } from '../../componentes/Icone'
import { motivoOffline } from '../../formatos'
import { ListaOcorrencias, ListaOnusProblema } from '../Rede'
import { AbaAlarmes } from './AbaAlarmes'

// Problema de uma ONU só: lista compacta à parte.
const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])
const ehDeUmaOnu = (i: Incidente) => POR_ONU.has(i.categoria) && i.onus?.length === 1 && i.porta != null
const PESO: Record<string, number> = { critico: 0, maior: 1, menor: 2, info: 3 }

interface Pon { porta: number; total: number; online: number; energia: number; sinal: number; outro: number }

function porPon(olt: DetalheOlt, onus: Onu[]): Pon[] {
  const m = new Map<number, Pon>(olt.portas.map(p => [p.porta, { porta: p.porta, total: 0, online: 0, energia: 0, sinal: 0, outro: 0 }]))
  for (const o of onus) {
    const p = m.get(o.porta) ?? { porta: o.porta, total: 0, online: 0, energia: 0, sinal: 0, outro: 0 }
    m.set(o.porta, p)
    p.total++
    if (o.online) { p.online++; continue }
    const mo = motivoOffline(o.last_down_cause)
    if (mo === 'energia') p.energia++
    else if (mo === 'sinal') p.sinal++
    else p.outro++
  }
  return [...m.values()].sort((a, b) => a.porta - b.porta)
}

export function AbaVisao({ olt }: { olt: DetalheOlt }) {
  const onus = useDados(() => api.onus(olt.id), [olt.id], 60_000)
  const diag = useDados(() => api.diagnostico(olt.id), [olt.id], 60_000)
  const pons = onus.dados ? porPon(olt, onus.dados) : null
  const soma = (k: keyof Pon) => pons?.reduce((s, p) => s + p[k], 0) ?? 0
  const total = soma('total'), online = soma('online'), energia = soma('energia'), sinal = soma('sinal'), outro = soma('outro')
  const gerais = (diag.dados ?? []).filter(i => !ehDeUmaOnu(i)).sort((a, b) => PESO[a.severidade] - PESO[b.severidade])
  const deOnus = (diag.dados ?? []).filter(ehDeUmaOnu)
  const sinalRuim = onus.dados?.filter(o => o.online && (o.classe_rx === 'critico' || o.classe_rx === 'atencao')).length ?? 0

  return (
    <Estado erro={onus.erro} carregando={onus.carregando} vazio={!onus.dados} tentar={onus.recarregar}>
      <dl className="kpis">
        <div className="kpi bom"><dt>Online</dt><dd>{total ? ((online / total) * 100).toFixed(1).replace('.', ',') : 0}%</dd><span>{online} de {total} ONUs</span></div>
        <div className={`kpi ${total - online ? 'atento' : ''}`}>
          <dt>Fora do ar</dt><dd>{total - online}</dd>
          <span className="chips">
            {energia > 0 && <span className="selo selo-energia">{energia} energia</span>}
            {sinal > 0 && <span className="selo selo-sinal">{sinal} sem sinal</span>}
            {outro > 0 && <span className="selo selo-outro">{outro} outros</span>}
            {total === online && 'nenhuma ONU'}
          </span>
        </div>
        <div className={`kpi ${sinal ? 'ruim' : ''}`}><dt>Sem sinal (LOS)</dt><dd>{sinal}</dd><span>fibra ou conector</span></div>
        <div className={`kpi ${sinalRuim ? 'atento' : ''}`}><dt>Sinal fora da faixa</dt><dd>{sinalRuim}</dd><span>online, mas atenção ou crítico</span></div>
      </dl>

      <div className="colunas">
        <div className="coluna">
          <section className="secao" aria-label="Ocorrências">
            <div className="secao-titulo"><h2>Ocorrências</h2>{gerais.length > 0 && <small>{gerais.length}</small>}</div>
            {diag.carregando && !diag.dados ? <p className="carregando">Analisando…</p>
              : gerais.length === 0 ? <p className="tudo-certo"><Icone nome="vazio" tamanho={18} />Nada fora do normal nas PONs e no equipamento.</p>
              : <ListaOcorrencias itens={gerais.map(i => ({ oltId: olt.id, i }))} />}
          </section>

          {deOnus.length > 0 && (
            <section className="secao" aria-label="ONUs com problema">
              <div className="secao-titulo">
                <h2>ONUs com problema</h2><small>{deOnus.length}</small>
                <Link to={`/olt/${olt.id}?aba=onus&porta=todas&mostrar=problemas`}>Abrir na lista</Link>
              </div>
              <ListaOnusProblema itens={deOnus.map(i => ({ oltId: olt.id, i }))} limite={8} />
              {deOnus.length > 8 && <p className="nota">Mais {deOnus.length - 8} em Abrir na lista.</p>}
            </section>
          )}

          <section className="secao" aria-label="Alarmes ativos">
            <div className="secao-titulo"><h2>Alarmes ativos</h2></div>
            <AbaAlarmes olt={olt} limite={8} />
          </section>
        </div>

        <section className="secao" aria-label="Portas PON">
          <div className="secao-titulo"><h2>Portas PON</h2><small>toque para ver as ONUs</small></div>
          {pons && <CartoesPon oltId={olt.id} pons={pons} />}
        </section>
      </div>
    </Estado>
  )
}

function CartoesPon({ oltId, pons }: { oltId: string; pons: Pon[] }) {
  const ir = useNavigate()
  return (
    <div className="pons">
      {pons.map(p => {
        const fora = p.total - p.online
        const led: EstadoLed = p.total === 0 ? 'apagado' : p.online === 0 || p.sinal >= 3 ? 'critico'
          : fora > 0 && p.energia === fora ? 'energia' : fora > 0 ? 'atencao' : 'ok'
        const w = (n: number) => ({ width: `${p.total ? (n / p.total) * 100 : 0}%` })
        return (
          <button key={p.porta} type="button" className="pon" onClick={() => { ir(`/olt/${oltId}?aba=onus&porta=${p.porta}`, { replace: true }); window.scrollTo({ top: 0 }) }}>
            <Berco estado={led} titulo={`PON ${p.porta}`}>{p.porta}</Berco>
            <span className="pon-info">
              <span className="pon-topo"><strong>{p.online}</strong>/{p.total} online</span>
              <span className="pon-barra" aria-hidden="true">
                <i style={w(p.online)} /><i className="b-energia" style={w(p.energia)} />
                <i className="b-sinal" style={w(p.sinal)} /><i className="b-outro" style={w(p.outro)} />
              </span>
              <span className="pon-nota">
                {p.total === 0 ? 'sem ONUs' : !fora ? 'todas online'
                  : [p.energia && `${p.energia} energia`, p.sinal && `${p.sinal} sem sinal`, p.outro && `${p.outro} outros`].filter(Boolean).join(', ')}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
