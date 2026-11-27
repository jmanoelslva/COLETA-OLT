import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type DetalheOlt, type Incidente } from '../../api'
import { Estado, Seta, Sev, useDados } from '../../componentes/comum'
import { Icone } from '../../componentes/Icone'

// Problema de uma ONU só: vira linha compacta (são muitos e o técnico abre um por um).
const POR_ONU = new Set(['onu_critica', 'onu_oscilando', 'sn_duplicado'])
const ehDeUmaOnu = (i: Incidente) => POR_ONU.has(i.categoria) && i.onus?.length === 1 && i.porta != null
type Mostrar = 'tudo' | 'gerais' | 'onus'

export function AbaDiagnostico({ olt }: { olt: DetalheOlt }) {
  const { dados, erro, carregando, recarregar } = useDados(() => api.diagnostico(olt.id), [olt.id], 60_000)
  const [mostrar, setMostrar] = useState<Mostrar>('tudo')
  const gerais = (dados ?? []).filter(i => !ehDeUmaOnu(i))
  const deOnus = (dados ?? []).filter(ehDeUmaOnu)
  return (
    <Estado erro={erro} carregando={carregando} vazio={!dados} tentar={recarregar}>
      {dados?.length === 0 && <p className="vazio boa">Nada fora do normal na última coleta.</p>}

      {dados && dados.length > 0 && (
        <div className="segmentos segmentos-cheios segmentos-topo" role="group" aria-label="Mostrar">
          <button type="button" aria-pressed={mostrar === 'tudo'} onClick={() => setMostrar('tudo')}>Tudo <small>{dados.length}</small></button>
          <button type="button" aria-pressed={mostrar === 'gerais'} onClick={() => setMostrar('gerais')}>PON e equip. <small>{gerais.length}</small></button>
          <button type="button" aria-pressed={mostrar === 'onus'} onClick={() => setMostrar('onus')}>ONUs <small>{deOnus.length}</small></button>
        </div>
      )}

      {mostrar !== 'onus' && gerais.length > 0 && (
        <>
          <h2 className="titulo-grupo">Portas PON e equipamento</h2>
          <ol className="incidentes">
            {gerais.map((i, n) => (
              <li key={n} className={`incidente sev-fundo-${i.severidade}`}>
                <div className="incidente-topo">
                  <span className="icone-tile" aria-hidden="true"><Icone nome={i.porta != null ? 'onus' : 'equipamento'} tamanho={20} /></span>
                  <span className="incidente-titulo">
                    <h3>{i.titulo}</h3>
                    {i.descricao && <span className="sutil">{i.descricao}</span>}
                  </span>
                  <Sev s={i.severidade} />
                </div>
                <p>{i.texto}</p>
                {i.porta != null && (
                  <p className="incidente-acoes">
                    <Link className="botao-sec" to={`/olt/${olt.id}?aba=onus&porta=${i.porta}`}>Ver ONUs da PON {i.porta}</Link>
                    {i.onus && i.onus.length > 0 && i.onus.length <= 6 && i.onus.map(o => (
                      <Link key={o} className="chip" to={`/olt/${olt.id}/onu/${i.porta}/${o}`}>ONU {i.porta}/{o}</Link>
                    ))}
                    {i.onus && i.onus.length > 6 && <span className="sutil">{i.onus.length} ONUs afetadas</span>}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}

      {mostrar !== 'gerais' && deOnus.length > 0 && (
        <>
          <div className="titulo-com-link">
            <h2 className="titulo-grupo">ONUs com problema</h2>
            <Link to={`/olt/${olt.id}?aba=onus&porta=todas&mostrar=problemas`}>Abrir na lista</Link>
          </div>
          <ul className="lista-problemas">
            {deOnus.map((i, n) => (
              <li key={n}>
                <Link to={`/olt/${olt.id}/onu/${i.porta}/${i.onus![0]}`} className={`problema borda-${i.severidade}`}>
                  <span className="onu-id">{i.porta}/{i.onus![0]}</span>
                  <span className="problema-texto">
                    <strong>{i.descricao || i.titulo}</strong>
                    <span className={`sev-texto-${i.severidade}`}>{i.texto}</span>
                  </span>
                  <Seta />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Estado>
  )
}
