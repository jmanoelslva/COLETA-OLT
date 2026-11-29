import { Link } from 'react-router-dom'
import { useAdmin } from '../../admin'
import { api, type DetalheOlt } from '../../api'
import { Berco } from '../../componentes/Berco'
import { GraficoSinal } from '../../componentes/GraficoSinal'
import { useDados } from '../../componentes/comum'
import { dbm, duracao, ha, num, quando } from '../../formatos'

type Porta = DetalheOlt['portas'][number]
type Tom = '' | 'atencao' | 'critico'

export function AbaEquipamento({ olt }: { olt: DetalheOlt }) {
  const s = olt.status
  const hist = useDados(() => api.statusHistorico(olt.id, 24), [olt.id], 300_000)
  const { admin } = useAdmin()
  if (!s) return <p className="vazio">A primeira leitura do equipamento ainda não terminou.</p>

  const relogioOk = s.desvio_relogio_s == null || Math.abs(s.desvio_relogio_s) < 300
  return (
    <>
      <div className="secao-titulo">
        <h2>{olt.modelo || olt.fabricante_nome}</h2>
        <small>lido {ha(s.coletado_em)}</small>
        {admin && <Link to={`/olt/${olt.id}/editar`}>Editar cadastro</Link>}
      </div>
      <dl className="medidas">
        <div className={s.cpu != null && s.cpu >= 80 ? 'atento' : ''}>
          <dt>CPU</dt><dd>{num(s.cpu, 0, '%')}</dd>
          <span className="uso" aria-hidden="true"><i style={{ width: `${Math.min(s.cpu ?? 0, 100)}%` }} /></span>
          <small>carga {num(s.load1, 1)}</small>
        </div>
        <div className={s.mem_uso != null && s.mem_uso >= 85 ? 'atento' : ''}>
          <dt>Memória</dt><dd>{num(s.mem_uso, 0, '%')}</dd>
          <span className="uso" aria-hidden="true"><i style={{ width: `${Math.min(s.mem_uso ?? 0, 100)}%` }} /></span>
          <small>livre {num(s.mem_livre_mb, 0)} de {num(s.mem_total_mb, 0)} MB</small>
        </div>
        <div className={s.temp_placa != null && s.temp_placa >= 65 ? 'atento' : ''}><dt>Temperatura</dt><dd>{num(s.temp_placa, 1, ' °C')}</dd><small>da placa</small></div>
        <div><dt>Ligada há</dt><dd>{duracao(s.uptime_s)}</dd><small>desde {quando(s.boot_em)}</small></div>
        <div className={relogioOk ? '' : 'ruim'}>
          <dt>Relógio da OLT</dt>
          <dd>{relogioOk ? 'Certo' : `${Math.round((s.desvio_relogio_s ?? 0) / 60)} min de diferença`}</dd>
        </div>
      </dl>

      <Modulos ventoinhas={s.ventoinhas ?? []} fontes={s.fontes ?? []} />

      <PortasPon olt={olt} />

      <div className="secao-titulo"><h2>Últimas 24 h</h2></div>
      {hist.dados && (
        <div className="cartao">
        <GraficoSinal
          unidade=""
          min={0}
          max={100}
          series={[
            { nome: 'CPU %', classe: 's-cpu', pontos: hist.dados.map(h => ({ t: Date.parse(h.coletado_em), v: h.cpu })) },
            { nome: 'Memória %', classe: 's-mem', pontos: hist.dados.map(h => ({ t: Date.parse(h.coletado_em), v: h.mem_uso })) },
            { nome: 'Temperatura °C', classe: 's-temp', pontos: hist.dados.map(h => ({ t: Date.parse(h.coletado_em), v: h.temp_placa })) },
          ]}
        />
        </div>
      )}

      <div className="cartao">
        <h2>Firmware</h2>
        <p className="mono" style={{ margin: 0 }}>{s.versao?.firmware ?? '—'}</p>
        <p className="nota">Hardware {s.versao?.hardware ?? '—'}, web {s.versao?.web ?? '—'}, iniciando por {s.firmware?.boot ?? '—'}</p>
      </div>
    </>
  )
}

// Faixas usuais de SFP GPON/EPON: TX baixo, temperatura alta, tensão fora de 3,3 V ±5%.
const tomTx = (v: number | null | undefined): Tom => (v != null && v < 2 ? 'atencao' : '')
const tomTemp = (v: number | null | undefined): Tom => (v == null ? '' : v >= 80 ? 'critico' : v >= 70 ? 'atencao' : '')
const tomTensao = (v: number | null | undefined): Tom => (v != null && (v < 3.13 || v > 3.47) ? 'atencao' : '')

function estadoPorta(p: Porta): { classe: string; texto: string } {
  if (p.sfp?.admin === 'disabled') return { classe: 'desligada', texto: 'Desabilitada' }
  if (p.sfp?.link === 'up') return { classe: 'up', texto: 'Link ativo' }
  if (p.sfp?.link === 'down') return { classe: 'down', texto: 'Sem link' }
  if (p.onus_total === 0) return { classe: 'desligada', texto: 'Sem ONUs' }
  return { classe: p.onus_online > 0 ? 'up' : 'desligada', texto: p.onus_online > 0 ? 'Em uso' : 'Sem leitura' }
}

