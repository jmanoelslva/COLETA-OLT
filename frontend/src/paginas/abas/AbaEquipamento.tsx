import { Link } from 'react-router-dom'
import { useAdmin } from '../../admin'
import { api, type DetalheOlt } from '../../api'
import { GraficoSinal } from '../../componentes/GraficoSinal'
import { useDados } from '../../componentes/comum'
import { dbm, duracao, ha, num, quando } from '../../formatos'

export function AbaEquipamento({ olt }: { olt: DetalheOlt }) {
  const s = olt.status
  const hist = useDados(() => api.statusHistorico(olt.id, 24), [olt.id], 300_000)
  const { admin } = useAdmin()
  if (!s) return <p className="vazio">A primeira leitura do equipamento ainda não terminou.</p>

  // DmOS não informa fabricante/modelo do SFP: a coluna só aparece se alguma porta tiver.
  const temModulo = olt.portas.some(p => p.sfp?.vendor || p.sfp?.produto)
  const temLink = olt.portas.some(p => p.sfp?.link)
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

      <div className="secao-titulo"><h2>Ventoinhas e fontes</h2></div>
      <ul className="itens">
        {s.ventoinhas?.map(f => (
          <li key={`f${f.id}`} className={`selo ${f.status.toLowerCase() === 'normal' ? 'selo-bom' : 'selo-sinal'}`}>
            Ventoinha {f.id}: {f.status === 'Normal' ? 'normal' : f.status}{f.rpm ? `, ${f.rpm} RPM` : ''}
          </li>
        ))}
        {s.fontes?.map(f => (
          <li key={`p${f.slot}`} className={`selo ${f.status === 'working' ? 'selo-bom' : f.status === 'ausente' ? '' : 'selo-atencao'}`}>
            Fonte {f.slot}: {f.status === 'working' ? 'funcionando'
              : f.status === 'ausente' ? 'slot vazio' : 'sem funcionar (ou slot vazio)'}
          </li>
        ))}
      </ul>

      <div className="secao-titulo"><h2>Portas PON</h2></div>
      <div className="tabela-envolve">
      <table className="tabela">
        <thead>
          <tr>
            <th>PON</th>
            {temLink && <th>Estado</th>}
            <th className="num">ONUs online</th>
            <th className="num">TX do SFP</th>
            <th className="num">Temperatura</th>
            <th className="num">Tensão</th>
            <th className="num">Corrente</th>
            {temModulo && <th>Módulo</th>}
          </tr>
        </thead>
        <tbody>
          {olt.portas.map(p => (
            <tr key={p.porta}>
              <td data-rotulo="PON">{p.porta}</td>
              {temLink && (
                <td data-rotulo="Estado" className={p.sfp?.admin === 'disabled' ? 'sutil' : p.sfp?.link === 'up' ? 'ok' : 'ruim'}>
                  {p.sfp?.admin === 'disabled' ? 'Desabilitada' : p.sfp?.link === 'up' ? 'Link ativo' : p.sfp?.link === 'down' ? 'Sem link' : p.onus_total === 0 ? 'Sem ONUs' : '—'}
                </td>
              )}
              <td data-rotulo="ONUs online" className="num">{p.onus_online}/{p.onus_total}</td>
              <td data-rotulo="TX do SFP" className="num">{p.sfp?.tx != null ? `${dbm(p.sfp.tx)} dBm` : '—'}</td>
              <td data-rotulo="Temperatura" className="num">{num(p.sfp?.temp, 1, ' °C')}</td>
              <td data-rotulo="Tensão" className="num">{num(p.sfp?.tensao, 2, ' V')}</td>
              <td data-rotulo="Corrente" className="num">{num(p.sfp?.bias, 1, ' mA')}</td>
              {temModulo && (
                <td data-rotulo="Módulo" className="sutil">
                  {[p.sfp?.vendor, p.sfp?.produto].filter(Boolean).join(' ') || '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      </div>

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
