import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAdmin } from '../admin'
import { api, type DetalheOlt } from '../api'
import { Estado, useDados } from '../componentes/comum'
import { NOME_COLETA, duracao, ha } from '../formatos'
import { AbaAlarmes } from './abas/AbaAlarmes'
import { AbaDiagnostico } from './abas/AbaDiagnostico'
import { AbaEquipamento } from './abas/AbaEquipamento'
import { AbaHistorico } from './abas/AbaHistorico'
import { AbaOnus } from './abas/AbaOnus'
import { useCabecalho } from '../componentes/cabecalho'
import { Icone } from '../componentes/Icone'

// No celular as abas viram a barra de baixo (ícone + nome curto).
const ABAS = [
  { id: 'diagnostico', nome: 'Diagnóstico', curto: 'Diagnóstico' },
  { id: 'alarmes', nome: 'Alarmes ativos', curto: 'Alarmes' },
  { id: 'historico', nome: 'Histórico', curto: 'Histórico' },
  { id: 'onus', nome: 'ONUs', curto: 'ONUs' },
  { id: 'equipamento', nome: 'Equipamento', curto: 'Equip.' },
] as const

export function Olt() {
  const { id = '' } = useParams()
  const [busca, setBusca] = useSearchParams()
  const aba = busca.get('aba') ?? 'diagnostico'
  const { dados: olt, erro, carregando, recarregar } = useDados(() => api.olt(id), [id], 20_000)
  const { admin } = useAdmin()
  const [coletarAberto, setColetarAberto] = useState(false)
  const online = olt?.portas.reduce((n, p) => n + p.onus_online, 0) ?? 0
  const total = olt?.portas.reduce((n, p) => n + p.onus_total, 0) ?? 0
  const emExecucao = olt?.faixas.map(f => f.em_execucao).find(Boolean)

  useCabecalho({
    titulo: olt?.nome ?? id,
    subtitulo: olt ? <>{online}/{total} online · {emExecucao
      ? <span className="coletando">{NOME_COLETA[emExecucao.tipo] ?? emExecucao.tipo}…</span>
      : `alarmes lidos ${ha(olt.coletas.alarmes?.ultimo_ok)}`}</> : undefined,
    voltarPara: '/', voltarRotulo: 'OLTs',
    acao: olt?.coleta_suportada ? (
      <button type="button" className="barra-acao" aria-expanded={coletarAberto} aria-label="Atualizar da OLT agora"
        title="Atualizar da OLT agora" onClick={() => setColetarAberto(a => !a)}>
        <Icone nome="atualizar" tamanho={20} />
      </button>
    ) : undefined,
  }, [olt, id, coletarAberto, online, total, emExecucao?.tipo])

  const trocar = (a: string) => {
    const n = new URLSearchParams(busca)
    n.set('aba', a)
    setBusca(n, { replace: true })
    // Trocando pela barra de baixo, começa a aba nova do topo.
    if (window.matchMedia('(max-width: 759px)').matches) window.scrollTo({ top: 0 })
  }

  return (
    <main className="pagina com-barra-abas">
      {olt && <Resumo olt={olt} admin={admin} />}
      <Estado erro={erro} carregando={carregando} vazio={!olt} tentar={recarregar}>
        {olt && !olt.coleta_suportada && (
          <p className="vazio">A coleta de {olt.fabricante_nome} ainda não está disponível. O cadastro está salvo e o acesso pode ser testado em Editar cadastro.</p>
        )}
        {olt && olt.coleta_suportada && (
          <>
            {coletarAberto && <ColetarAgora olt={olt} aoTerminar={recarregar} />}
            <nav className="abas" role="tablist" aria-label="Seções da OLT">
              {ABAS.map(a => (
                <button key={a.id} role="tab" aria-selected={aba === a.id} className="aba" onClick={() => trocar(a.id)}
                  aria-label={a.nome}>
                  <Icone nome={a.id} />
                  <span className="aba-nome">{a.nome}</span>
                  <span className="aba-curto" aria-hidden="true">{a.curto}</span>
                </button>
              ))}
            </nav>
            <section role="tabpanel" className="painel">
              {aba === 'diagnostico' && <AbaDiagnostico olt={olt} />}
              {aba === 'alarmes' && <AbaAlarmes olt={olt} />}
              {aba === 'historico' && <AbaHistorico olt={olt} />}
              {aba === 'onus' && <AbaOnus olt={olt} />}
              {aba === 'equipamento' && <AbaEquipamento olt={olt} />}
            </section>
          </>
        )}
      </Estado>
    </main>
  )
}