/** Portas PON como o painel da OLT: LED de link, ocupação e as leituras do SFP. */
function PortasPon({ olt }: { olt: DetalheOlt }) {
  // DmOS não informa fabricante/modelo do SFP: a coluna só aparece se alguma porta tiver.
  const temModulo = olt.portas.some(p => p.sfp?.vendor || p.sfp?.produto)
  const estados = olt.portas.map(estadoPorta)
  const semLink = estados.filter(e => e.classe === 'down').length
  const alertas = olt.portas.filter(p => tomTx(p.sfp?.tx) || tomTemp(p.sfp?.temp) || tomTensao(p.sfp?.tensao)).length
  return (
    <section className="secao" aria-label="Portas PON">
      <div className="secao-titulo">
        <h2>Portas PON</h2>
        <span className="chips">
          <span className="selo">{olt.portas.length} portas</span>
          {semLink > 0 && <span className="selo selo-sinal">{semLink} sem link</span>}
          {alertas > 0 && <span className="selo selo-atencao">{alertas} com SFP fora da faixa</span>}
        </span>
      </div>
      <div className={`painel-pon${temModulo ? ' com-modulo' : ''}`}>
        <div className="pp-cabeca" aria-hidden="true">
          <span>Porta</span><span>ONUs online</span><span>TX</span><span>Temperatura</span><span>Tensão</span><span>Corrente</span>
          {temModulo && <span>Módulo</span>}
        </div>
        <ul>
          {olt.portas.map((p, n) => {
            const e = estados[n]
            const pct = p.onus_total ? (p.onus_online / p.onus_total) * 100 : 0
            const modulo = [p.sfp?.vendor, p.sfp?.produto].filter(Boolean).join(' ')
            return (
              <li key={p.porta} className={`pp-linha pp-${e.classe}`}>
                <Berco estado={e.classe === 'up' ? 'ok' : e.classe === 'down' ? 'critico' : 'apagado'} titulo={e.texto}>{p.porta}</Berco>
                <span className="pp-uso">
                  <span className="pp-estado">{e.texto}</span>
                  <span className="pp-onus"><b>{p.onus_online}</b>/{p.onus_total}</span>
                  <span className="uso" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                </span>
                <Leitura rotulo="TX" valor={p.sfp?.tx != null ? dbm(p.sfp.tx) : '—'} unidade="dBm" tom={tomTx(p.sfp?.tx)} />
                <Leitura rotulo="Temperatura" valor={num(p.sfp?.temp, 1)} unidade="°C" tom={tomTemp(p.sfp?.temp)} />
                <Leitura rotulo="Tensão" valor={num(p.sfp?.tensao, 2)} unidade="V" tom={tomTensao(p.sfp?.tensao)} />
                <Leitura rotulo="Corrente" valor={num(p.sfp?.bias, 1)} unidade="mA" tom="" />
                {temModulo && <span className="pp-modulo">{modulo || '—'}</span>}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function Leitura({ rotulo, valor, unidade, tom }: { rotulo: string; valor: string; unidade: string; tom: Tom }) {
  return (
    <span className={`pp-leitura${tom ? ` t-${tom}` : ''}`}>
      <small>{rotulo}</small>
      <b>{valor}{valor !== '—' && <em>{unidade}</em>}</b>
    </span>
  )
}

const rpm = new Intl.NumberFormat('pt-BR')

/** Ventoinhas e fontes como módulos do chassi: número no berço, LED com o estado, leitura ao lado. */
function Modulos({ ventoinhas, fontes }: {
  ventoinhas: { id: number | string; status: string; rpm?: number | null }[]
  fontes: { slot: number | string; status: string }[]
}) {
  if (!ventoinhas.length && !fontes.length) return null
  const itens = [
    ...ventoinhas.map(f => {
      const ok = f.status.toLowerCase() === 'normal'
      return { chave: `v${f.id}`, n: f.id, nome: `Ventoinha ${f.id}`, led: ok ? 'ok' as const : 'critico' as const,
        leitura: f.rpm ? `${rpm.format(f.rpm)} RPM` : ok ? 'Normal' : f.status, ruim: !ok }
    }),
    ...fontes.map(f => {
      const ok = f.status === 'working'
      const vazia = f.status === 'ausente'
      return { chave: `f${f.slot}`, n: f.slot, nome: `Fonte ${f.slot}`, led: ok ? 'ok' as const : vazia ? 'apagado' as const : 'atencao' as const,
        leitura: ok ? 'Funcionando' : vazia ? 'Slot vazio' : 'Parada ou slot vazio', ruim: !ok && !vazia }
    }),
  ]
  const ruins = itens.filter(x => x.ruim).length
  return (
    <section className="secao" aria-label="Ventoinhas e fontes">
      <div className="secao-titulo">
        <h2>Ventoinhas e fontes</h2>
        {ruins ? <span className="selo selo-atencao">{ruins} {ruins === 1 ? 'precisa' : 'precisam'} de atenção</span>
          : <span className="selo selo-bom">tudo funcionando</span>}
      </div>
      <ul className="modulos">
        {itens.map(x => (
          <li key={x.chave} className={`modulo${x.ruim ? ' modulo-ruim' : ''}`}>
            <Berco pequeno estado={x.led} titulo={`${x.nome}: ${x.leitura}`}>{x.n}</Berco>
            <span><strong>{x.nome}</strong><small>{x.leitura}</small></span>
          </li>
        ))}
      </ul>
    </section>
  )
}