function Resumo({ olt, admin }: { olt: DetalheOlt; admin: boolean }) {
  const s = olt.status
  return (
    <section className="info-olt" aria-label="Equipamento">
      <dl>
        <div className="io-modelo">
          <dt>Modelo</dt>
          <dd>{olt.modelo || olt.fabricante_nome}</dd>
          {admin && <Link to={`/olt/${olt.id}/editar`} className="io-editar">Editar cadastro</Link>}
        </div>
        <div><dt>Ligada há</dt><dd>{s ? duracao(s.uptime_s) : '—'}</dd></div>
        <div className={s?.temp_placa != null && s.temp_placa >= 65 ? 'atento' : ''}>
          <dt>Temperatura</dt><dd>{s?.temp_placa != null ? `${s.temp_placa.toFixed(0)} °C` : '—'}</dd>
        </div>
        <div className={s?.cpu != null && s.cpu >= 80 ? 'atento' : ''}>
          <dt>CPU</dt><dd>{s?.cpu != null ? `${s.cpu.toFixed(0)}%` : '—'}</dd>
          {s?.cpu != null && <span className="io-barra" aria-hidden="true"><i style={{ width: `${Math.min(s.cpu, 100)}%` }} /></span>}
        </div>
      </dl>
    </section>
  )
}

const TIPOS = [
  { id: 'alarmes', nome: 'Alarmes', dica: 'alguns segundos' },
  { id: 'onus', nome: 'ONUs e sinal na ONU', dica: '~1 min' },
  { id: 'rx_olt', nome: 'Sinal na OLT', dica: 'entra na fila aos poucos' },
  { id: 'sistema', nome: 'Equipamento', dica: 'alguns segundos' },
]

function ColetarAgora({ olt, aoTerminar }: { olt: DetalheOlt; aoTerminar: () => void }) {
  const [tipo, setTipo] = useState('alarmes')
  const [porta, setPorta] = useState<number | ''>('')
  const [rodando, setRodando] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  const coletar = async () => {
    setRodando(true)
    setMsg(null)
    try {
      const r = await api.coletar(olt.id, tipo, porta === '' ? undefined : porta)
      setMsg({ ok: true, texto: typeof r.aviso === 'string' ? r.aviso : 'Coleta concluída.' })
      aoTerminar()
    } catch (e) {
      setMsg({ ok: false, texto: e instanceof Error ? e.message : String(e) })
    } finally {
      setRodando(false)
    }
  }

  return (
    <div className="coletar">
        <div className="coletar-form">
          <h2 className="titulo-grupo">Atualizar da OLT agora</h2>
          <fieldset>
            <legend>O que coletar</legend>
            {TIPOS.filter(t => t.id !== 'rx_olt' || olt.coleta_rx_olt).map(t => (
              <label key={t.id} className="opcao">
                <input type="radio" name="tipo" value={t.id} checked={tipo === t.id} onChange={() => setTipo(t.id)} />
                {t.nome} <span className="sutil">{t.dica}</span>
              </label>
            ))}
          </fieldset>
          {(tipo === 'onus' || tipo === 'rx_olt') && (
            <label className="campo">
              Porta PON
              <select value={porta} onChange={e => setPorta(e.target.value === '' ? '' : Number(e.target.value))}>
                <option value="">Todas</option>
                {olt.portas_pon.map(p => <option key={p} value={p}>PON {p}</option>)}
              </select>
            </label>
          )}
          <button className="botao" onClick={coletar} disabled={rodando}>
            {rodando ? 'Coletando…' : 'Coletar'}
          </button>
          {msg && <p className={msg.ok ? 'ok' : 'aviso-erro'} role="status">{msg.texto}</p>}
        </div>
    </div>
  )
}
